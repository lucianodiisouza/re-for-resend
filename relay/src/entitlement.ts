import { sql } from './db.ts';
import { statusOf, trialStart, trialWindow, type StorePurchase } from './pro.ts';

// Who is Pro, kept in Postgres: install trials, team trials and store purchases (see 002_pro.sql).

export async function registerInstall(deviceId: string, installHash: string, teamHashes: string[]) {
  await sql.begin(async (tx) => {
    // Serialize concurrent registrations of the same install so both see the same earliest start.
    await tx`select pg_advisory_xact_lock(hashtext(${installHash}))`;
    const [inst] = await tx<{ t: Date }[]>`select trial_started_at as t from installs where install_hash = ${installHash}`;
    const teams = teamHashes.length
      ? await tx<{ t: Date }[]>`select trial_started_at as t from team_trials where team_hash in ${tx(teamHashes)}`
      : [];
    const start = trialStart([inst?.t, ...teams.map((r) => r.t)]);
    await tx`insert into installs (install_hash, trial_started_at) values (${installHash}, ${start})
             on conflict (install_hash) do update set trial_started_at = least(installs.trial_started_at, excluded.trial_started_at)`;
    for (const t of teamHashes) {
      await tx`insert into team_trials (team_hash, trial_started_at) values (${t}, ${start})
               on conflict (team_hash) do update set trial_started_at = least(team_trials.trial_started_at, excluded.trial_started_at)`;
      await tx`insert into install_teams (install_hash, team_hash) values (${installHash}, ${t}) on conflict do nothing`;
    }
    await tx`update devices set install_hash = ${installHash} where id = ${deviceId}`;
  });
}

export async function installOf(deviceId: string) {
  const [r] = await sql<{ install_hash: string | null }[]>`select install_hash from devices where id = ${deviceId}`;
  return r?.install_hash ?? null;
}

export async function entitlement(installHash: string, now = new Date()) {
  const [inst] = await sql<{ trial_started_at: Date }[]>`select trial_started_at from installs where install_hash = ${installHash}`;
  if (!inst) return null;
  const [p] = await sql<{ platform: 'apple' | 'google'; product_id: string; purchased_at: Date }[]>`
    select p.platform, p.product_id, p.purchased_at
    from purchases p join purchase_installs pi on pi.purchase_id = p.id
    where pi.install_hash = ${installHash} and p.revoked_at is null
    order by p.purchased_at limit 1`;
  const trial = trialWindow(inst.trial_started_at, now);
  const status = statusOf(!!p, trial.active);
  return {
    status,
    pro: status !== 'free',
    trial,
    purchase: p ? { platform: p.platform, productId: p.product_id, purchasedAt: p.purchased_at } : null,
    serverTime: now,
  };
}

// Pro features on for a relay device (purchase or trial). Used by the worker on every flush.
export async function deviceIsPro(deviceId: string, now = new Date()) {
  const [r] = await sql<{ trial_started_at: Date | null; purchased: boolean }[]>`
    select i.trial_started_at,
           exists (select 1 from purchase_installs pi join purchases p on p.id = pi.purchase_id
                   where pi.install_hash = i.install_hash and p.revoked_at is null) as purchased
    from devices d left join installs i on i.install_hash = d.install_hash
    where d.id = ${deviceId}`;
  if (!r?.trial_started_at) return false;
  return r.purchased || trialWindow(r.trial_started_at, now).active;
}

// Upsert what the store said and link it to the install (and to the install's teams, for the record).
// Revocation is sticky: a refunded purchase stays refunded when the app re-sends its old signed copy.
// Only Apple's REFUND_REVERSED notification clears it (setRevoked).
export async function savePurchase(p: StorePurchase, installHash: string | null) {
  return sql.begin(async (tx) => {
    const [row] = await tx<{ id: string; revoked_at: Date | null }[]>`
      insert into purchases (platform, store_id, order_id, product_id, environment, account_hash, purchased_at, revoked_at)
      values (${p.platform}, ${p.storeId}, ${p.orderId}, ${p.productId}, ${p.environment}, ${p.accountHash},
              ${p.purchasedAt}, ${p.revokedAt})
      on conflict (platform, store_id) do update set
        order_id = coalesce(excluded.order_id, purchases.order_id),
        account_hash = coalesce(excluded.account_hash, purchases.account_hash),
        revoked_at = coalesce(purchases.revoked_at, excluded.revoked_at),
        updated_at = now()
      returning id, revoked_at`;
    // Notifications carry the account token the app set at purchase time (its install id).
    const targets = [installHash, p.accountHash].filter((h): h is string => !!h);
    for (const h of new Set(targets)) {
      const [known] = await tx`select 1 from installs where install_hash = ${h}`;
      if (!known) continue;
      await tx`insert into purchase_installs (purchase_id, install_hash) values (${row!.id}, ${h}) on conflict do nothing`;
      await tx`insert into purchase_teams (purchase_id, team_hash)
               select ${row!.id}, team_hash from install_teams where install_hash = ${h} on conflict do nothing`;
    }
    return row!;
  });
}

export async function setRevoked(platform: 'apple' | 'google', storeId: string, revoked: boolean) {
  await sql`update purchases set revoked_at = ${revoked ? sql`coalesce(revoked_at, now())` : null}, updated_at = now()
            where platform = ${platform} and store_id = ${storeId}`;
}
