import { createHash } from 'node:crypto';

// Pure decisions for re: Pro: the trial clock and what a store answer means. No database, no env.

export const TRIAL_DAYS = 7;

// The app's install id and Resend team ids are stored only as hashes.
export const hashId = (s: string) => createHash('sha256').update(s.trim().toLowerCase()).digest('hex');

// The trial starts at the earliest start already recorded for this install or any of its teams, so
// reinstalling, registering a new relay device, or adding the same team on another phone keeps the
// original clock. Nothing recorded yet: it starts now.
export function trialStart(found: (Date | null | undefined)[], now = new Date()) {
  return found.reduce<Date>((min, d) => (d && d < min ? d : min), now);
}

export function trialWindow(startedAt: Date, now = new Date()) {
  const endsAt = new Date(startedAt.getTime() + TRIAL_DAYS * 86_400_000);
  return { startedAt, endsAt, active: now < endsAt };
}

export type Status = 'pro' | 'trial' | 'free';
export const statusOf = (purchased: boolean, trialActive: boolean): Status =>
  purchased ? 'pro' : trialActive ? 'trial' : 'free';

type PurchaseCode = 'invalid_transaction' | 'wrong_product' | 'revoked' | 'pending' | 'store_unavailable';

export class PurchaseError extends Error {
  readonly code: PurchaseCode;
  readonly status: 422 | 503;
  constructor(code: PurchaseCode, status: 422 | 503 = 422) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

export type StorePurchase = {
  platform: 'apple' | 'google';
  storeId: string;
  orderId: string | null;
  productId: string;
  environment: string;
  accountHash: string | null;
  purchasedAt: Date;
  revokedAt: Date | null;
};

// StoreKit 2 JWSTransactionDecodedPayload, the fields we use.
export type AppleTransaction = {
  transactionId?: string;
  originalTransactionId?: string;
  bundleId?: string;
  productId?: string;
  type?: string;
  purchaseDate?: number;
  environment?: string;
  appAccountToken?: string;
  revocationDate?: number;
};

export type AppleConfig = { bundleId: string; productId: string; allowSandbox: boolean };

export function fromAppleTransaction(tx: AppleTransaction, cfg: AppleConfig): StorePurchase {
  if (!tx.originalTransactionId || !tx.purchaseDate || tx.bundleId !== cfg.bundleId) {
    throw new PurchaseError('invalid_transaction');
  }
  if (tx.environment !== 'Production' && !(cfg.allowSandbox && tx.environment === 'Sandbox')) {
    throw new PurchaseError('invalid_transaction');
  }
  if (tx.productId !== cfg.productId) throw new PurchaseError('wrong_product');
  return {
    platform: 'apple',
    storeId: tx.originalTransactionId,
    orderId: tx.transactionId ?? null,
    productId: tx.productId,
    environment: tx.environment,
    accountHash: tx.appAccountToken ? hashId(tx.appAccountToken) : null,
    purchasedAt: new Date(tx.purchaseDate),
    revokedAt: tx.revocationDate ? new Date(tx.revocationDate) : null,
  };
}

// Play Developer API purchases.products resource, the fields we use.
export type GoogleProductPurchase = {
  purchaseTimeMillis?: string;
  purchaseState?: number; // 0 purchased, 1 canceled, 2 pending
  acknowledgementState?: number;
  orderId?: string;
  purchaseType?: number; // 0 test (license testers), 1 promo, 2 rewarded; absent for real purchases
  obfuscatedExternalAccountId?: string;
};

// Play asks that obfuscatedAccountId not be a raw device id, so the app may send hashId(installId)
// (64 hex chars) instead of the install id itself. Either form maps to the same install.
export function googleAccountHash(v: string | undefined) {
  if (!v) return null;
  return /^[0-9a-f]{64}$/.test(v) ? v : hashId(v);
}

export function fromGooglePurchase(
  token: string,
  productId: string,
  p: GoogleProductPurchase,
  cfg: { productId: string },
): StorePurchase {
  if (productId !== cfg.productId) throw new PurchaseError('wrong_product');
  if (p.purchaseState === 2) throw new PurchaseError('pending');
  if (p.purchaseState !== 0 && p.purchaseState !== 1) throw new PurchaseError('invalid_transaction');
  const at = Number(p.purchaseTimeMillis);
  if (!Number.isFinite(at) || at <= 0) throw new PurchaseError('invalid_transaction');
  return {
    platform: 'google',
    storeId: token,
    orderId: p.orderId ?? null,
    productId,
    environment: p.purchaseType === 0 ? 'Test' : 'Production',
    accountHash: googleAccountHash(p.obfuscatedExternalAccountId),
    purchasedAt: new Date(at),
    revokedAt: p.purchaseState === 1 ? new Date() : null,
  };
}

// What to do with an App Store Server Notification v2 (notificationType values from Apple's docs).
export function appleNotificationAction(type: string | undefined): 'revoke' | 'unrevoke' | 'upsert' | 'ignore' {
  switch (type) {
    case 'REFUND':
    case 'REVOKE':
      return 'revoke';
    case 'REFUND_REVERSED':
      return 'unrevoke';
    case 'ONE_TIME_CHARGE':
      return 'upsert';
    default:
      return 'ignore';
  }
}

// Play RTDN payload (base64 JSON inside the Pub/Sub message).
export type Rtdn = {
  packageName?: string;
  oneTimeProductNotification?: { notificationType?: number; purchaseToken?: string; sku?: string };
  voidedPurchaseNotification?: { purchaseToken?: string; orderId?: string; productType?: number };
  testNotification?: unknown;
};

export function rtdnAction(n: Rtdn, packageName: string):
  | { kind: 'revoke'; token: string }
  | { kind: 'refresh'; token: string; productId: string }
  | { kind: 'ignore' } {
  if (n.packageName !== packageName) return { kind: 'ignore' };
  const v = n.voidedPurchaseNotification;
  if (v?.purchaseToken) return { kind: 'revoke', token: v.purchaseToken };
  const o = n.oneTimeProductNotification;
  if (o?.purchaseToken && o.sku) return { kind: 'refresh', token: o.purchaseToken, productId: o.sku };
  return { kind: 'ignore' };
}
