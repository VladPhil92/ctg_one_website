import fs from 'node:fs';
import path from 'node:path';

const file = path.join(process.cwd(), 'supabase/migrations/20261219210000_0172_wallet_topup_single_operator_mode.sql');
const sql = fs.readFileSync(file, 'utf8');
const need = (fragment) => {
  if (!sql.includes(fragment)) throw new Error(`0172 single-operator mode missing invariant: ${fragment}`);
};

need("enabled boolean not null default false");
need("insert into public.wallet_topup_single_operator_mode(singleton, enabled) values (true, false);");
need("revoke all on public.wallet_topup_single_operator_mode from public, anon, authenticated;");
need("public.get_investment_role() <> 'SUPER_ADMIN'");
need("WALLET_TOPUP_SINGLE_OPERATOR_REASON_REQUIRED");
need("grant execute on function public.set_wallet_topup_single_operator_mode_server(uuid, boolean, text)\n  to service_role;");
need("and public.get_investment_role() = 'SUPER_ADMIN' then");
need("raise exception 'WALLET_TOPUP_INDEPENDENT_RECONCILER_REQUIRED'");
need("'auto_reconciled', v_single_operator");
need("auto_reconciled = v_single_operator");
need("perform public._wallet_ledger_assert_balanced(v_entry_id);");
need("'ledger.topup:' || v_claim.id::text");

// The reconcile RPC must never regain client execution (0112 contract).
if (/grant execute on function public\.reconcile_wallet_topup_claim[^;]*authenticated/.test(sql)) {
  throw new Error('0172 must not grant reconcile_wallet_topup_claim to authenticated');
}
// Mode defaults off and the self-reconcile guard must stay conditional.
if (/default true/.test(sql.replace('singleton boolean primary key default true', ''))) {
  throw new Error('0172 single-operator mode must default to disabled');
}
console.log('Wallet top-up single-operator mode invariants passed.');
