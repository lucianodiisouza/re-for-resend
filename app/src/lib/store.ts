import Constants, { ExecutionEnvironment } from 'expo-constants';

import { PRO_SKU, setOwned } from '@/features/pro';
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
  constructor(public code: 'unavailable' | 'cancelled' | 'failed') {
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

// Resolves when the purchase is confirmed and finished, or rejects (cancelled or failed).
async function purchase() {
  const m = await connect();
  return new Promise<void>((resolve, reject) => {
    const ok = m.purchaseUpdatedListener(async (purchase) => {
      if (purchase.productId !== PRO_SKU) return;
      cleanup();
      try {
        await m.finishTransaction({ purchase, isConsumable: false });
        await setOwned(true);
        resolve();
      } catch {
        reject(new StoreError('failed'));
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
    m.requestPurchase({
      type: 'in-app',
      request: { apple: { sku: PRO_SKU }, google: { skus: [PRO_SKU] } },
    }).catch(() => {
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

// "Restaurar compra": the store lists non-consumables the Apple ID / Google account already owns.
export async function restorePro() {
  const m = await connect();
  const purchases = await m.getAvailablePurchases();
  const found = purchases.some((p) => p.productId === PRO_SKU);
  track('purchase_restored', { found });
  if (found) await setOwned(true);
  return found;
}
