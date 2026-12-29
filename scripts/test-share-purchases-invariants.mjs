import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), 'utf8');
const dir = new URL('../supabase/migrations/', import.meta.url);
const file = (await readdir(dir)).find(f => f.includes('_0195_share_purchases'));
assert.ok(file, 'migration 0195 exists');
const [sql, offers, lib, userRoute, proofRoute, adminRoute, adminProof, panel, schema] = await Promise.all([
  readFile(new URL(file, dir), 'utf8'),
  read('src/lib/investment/share-offerings.ts'),
  read('src/lib/investment/share-purchases.ts'),
  read('src/app/api/dashboard/share-purchases/route.ts'),
  read('src/app/api/dashboard/share-purchases/[id]/proof/route.ts'),
  read('src/app/api/admin/share-purchases/route.ts'),
  read('src/app/api/admin/share-purchases/[id]/proof/route.ts'),
  read('src/components/dashboard/SharePurchasePanel.tsx'),
  read('src/lib/observability/schema-version.ts'),
]);

// Seeds mirror the commercial ceilings in share-offerings.ts (DB is authoritative for money, code is the display copy).
const entityByOffering = { 'pisao-mall-plaza': 'PISAO', 'pisao-bocagrande': 'PISAO', 'ctg-pub-sincelejo': 'PISAO', 'ctg-suites-floridablanca': 'CTG_SUITES', 'big-day-tota': 'CTG_SUITES', worldmakers: 'CTG_ONE_TECH' };
for (const m of offers.matchAll(/\{ id: '([a-z0-9-]+)'[^}]*?maxPercent: (\d+), pricePerPercentCOP: ([\d_]+)/g)) {
  const [, id, max, price] = m;
  const seed = new RegExp(`\\('${id}', ${Number(max) * 10}, ${price.replaceAll('_', '')}, '${entityByOffering[id]}'\\)`);
  assert.match(sql, seed, `inventory seed for ${id} matches share-offerings.ts and the payment-entity rule`);
}

// Off by default, no browser access, server-only functions.
assert.match(sql, /enabled boolean not null default false/, 'offerings default off');
assert.ok(!/insert into public\.share_payment_destinations[^;]*instructions/i.test(sql), 'no payment destination is seeded with instructions');
assert.match(sql, /revoke all on public\.share_offering_inventory[\s\S]*from public, anon, authenticated, service_role/);
assert.ok(!/grant[^;]*to (anon|authenticated|public)/i.test(sql.replace(/revoke[^;]*;/gi, '')), 'no browser grants');
assert.ok(!/grant (insert|update|delete)[^;]*on public\.share_/i.test(sql), 'service_role only reads tables directly; writes go through RPCs');
for (const t of ['share_offering_inventory', 'share_payment_destinations', 'share_purchases', 'share_purchase_events']) {
  assert.match(sql, new RegExp(`alter table public\\.${t} enable row level security`), `${t} RLS`);
}
for (const fn of ['create_share_purchase_server', 'confirm_share_purchase_payment_server', 'close_share_purchase_server', 'set_share_offering_enabled_server', 'set_share_payment_destination_server']) {
  assert.match(sql, new RegExp(`create function public\\.${fn}[\\s\\S]*?security definer set search_path = ''`), `${fn} is security definer with empty search_path`);
}
assert.match(sql, /for update;[\s\S]*SHARE_NOT_AVAILABLE/, 'availability is checked under a row lock');
assert.match(sql, /amount_cop \* 10 = price_per_percent_cop \* tenths/, 'integer money invariant');
assert.match(sql, /SHARE_AMOUNT_MISMATCH/, 'confirmation requires the exact amount');
assert.match(sql, /interval '48 hours'/, '48 h reservation');
assert.match(sql, /share_purchase_events_no_update[\s\S]*share_purchase_events_no_delete/, 'events append-only');
assert.ok(!/delete from public\.share_purchases/i.test(sql), 'no hard delete of purchases');
assert.ok(!/wallet|ledger/i.test(sql.replace(/--.*$/gm, '').replace(/comment on[^;]*;/gi, '')), 'no wallet/ledger writes');
assert.ok(Number(/EXPECTED_DATABASE_MIGRATION = '(\d+)'/.exec(schema)?.[1]) >= 195, 'schema contract covers migration 0195 or later');

