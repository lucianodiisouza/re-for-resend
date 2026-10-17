import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Crypto from 'expo-crypto';
import type { Purchase } from 'expo-iap';
import { Platform } from 'react-native';

import { applyPurchase, applyRestore, PRO_SKU, PurchaseRejected, type Proof } from '@/features/pro';
import { installId } from '@/api/relay';
import { track } from '@/lib/analytics';

// Purchases through expo-iap (StoreKit 2 / Play Billing). The native module only exists in a
// development or store build, so it is loaded on demand and Expo Go gets a clear "unavailable".

type Iap = typeof import('expo-iap');

let iap: Iap | null | undefined;
let connected = false;

function load(): Iap | null {
  if (iap !== undefined) return iap;
  // Expo Go ships without the StoreKit / Play Billing module.
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return (iap = null);
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- deferred: the import throws in Expo Go
    iap = require('expo-iap') as Iap;
  } catch {
    iap = null;
  }
  return iap;
}

export const storeAvailable = () => !!load();

async function connect() {
  const m = load();
  if (!m) throw new StoreError('unavailable');
  if (!connected) {
    try {
      await m.initConnection();
    } catch {
      throw new StoreError('unavailable');
    }
    connected = true;
  }
  return m;
}

export class StoreError extends Error {
  constructor(public code: 'unavailable' | 'cancelled' | 'failed' | 'rejected') {
    super(code);
  }
}

export async function proPrice(): Promise<string | null> {
  try {
    const m = await connect();
    const products = (await m.fetchProducts({ skus: [PRO_SKU], type: 'in-app' })) ?? [];
    const p = products.find((x) => x.id === PRO_SKU);
    return p?.displayPrice ?? null;
  } catch {
    return null;
  }
}

// What the relay needs to verify a purchase: the StoreKit 2 signed transaction (iOS) or the Play
// purchase token (Android). Never logged or sent to analytics.
function proof(p: Purchase): Proof {
  if (!p.purchaseToken) throw new StoreError('failed');
  return Platform.OS === 'ios'
    ? { apple: p.purchaseToken }
    : { google: { purchaseToken: p.purchaseToken, productId: p.productId } };
}

async function deliver(p: Purchase) {
  try {
    await applyPurchase(proof(p));
  } catch (e) {
    throw e instanceof PurchaseRejected ? new StoreError('rejected') : e;
  }
}

// Resolves when the purchase is verified (or queued for verification) and finished, or rejects.
async function purchase() {
  const m = await connect();
  return new Promise<void>((resolve, reject) => {
    const ok = m.purchaseUpdatedListener(async (purchase) => {
      if (purchase.productId !== PRO_SKU) return;
      cleanup();
      try {
        await deliver(purchase);
        await m.finishTransaction({ purchase, isConsumable: false });
        resolve();
      } catch (e) {
        reject(e instanceof StoreError ? e : new StoreError('failed'));
      }
    });
    const err = m.purchaseErrorListener((e) => {
      cleanup();
      reject(new StoreError(String(e.code).toLowerCase().includes('cancel') ? 'cancelled' : 'failed'));
    });
    const cleanup = () => {
      ok.remove();
      err.remove();
    };
    // The install id rides along so the stores' server notifications (refunds) can be traced to it.
    // Play asks for no raw device id there, so Android sends its SHA-256 (the relay maps both).
    installId()
      .then(async (id) => ({
        id,
        hashed: await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, id.trim().toLowerCase()),
      }))
      .then(({ id, hashed }) =>
        m.requestPurchase({
          type: 'in-app',
          request: {
            apple: { sku: PRO_SKU, appAccountToken: id },
            google: { skus: [PRO_SKU], obfuscatedAccountId: hashed },
          },
        }),
      )
      .catch(() => {
        cleanup();
        reject(new StoreError('failed'));
      });
  });
}

export async function buyPro() {
  track('purchase_started');
  try {
    await purchase();
    track('purchase_completed', { sku: PRO_SKU });
  } catch (e) {
    track('purchase_failed', { reason: e instanceof StoreError ? e.code : 'failed' });
    throw e;
  }
}

// "Restaurar compra": the store lists non-consumables the Apple ID / Google account already owns, and
// the relay links them to this install.
export async function restorePro() {
  const m = await connect();
  const purchases = (await m.getAvailablePurchases()).filter((p) => p.productId === PRO_SKU && p.purchaseToken);
  track('purchase_restored', { found: purchases.length > 0 });
  return applyRestore(purchases.map(proof));
}
