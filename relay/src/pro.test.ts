import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  appleNotificationAction,
  fromAppleTransaction,
  fromGooglePurchase,
  hashId,
  PurchaseError,
  rtdnAction,
  statusOf,
  trialStart,
  trialWindow,
} from './pro.ts';

const at = (iso: string) => new Date(iso);
const now = at('2026-10-17T12:00:00Z');

test('trial starts now for a new install and new teams', () => {
  assert.deepEqual(trialStart([undefined, null], now), now);
});

test('reinstall, a new phone on the same team, or a new team on the same phone keep the earliest start', () => {
  const install = at('2026-10-12T09:00:00Z');
  const team = at('2026-10-14T09:00:00Z');
  assert.deepEqual(trialStart([install, team], now), install); // same phone, same team
  assert.deepEqual(trialStart([undefined, team], now), team); // new phone, known team
  assert.deepEqual(trialStart([install, undefined], now), install); // known phone, new team
});

test('trial lasts 7 days', () => {
  const w = trialWindow(at('2026-10-10T12:00:00Z'), now);
  assert.equal(w.endsAt.toISOString(), '2026-10-17T12:00:00.000Z');
  assert.equal(w.active, false);
  assert.equal(trialWindow(at('2026-10-10T12:00:01Z'), now).active, true);
});

test('status: purchase beats trial, trial beats free', () => {
  assert.equal(statusOf(true, false), 'pro');
  assert.equal(statusOf(true, true), 'pro');
  assert.equal(statusOf(false, true), 'trial');
  assert.equal(statusOf(false, false), 'free');
});

test('ids hash the same regardless of case and spaces', () => {
  assert.equal(hashId(' ABC-def '), hashId('abc-DEF'));
  assert.match(hashId('x'), /^[0-9a-f]{64}$/);
});

const cfg = { bundleId: 'dev.oprimo.re', productId: 'dev.oprimo.re.pro', allowSandbox: true };
const tx = {
  transactionId: '2000000123',
  originalTransactionId: '2000000100',
  bundleId: 'dev.oprimo.re',
  productId: 'dev.oprimo.re.pro',
  type: 'Non-Consumable',
  purchaseDate: Date.parse('2026-10-17T10:00:00Z'),
  environment: 'Production',
  appAccountToken: '6F9619FF-8B86-D011-B42D-00C04FC964FF',
};

test('apple: a valid transaction becomes a purchase keyed by the original transaction id', () => {
  const p = fromAppleTransaction(tx, cfg);
  assert.equal(p.storeId, '2000000100');
  assert.equal(p.orderId, '2000000123');
  assert.equal(p.accountHash, hashId('6f9619ff-8b86-d011-b42d-00c04fc964ff'));
  assert.equal(p.revokedAt, null);
  assert.equal(p.purchasedAt.toISOString(), '2026-10-17T10:00:00.000Z');
});

test('apple: other apps, products and environments are refused', () => {
  const code = (f: () => unknown) => {
    try {
      f();
    } catch (e) {
      return e instanceof PurchaseError ? e.code : 'other';
    }
    return 'ok';
  };
  assert.equal(code(() => fromAppleTransaction({ ...tx, bundleId: 'com.other' }, cfg)), 'invalid_transaction');
  assert.equal(code(() => fromAppleTransaction({ ...tx, productId: 'dev.oprimo.re.tip' }, cfg)), 'wrong_product');
  assert.equal(code(() => fromAppleTransaction({ ...tx, environment: 'Xcode' }, cfg)), 'invalid_transaction');
  assert.equal(code(() => fromAppleTransaction({ ...tx, environment: 'Sandbox' }, { ...cfg, allowSandbox: false })), 'invalid_transaction');
  assert.equal(code(() => fromAppleTransaction({ ...tx, environment: 'Sandbox' }, cfg)), 'ok');
});

test('apple: a revocation date marks the purchase revoked', () => {
  const p = fromAppleTransaction({ ...tx, revocationDate: Date.parse('2026-10-18T00:00:00Z') }, cfg);
  assert.equal(p.revokedAt?.toISOString(), '2026-10-18T00:00:00.000Z');
});

test('apple notifications: refunds revoke, reversals restore, one-time charges are recorded', () => {
  assert.equal(appleNotificationAction('REFUND'), 'revoke');
  assert.equal(appleNotificationAction('REVOKE'), 'revoke');
  assert.equal(appleNotificationAction('REFUND_REVERSED'), 'unrevoke');
  assert.equal(appleNotificationAction('ONE_TIME_CHARGE'), 'upsert');
  assert.equal(appleNotificationAction('TEST'), 'ignore');
  assert.equal(appleNotificationAction('CONSUMPTION_REQUEST'), 'ignore');
});

const gcfg = { productId: 'dev.oprimo.re.pro' };
const gp = { purchaseTimeMillis: '1792231200000', purchaseState: 0, acknowledgementState: 0, orderId: 'GPA.1', obfuscatedExternalAccountId: 'abcdef0123456789' };

test('google: purchased, test, canceled and pending', () => {
  const p = fromGooglePurchase('tok', 'dev.oprimo.re.pro', gp, gcfg);
  assert.equal(p.storeId, 'tok');
  assert.equal(p.environment, 'Production');
  assert.equal(p.accountHash, hashId('abcdef0123456789'));
  assert.equal(p.revokedAt, null);
  assert.equal(fromGooglePurchase('tok', 'dev.oprimo.re.pro', { ...gp, purchaseType: 0 }, gcfg).environment, 'Test');
  assert.ok(fromGooglePurchase('tok', 'dev.oprimo.re.pro', { ...gp, purchaseState: 1 }, gcfg).revokedAt);
  assert.throws(() => fromGooglePurchase('tok', 'dev.oprimo.re.pro', { ...gp, purchaseState: 2 }, gcfg), /pending/);
  assert.throws(() => fromGooglePurchase('tok', 'other', gp, gcfg), /wrong_product/);
  assert.throws(() => fromGooglePurchase('tok', 'dev.oprimo.re.pro', { ...gp, purchaseTimeMillis: undefined }, gcfg), /invalid/);
});

test('play rtdn: voided purchases revoke, product events refresh, other packages are ignored', () => {
  const pkg = 'dev.oprimo.re';
  assert.deepEqual(rtdnAction({ packageName: pkg, voidedPurchaseNotification: { purchaseToken: 't1', orderId: 'o' } }, pkg), {
    kind: 'revoke',
    token: 't1',
  });
  assert.deepEqual(
    rtdnAction({ packageName: pkg, oneTimeProductNotification: { notificationType: 1, purchaseToken: 't2', sku: 'dev.oprimo.re.pro' } }, pkg),
    { kind: 'refresh', token: 't2', productId: 'dev.oprimo.re.pro' },
  );
  assert.deepEqual(rtdnAction({ packageName: 'com.x', voidedPurchaseNotification: { purchaseToken: 't1' } }, pkg), { kind: 'ignore' });
  assert.deepEqual(rtdnAction({ packageName: pkg, testNotification: {} }, pkg), { kind: 'ignore' });
});

test('google: the account id may come pre-hashed (Play policy) and maps to the same install', () => {
  const id = 'abcdef0123456789';
  const hashed = fromGooglePurchase('tok', 'dev.oprimo.re.pro', { ...gp, obfuscatedExternalAccountId: hashId(id) }, gcfg);
  assert.equal(hashed.accountHash, hashId(id));
});