// Routes: origin check, auth, no price from the browser, super admin gate.
assert.match(userRoute, /sameOrigin\(request\)/);
assert.match(userRoute, /acceptRisk !== true/, 'risk acknowledgement required');
assert.ok(!/price|amount/i.test(/const body[\s\S]*?\n/.exec(userRoute)?.[0] ?? ''), 'browser cannot set price or amount');
assert.match(userRoute, /\.eq\('user_id', auth\.user\.id\)/, 'own purchases only');
assert.match(proofRoute, /sameOrigin\(request\)/);
assert.match(proofRoute, /\.eq\('user_id', user\.id\)/);
assert.match(adminRoute, /requireSuperAdmin/);
assert.match(adminRoute, /sameOrigin\(request\)/);
assert.match(adminProof, /requireSuperAdmin/);
assert.match(adminProof, /view_share_purchase_proof/);
assert.match(lib, /SHARE_RISK_ACK_VERSION/);
assert.match(panel, /SHARE_RISK_TEXT/);
assert.match(panel, /!inventory\?\.open\) return null/, 'panel hidden unless the offering is open');
console.log('Share purchase invariants passed.');

// ---- Fase C: contrato versionado, aceptación electrónica y constancia de participación (migración 0197) ----
const phaseC = (await readdir(dir)).find(f => f.includes('_0197_share_purchase_contract'));
assert.ok(phaseC, 'migration 0197 exists');
const [sqlC, contractLib, panelC] = await Promise.all([
  readFile(new URL(phaseC, dir), 'utf8'),
  read('src/lib/investment/share-purchase-contract.ts'),
  read('src/components/dashboard/SharePurchasePanel.tsx'),
]);
assert.match(sqlC, /insert into public\.share_contract_settings\(singleton\) values \(true\);/, 'singleton settings row');
assert.ok(!/approved_contract_version[^;]*values[^;]*'acciones/i.test(sqlC), 'no contract version is approved by the migration');
assert.match(sqlC, /SHARE_CONTRACT_NOT_APPROVED/, 'creation requires the approved contract version');
assert.match(sqlC, /abs\(extract\(epoch from \(now\(\) - p_accepted_at\)\)\) > 120/, 'acceptance time must be recent');
assert.match(sqlC, /drop function public\.create_share_purchase_server\(uuid, text, integer, text, text, text, text\);/, 'old create signature removed');
assert.match(sqlC, /share_register_entries_no_update[\s\S]*share_register_entries_no_delete/, 'register append-only');
assert.match(sqlC, /unique \(purchase_id, entry_type\)/, 'one ISSUE and one REVERSAL per purchase');
assert.match(sqlC, /'ISSUE'[\s\S]*'REVERSAL'/);
assert.match(sqlC, /revoke all on public\.share_contract_settings, public\.share_register_entries from public, anon, authenticated, service_role;/);
assert.ok(!/grant (insert|update|delete)[^;]*on public\.share_(contract|register)/i.test(sqlC), 'no direct writes');
assert.ok(!/wallet|ledger/i.test(sqlC.replace(/--.*$/gm, '')), 'no wallet/ledger writes');
assert.ok(Number(/EXPECTED_DATABASE_MIGRATION = '(\d+)'/.exec(schema)?.[1]) >= 197, 'schema contract covers migration 0197 or later');
// El contrato es borrador: sin datos de hecho no se genera (fail closed) y cada oferta arranca con todo pendiente.
assert.match(contractLib, /if \(!offer \|\| pendingShareContractFields\(input\.offeringId\)\.length > 0\) return null;/);
assert.match(contractLib, /SHARE_CONTRACT_VERSION = 'participacion-v1\.0'/);
assert.match(contractLib, /profitBase: null, paymentPeriodicity: null, term: null/, 'profit base, periodicity and term come from the administration and stay unset');
assert.match(contractLib, /platformCompensation: null/, 'platform compensation is decided by the administration and stays unset');
assert.deepEqual([...contractLib.matchAll(/'(\d{3}\.\d{3}\.\d{3})'/g)].map(m => m[1]), ['902.061.027', '902.061.027'], 'only the NIT supplied by the lawyer appears');
assert.match(userRoute, /pendingShareContractFields/, 'offering is closed while contract facts are pending');
assert.match(userRoute, /contractApproved/, 'offering is closed without an approved contract version');
assert.match(userRoute, /p_contract_sha256: contract\.sha256/, 'the hash of the exact signed text is stored');
assert.match(userRoute, /bogotaTimestamp\(acceptedAt\)/, 'server fixes the acceptance time');
assert.match(adminRoute, /set_contract_version/);
assert.match(panelC, /Firmar y reservar/);
assert.match(panelC, /contractState\?\.percentage === percentage/, 'a changed percentage invalidates the shown contract');
console.log('Share purchase contract (phase C) invariants passed.');

// ---- Fase D1: "Mis participaciones" en el portafolio ----
const [portfolioPanel, dashPortfolio] = await Promise.all([
  read('src/components/dashboard/SharePortfolioPanel.tsx'),
  read('src/components/dashboard/DashboardPortfolio.tsx'),
]);
assert.match(userRoute, /ownerId: auth\.user\.id/, 'the read model names its owner so the client can reject foreign data');
assert.match(lib, /if \(v\.ownerId !== ownerId/, 'parser rejects a response for another owner');
assert.match(lib, /if \(p\.status === 'CONFIRMED'\)/, 'only CONFIRMED purchases count as holdings');
assert.match(lib, /Number\.isSafeInteger\(p\.tenths\)/, 'integer tenths only');
assert.ok(!/parseFloat|toFixed|Math\.round/.test(portfolioPanel + lib.slice(lib.indexOf('parseSharePortfolio'))), 'no floating point for holdings');
assert.match(portfolioPanel, /Reservas en curso \(aún no son participación\)/, 'open reservations are never presented as holdings');
assert.match(portfolioPanel, /no es una acción ni te hace socio/);
assert.match(dashPortfolio, /<SharePortfolioPanel owner=\{owner\} \/>/);
console.log('Share portfolio (phase D1) invariants passed.');

// ---- Fase D2: fichas informativas administrables (migración 0198) ----
const phaseD = (await readdir(dir)).find(f => f.includes('_0198_share_offering_profiles'));
assert.ok(phaseD, 'migration 0198 exists');
const [sqlD, profileRoute, editor, infoPage, infoLib] = await Promise.all([
  readFile(new URL(phaseD, dir), 'utf8'),
  read('src/app/api/admin/share-profiles/route.ts'),
  read('src/components/admin/ShareProfileEditor.tsx'),
  read('src/app/dashboard/invertir/[modalidad]/[id]/page.tsx'),
  read('src/lib/investment/share-offering-info.ts'),
]);
assert.match(sqlD, /insert into public\.share_offering_profiles\(offering_id\) select offering_id from public\.share_offering_inventory;/, 'one empty profile per offering');
assert.ok(!/published\s*=\s*'\{/.test(sqlD) && !/insert into public\.share_offering_profile_versions[^;]*values \('/.test(sqlD), 'nothing is published by the migration');
assert.match(sqlD, /'\^https:\/\/\[\^\[:space:\]\]\+\$'|~ '\^https:\/\/\[\^\[:space:\]\]\+\$'/, 'document links are https only');
assert.match(sqlD, /\^\[1-9\]\[0-9\]\{0,14\}\$/, 'valuation is a positive integer of pesos');
assert.match(sqlD, /_share_profile_is_valid\(p_draft\)/, 'draft is validated in the database');
assert.match(sqlD, /SHARE_PROFILE_UNCHANGED/, 'cannot publish an unchanged draft');
assert.match(sqlD, /share_offering_profile_versions_no_update[\s\S]*share_offering_profile_versions_no_delete/, 'published history is append-only');
assert.match(sqlD, /_pisao_assert_super_admin\(p_actor_user_id\)/, 'admin RPCs assert super admin');
assert.match(sqlD, /revoke all on public\.share_offering_profiles, public\.share_offering_profile_versions from public, anon, authenticated, service_role;/);
assert.ok(!/grant (insert|update|delete)[^;]*on public\.share_offering_profile/i.test(sqlD), 'no direct writes');
assert.ok(!/share_purchases|share_register_entries|wallet|ledger/i.test(sqlD.replace(/--.*$/gm, '')), 'profiles never touch purchases, register or wallet');
assert.ok(Number(/EXPECTED_DATABASE_MIGRATION = '(\d+)'/.exec(schema)?.[1]) >= 198, 'schema contract covers migration 0198 or later');
assert.match(profileRoute, /sameOrigin\(request\)/, 'profile writes check the origin');
assert.match(profileRoute, /requireSuperAdmin/, 'profile routes are superadmin only');
assert.match(profileRoute, /parseOfferingProfile\(b\.draft\)/, 'draft is validated server-side before the RPC');
assert.ok(!/new URL\(request\.url\)\.host/.test(profileRoute), 'no host comparison behind the Render proxy');
assert.match(infoLib, /if \(projection && stage !== 'NOT_DEPLOYED'\) return null;/, 'projections only for undeployed projects');
assert.match(infoLib, /if \(sales\.length > 0 && stage !== 'OPERATING'\) return null;/, 'sales only for operating businesses');
assert.match(infoLib, /if \(!p\) return base;/, 'an invalid published profile is ignored (fail closed)');
assert.match(infoPage, /mergePublishedProfile\(found\.info, published\)/, 'the investor page shows only what was published');
assert.ok(!/draft/.test(infoPage), 'the investor page never reads the draft');
assert.match(editor, /Guardar y publicar/);
console.log('Share offering profiles (phase D2) invariants passed.');

// ---- Fase E: avisos por correo y barrido de reservas vencidas (migración 0199) ----
const phaseE = (await readdir(dir)).find(f => f.includes('_0199_share_purchase_email_outbox'));
assert.ok(phaseE, 'migration 0199 exists');
const [sqlE, workerCore, workerScript, activityLib, activityRoute, activityReader] = await Promise.all([
  readFile(new URL(phaseE, dir), 'utf8'),
  read('scripts/lib/interest-email-core.mjs'),
  read('scripts/send-interest-emails.mjs'),
  read('src/lib/account/activity-center.ts'),
  read('src/app/api/dashboard/activity-center/route.ts'),
  read('src/lib/account/share-activity-server.ts'),
]);
const codeE = sqlE.replace(/--.*$/gm, '');
assert.match(codeE, /unique \(event_id, recipient_user_id\)/, 'one email intent per event and recipient');
assert.match(codeE, /after insert on public\.share_purchase_events/, 'emails are enqueued by purchase events, not by callers');
assert.match(codeE, /a\.investment_role = 'SUPER_ADMIN'/, 'admin alerts go only to SUPER_ADMIN');
assert.match(codeE, /p\.role = 'admin'/, 'admin alerts also require an admin profile');
assert.match(codeE, /revoke all on public\.share_purchase_email_outbox from public, anon, authenticated, service_role;/, 'outbox is not readable or writable by any API role');
assert.match(codeE, /grant execute on function public\.claim_share_purchase_emails\(integer, integer\) to service_role;/);
assert.ok(!/grant (select|insert|update|delete)[^;]*share_purchase_email_outbox/i.test(codeE), 'no table grants on the outbox');
assert.ok(!/amount|tenths|percent|review_note/i.test(codeE.slice(codeE.indexOf('create table'), codeE.indexOf('create index'))), 'outbox rows carry no amounts, percentages or notes');
assert.ok(!/update public\.share_purchases|insert into public\.share_purchases|share_register_entries|wallet|ledger/i.test(codeE), 'email intents never change purchases, the register or wallet');
assert.ok(Number(/EXPECTED_DATABASE_MIGRATION = '(\d+)'/.exec(schema)?.[1]) >= 199, 'schema contract covers migration 0199 or later');
assert.match(workerCore, /name: 'share_purchase'[\s\S]*optionalUntilMigrated: true/, 'share queue is skipped (not fatal) until 0199 is applied');
assert.match(workerCore, /expire_stale_share_purchases_server/, 'worker can sweep expired reservations');
assert.match(workerScript, /await sweepShareReservations\(/, 'the sweep runs before the queues');
assert.match(activityLib, /eventsFromSharePurchases/);
assert.match(activityRoute, /readShareActivity\(user\.id, N\)/, 'activity reads share purchases only for the signed-in user');
assert.match(activityReader, /\.eq\('user_id', userId\)/, 'the server reader is bound to one user');
assert.ok(!/createAdminClient/.test(activityRoute), 'the service role lives in the bounded reader, not in the route');
assert.ok(!/amount_cop|tenths/.test(activityLib.slice(activityLib.indexOf('eventsFromSharePurchases'), activityLib.indexOf('export type DocumentReminderInput'))), 'activity events never show amounts or percentages');
console.log('Share purchase notifications (phase E) invariants passed.');

// Fase F: condiciones técnicas del concepto jurídico del 25-dic-2026 (migración 0201).
{
  const dirF = new URL('../supabase/migrations/', import.meta.url);
  const fileF = (await readdir(dirF)).find(f => f.includes('_0201_share_closed_placement_conditions'));
  assert.ok(fileF, 'migration 0201 exists');
  const [sqlF, userRouteF, adminRouteF, pageF, libF] = await Promise.all([
    readFile(new URL(fileF, dirF), 'utf8'), read('src/app/api/dashboard/share-purchases/route.ts'),
    read('src/app/api/admin/share-purchases/route.ts'), read('src/app/admin/acciones/page.tsx'), read('src/lib/investment/share-purchases.ts'),
  ]);
  assert.match(sqlF, /raise exception 'SHARE_NOT_INVITED'/, 'only invited people can reserve');
  assert.match(sqlF, /v_count >= 99 then raise exception 'SHARE_INVITE_LIMIT'/, 'at most 99 recipients per receiving company');
  assert.match(libF, /SHARE_RECIPIENT_LIMIT = 99/);
  assert.match(sqlF, /count\(distinct i\.user_id\)[^;]*payment_entity/s, 'recipients are counted per person, not per invitation');
  assert.match(sqlF, /p_tenths >= 100 or pol\.smmlv_cop is null or p_amount_cop >= pol\.smmlv_cop \* 10/, 'double approval at 10 percent, 10 SMMLV, or when the SMMLV is not loaded');
  assert.match(sqlF, /SHARE_SECOND_APPROVER_REQUIRED/, 'the same admin cannot approve twice');
  assert.match(sqlF, /SHARE_REFUND_PROOF_REQUIRED/);
  assert.match(sqlF, /SHARE_REFUND_AMOUNT_MISMATCH/);
  assert.match(sqlF, /drop function public\.close_share_purchase_server\(uuid, uuid, text, text\);/, 'the old reversal without refund proof no longer exists');
  assert.ok(!/smmlv_cop\s+bigint[^,]*default\s+\d/i.test(sqlF), 'the SMMLV value is never invented');
  assert.match(sqlF, /revoke all on public\.share_invitations, public\.share_approval_policy from public, anon, authenticated, service_role;/);
  assert.ok(!/grant (insert|update|delete)[^;]*share_(invitations|approval_policy)/i.test(sqlF), 'no direct writes');
  assert.match(userRouteF, /invited\.has\(String\(o\.offering_id\)\)/, 'the purchase panel opens only for invited people');
  assert.match(adminRouteF, /set_invitation/);
  assert.match(adminRouteF, /set_approval_policy/);
  assert.match(adminRouteF, /p_refund_reference/);
  assert.match(pageF, /Dar segunda aprobación/);
  assert.ok(!/window\.(prompt|alert|confirm)/.test(pageF), 'no browser dialogs in the admin page');
  assert.ok(Number(/EXPECTED_DATABASE_MIGRATION = '(\d+)'/.exec(schema)?.[1]) >= 201, 'schema contract covers migration 0201 or later');
  console.log('Share closed placement conditions (phase F) invariants passed.');
}

// ---- Participación en utilidades (sin venta de acciones) ----
assert.ok(!/compraventa de acciones|CONTRATO DE COMPRAVENTA|Comprar acciones|libro de registro de accionistas/i.test(contractLib), 'contract text no longer sells shares');
assert.match(contractLib, /CONTRATO DE PARTICIPACIÓN EN UTILIDADES/);
assert.match(contractLib, /no vende ni transfiere acciones/);
for (const f of ['src/components/dashboard/SharePurchasePanel.tsx', 'src/components/dashboard/ShareOfferingCatalog.tsx', 'src/lib/investment/share-purchases.ts', 'src/lib/investment/commercial-fiches.ts', 'scripts/lib/interest-email-core.mjs']) {
  assert.ok(!/compra de acciones|comprar acciones|venta de acciones|adquirir acciones/i.test(await read(f)), `${f} uses profit-participation language`);
}
console.log('Share profit-participation language invariants passed.');
