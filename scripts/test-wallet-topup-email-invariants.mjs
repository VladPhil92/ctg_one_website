import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = (p) => readFile(new URL('../' + p, import.meta.url), 'utf8');

const sql = await read('supabase/migrations/20261224120000_0194_wallet_topup_email_outbox.sql');
const code = sql.replace(/--.*$/gm, '');
// Solo resultados finales, idempotente, sin datos sensibles en la cola.
assert.match(code, /to_state text not null check \(to_state in \('reconciled', 'rejected'\)\)/);
assert.match(code, /unique \(claim_id, to_state\)/);
assert.match(code, /on conflict \(claim_id, to_state\) do nothing/);
assert.match(code, /new\.state in \('reconciled', 'rejected'\) and new\.state is distinct from old\.state/);
assert.doesNotMatch(code.split('create table public.wallet_topup_email_outbox')[1].split(');')[0], /amount|\breference\b|rejection_reason|notes/i, 'la cola no guarda montos ni motivos');
// Aislada del navegador; sin escritura sobre reclamos, billetera o libro mayor.
assert.match(code, /revoke all on public\.wallet_topup_email_outbox from public, anon, authenticated, service_role/);
assert.match(code, /enable row level security/);
for (const fn of ['claim_wallet_topup_emails(integer, integer)', 'complete_wallet_topup_email(uuid, uuid, text)', 'fail_wallet_topup_email(uuid, uuid, text, integer)'])
  assert.ok(code.includes(`grant execute on function public.${fn} to service_role`), fn);
assert.doesNotMatch(code, /update public\.wallet_topup_claims|insert into public\.(transactions|wallet_ledger\w*|ledger\w*)\b/i);
assert.equal((code.match(/security definer set search_path = ''/g) ?? []).length, 4);

// El worker usa la cola nueva y respeta la preferencia de no recibir avisos.
const worker = await read('scripts/lib/interest-email-core.mjs');
assert.ok(worker.includes("claim: 'claim_wallet_topup_emails'") && worker.includes('emailInterestNotices === false'));
// El bloque termina donde empieza el siguiente aviso (antes se cortaba en '];' y alcanzaba comentarios de otros avisos).
const walletBlock = worker.split("name: 'wallet_topup'")[1].split(/\n    \{\n      name: '/)[0];
assert.ok(walletBlock.includes("claim: 'claim_wallet_topup_emails'") && walletBlock.length < 1200, 'se aisló solo el bloque de recarga');
assert.ok(!/monto|amount|\$\{.*reference/i.test(walletBlock), 'el correo es genérico');

const schema = await read('src/lib/observability/schema-version.ts');
assert.ok(Number(/EXPECTED_DATABASE_MIGRATION = '(\d+)'/.exec(schema)?.[1]) >= 194, 'el contrato de esquema cubre la migración 0194 o una posterior');
console.log('Wallet top-up email outbox invariants: OK');
