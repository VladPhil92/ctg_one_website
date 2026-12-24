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

// Admin surface (route + page + guards).
const route = fs.readFileSync('src/app/api/admin/wallet/topup-single-operator/route.ts', 'utf8');
const page = fs.readFileSync('src/app/admin/finance/topup-single-operator/page.tsx', 'utf8');
const middleware = fs.readFileSync('src/lib/supabase/middleware.ts', 'utf8');
const nav = (fs.readFileSync('src/components/admin/AdminNav.tsx', 'utf8') + fs.readFileSync('src/lib/admin/sections.ts', 'utf8'));
const must = (src, fragment, label) => { if (!src.includes(fragment)) throw new Error(`single-operator admin surface missing: ${label}`); };
must(route, "investment_role !== 'SUPER_ADMIN'", 'SUPER_ADMIN guard');
must(route, "set_wallet_topup_single_operator_mode_server", 'server RPC');
must(route, 'p_actor_user_id: context.userId', 'actor from session, not body');
must(route, 'reason.length < REASON_MIN', 'server-side reason minimum');
must(route, 'createAdminClient', 'service-role only on server');
must(page, 'REASON_MIN = 10', 'client reason minimum');
must(page, '/api/admin/wallet/topup-single-operator', 'page uses API route');
if (/service_role|SUPABASE_SERVICE_ROLE_KEY|rpc\(/.test(page)) throw new Error('single-operator page must not touch Supabase directly');
must(middleware, "prefix:'/admin/finance/topup-single-operator', roles:['SUPER_ADMIN']", 'middleware guard');
must(nav, "'/admin/finance/topup-single-operator'", 'nav entry');
console.log('Wallet top-up single-operator mode invariants passed.');

// The behaviour proof must run on real PostgreSQL in CI and cover the server wrapper path.
const dbTest = fs.readFileSync(path.join(process.cwd(), 'scripts/wallet-topup-single-operator-db-test.sql'), 'utf8');
const ci = fs.readFileSync(path.join(process.cwd(), '.github/workflows/ci.yml'), 'utf8');
if (!ci.includes('-f scripts/wallet-topup-single-operator-db-test.sql')) {
  throw new Error('CI must run the single-operator reconciliation behaviour test on real PostgreSQL');
}
for (const fragment of [
  'reconcile_wallet_topup_claim_server',
  'WALLET_TOPUP_INDEPENDENT_RECONCILER_REQUIRED',
  'mode on does not widen to FINANCE_ADMIN',
  'claim marked auto_reconciled',
  'replay does not double credit',
  'ctg.financial_test_target',
]) {
  if (!dbTest.includes(fragment)) throw new Error(`single-operator DB test missing: ${fragment}`);
}
