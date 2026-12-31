import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const [lib, checker, overview, publicPage, dashboardPage, services, sitemap, home, wallet] = await Promise.all([
  read('src/lib/credit/vantage-credit.ts'),
  read('src/components/credit/VantageEligibilityChecker.tsx'),
  read('src/components/credit/VantageCreditOverview.tsx'),
  read('src/app/credito-vantage/page.tsx'),
  read('src/app/dashboard/creditos/page.tsx'),
  read('src/config/dashboard-services.ts'),
  read('src/app/sitemap.ts'),
  read('src/app/page.tsx'),
  read('src/app/dashboard/wallet/page.tsx'),
]);

assert.match(lib, /VANTAGE_MAX_AMOUNT_COP = 150_000_000/, 'El tope informado es 150 millones COP.');
assert.match(lib, /Sujeto a estudio de crédito y convenio vigente/, 'Debe incluirse el aviso de estudio de crédito.');
assert.doesNotMatch(lib + overview + checker, /\d+(?:[.,]\d+)?\s?%\s?(?:efectivo|mensual|anual|e\.a)/i, 'No se inventan tasas.');
assert.doesNotMatch(lib + overview + checker, /aprobaci[oó]n (?:inmediata|garantizada)/i, 'No se promete aprobación.');
for (const name of ['Colpensiones', 'FOPEP', 'Fiduprevisora', 'Antioquia', 'Yopal', 'Uribia']) {
  assert.ok(lib.includes(`'${name}'`), `Convenio ${name} debe estar listado.`);
}
assert.match(lib, /hasGarnishments/, 'Los embargos deben bloquear.');
assert.match(lib, /portfolioPurchase/, 'Compra de cartera cuando hay otros créditos.');
assert.doesNotMatch(checker, /fetch\(|supabase|localStorage|sessionStorage/, 'El verificador preliminar no persiste ni envía datos.');
assert.match(dashboardPage, /iniciar-sesion\?next=\/dashboard\/creditos/, 'El dashboard exige sesión.');
assert.match(publicPage, /canonical: 'https:\/\/ctgone\.com\/credito-vantage'/);
assert.match(services, /vantage-credit[\s\S]*status: 'DEVELOPMENT'/, 'No se promueve a LIVE sin evidencia de producción.');
assert.match(sitemap, /\/credito-vantage/);
assert.match(home, /VantageCreditSection/);
assert.match(wallet, /\/dashboard\/creditos/);

// Fase 2: migración, rutas y paneles.
const migDir = new URL('../supabase/migrations/', import.meta.url);
const migFile = (await readdir(migDir)).find((f) => f.includes('_0204_vantage_credit_requests'));
assert.ok(migFile, 'migración 0204 existe');
const [docsApi, adminDoc] = await Promise.all([read('src/app/api/credit/vantage/documents/route.ts'), read('src/app/api/admin/vantage-credit/documents/[id]/route.ts')]);
const [mig, userApi, adminApi, consent, panel, schema] = await Promise.all([
  readFile(new URL(migFile, migDir), 'utf8'),
  read('src/app/api/credit/vantage/route.ts'),
  read('src/app/api/admin/vantage-credit/route.ts'),
  read('src/lib/credit/vantage-consent.ts'),
  read('src/components/credit/VantageRequestPanel.tsx'),
  read('src/lib/observability/schema-version.ts'),
]);
for (const t of ['vantage_credit_settings', 'vantage_credit_requests']) {
  assert.match(mig, new RegExp(`alter table public\\.${t} enable row level security`), `${t} con RLS`);
  assert.match(mig, new RegExp(`revoke all on table[^;]*public\\.${t}[^;]*from public, anon, authenticated, service_role`), `${t} fail closed`);
}
assert.doesNotMatch(mig, /grant[^;]*(insert|update|delete)[^;]*(authenticated|service_role)/i, 'Sin escritura directa.');
assert.match(mig, /enabled boolean not null default false/, 'Apagado por defecto.');
assert.match(mig, /VANTAGE_GARNISHMENT_BLOCKED/, 'Embargos bloquean en SQL.');
assert.match(mig, /kyc_status = 'verified'/, 'Exige KYC verificado.');
assert.match(mig, /vantage_one_open_request_per_user/, 'Una solicitud abierta por usuario.');
assert.match(mig, /append-only/, 'Hechos inmutables.');
assert.doesNotMatch(mig, /insert into public\.(wallet|ledger)/i, 'No toca wallet ni ledger.');
assert.doesNotMatch(mig, /interest_rate|tasa|installment|plazo/i, 'No modela tasas ni plazos.');
for (const fn of ['vantage_credit_set_settings_server', 'vantage_credit_request_server', 'vantage_credit_cancel_server', 'vantage_credit_decide_server']) {
  assert.match(mig, new RegExp(`grant execute on function public\\.${fn}\\([^)]*\\) to service_role`), `${fn} solo service_role`);
}
assert.match(mig, /_pisao_assert_super_admin/, 'Decisiones solo SUPER_ADMIN.');
assert.match(userApi, /sameOrigin/); assert.match(userApi, /auth\.transport !== 'cookie'/);
assert.match(userApi, /accept !== true\) return json\(\{ ok: true, preview: true/, 'Vista previa antes de guardar.');
assert.match(userApi, /body\.accept === true && \(typeof body\.idempotencyKey/, 'La vista previa no exige idempotencyKey.');
assert.match(userApi, /CONSENT_EXPIRED/, 'Aceptar reutiliza el instante de la vista previa.');
assert.match(adminApi, /parseVantageQueue/, 'La cola admin filtra y pagina en servidor.');
assert.match(adminApi, /requireSuperAdmin/); assert.match(adminApi, /sameOrigin/);
assert.match(consent, /VANTAGE-CONSENT-v3/);
const retMig = await readFile(new URL((await readdir(migDir)).find((f) => f.includes('_0206_vantage_credit_retention')), migDir), 'utf8');
assert.match(await readFile(new URL('../supabase/migrations/20261231180000_0218_vantage_consent_v3.sql', import.meta.url), 'utf8'), /consent_version = 'VANTAGE-CONSENT-v3'/, 'Versión de consentimiento alineada (0218).');
assert.match(retMig, /interval '1 year'/, 'Retención de 1 año.');
assert.match(retMig, /app\.vantage_purge/, 'El borrado solo se permite dentro de la función de purga.');
assert.match(retMig, /grant execute on function public\.vantage_credit_purge_expired_server\(uuid\[\]\) to service_role/);
assert.doesNotMatch(retMig, /grant[^;]*(authenticated|anon)/i, 'Sin acceso de navegador.');
assert.match(retMig, /request_id is not null and old\.created_at < now\(\) - interval '30 days' then\s+raise exception 'VANTAGE_DOCUMENTS_REQUIRED'/, 'Un borrador vencido no se puede enviar.');
const docsRoute = await readFile(new URL('../src/app/api/credit/vantage/documents/route.ts', import.meta.url), 'utf8');
assert.match(docsRoute, /randomUUID\(\)/, 'Cada subida tiene su propio objeto de almacenamiento.');
assert.match(consent, /1 año/, 'El consentimiento informa la retención.');
assert.match(consent, /cuenta de pagaduría/, 'El consentimiento informa el desembolso.');
assert.match(consent, /no es una aprobación/i);
assert.match(mig, /'vantage-credit-documents', 'vantage-credit-documents', false/, 'Bucket privado.');
assert.doesNotMatch(mig, /create policy[^;]*storage\.objects/i, 'Sin políticas de storage para roles de navegador.');
assert.match(mig, /VANTAGE_DOCUMENTS_REQUIRED/, 'Sin los 5 documentos no se envía.');
for (const k of ['CEDULA_FRENTE', 'CEDULA_REVERSO', 'DESPRENDIBLE_1', 'DESPRENDIBLE_2', 'DESPRENDIBLE_3']) assert.ok(mig.includes(k) && lib.includes(k), `documento ${k}`);
assert.match(mig, /full_name text not null/, 'Nombre completo obligatorio.');
assert.match(docsApi, /sameOrigin/); assert.match(docsApi, /matchesDeclaredFileType/); assert.match(docsApi, /MAX_FILE_BYTES = 8 \* 1024 \* 1024/);
assert.match(adminDoc, /requireSuperAdmin/); assert.match(adminDoc, /createSignedUrl\([^)]*120\)/); assert.match(adminDoc, /view_vantage_credit_document/, 'Ver documento se audita.');
assert.doesNotMatch(userApi, /createSignedUrl/, 'El usuario no recibe URLs de documentos.');
assert.match(panel, /!state.enabled && state.requests.length === 0/, 'Pausar oculta nuevas solicitudes, no expedientes existentes.');
assert.ok(Number(schema.match(/EXPECTED_DATABASE_MIGRATION = '(\d{4})'/)[1]) >= 204, 'esquema esperado >= 0204');

// Comportamiento de la elegibilidad: se transpila el módulo TS real.
import ts from 'typescript';
const { outputText } = ts.transpileModule(lib, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
const mod = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
const base = { profile: 'pensionado', entity: 'Colpensiones', appointedByContest: null, hasGarnishments: false, hasOtherCredits: false };
assert.equal(mod.evaluateVantageEligibility(base).status, 'preliminary_eligible');
assert.equal(mod.evaluateVantageEligibility({ ...base, hasOtherCredits: true }).portfolioPurchase, true);
assert.equal(mod.evaluateVantageEligibility({ ...base, hasGarnishments: true }).status, 'not_eligible');
assert.equal(mod.evaluateVantageEligibility({ ...base, entity: 'Otra entidad' }).status, 'not_eligible');
assert.equal(mod.evaluateVantageEligibility({ ...base, hasGarnishments: null }).status, 'incomplete');
const teacher = { ...base, profile: 'docente', entity: 'Cali', appointedByContest: true };
assert.equal(mod.evaluateVantageEligibility(teacher).status, 'preliminary_eligible');
assert.equal(mod.evaluateVantageEligibility({ ...teacher, appointedByContest: false }).status, 'not_eligible');
assert.equal(mod.evaluateVantageEligibility({ ...teacher, entity: 'Colpensiones' }).status, 'not_eligible');
assert.match(mod.buildVantageWhatsappUrl(base), /^https:\/\/wa\.me\/573186428218\?text=/);
// Posición privilegiada en los menús y aviso temprano de KYC.
const [constantsSrc, translationsSrc, investorDash, quickActions] = await Promise.all([
  read('src/lib/constants.ts'), read('src/i18n/translations.ts'),
  read('src/components/dashboard/InvestorDashboard.tsx'), read('src/components/dashboard/DashboardQuickActions.tsx'),
]);
const primaryNav = constantsSrc.match(/export const PRIMARY_NAV_ITEMS = \[([\s\S]*?)\] as const;/)[1];
assert.ok(primaryNav.indexOf("href: CTG_WALLET_URL") < primaryNav.indexOf("href: '/credito-vantage'") && primaryNav.indexOf("href: '/credito-vantage'") < primaryNav.indexOf("href: '/products'"), 'Crédito va en el menú superior, justo después de Wallet y antes de Productos.');
assert.match(translationsSrc, /en: 'Credit', es: 'Créditos'/, 'La etiqueta del menú tiene traducción.');
const dashNav = investorDash.match(/const navigation = \[([\s\S]*?)\];/)[1];
const dashHrefs = [...dashNav.matchAll(/href: '([^']+)'/g)].map((m) => m[1]);
assert.deepEqual(dashHrefs.slice(0, 2), ['/dashboard', '/dashboard/creditos'], 'Créditos es la primera opción del menú del dashboard, justo tras Inicio.');
assert.match(investorDash, /grid grid-cols-6/, 'La barra móvil reserva una columna para cada opción.');
assert.match(quickActions, /href: '\/dashboard\/creditos'/, 'Créditos está entre los atajos de inicio.');
assert.match(userApi, /kyc_status/, 'La lectura informa si falta KYC para avisar antes de pedir documentos.');
assert.match(panel, /Primero verifica tu identidad/, 'El panel avisa de KYC antes de mostrar el formulario.');
assert.match(sitemap, /\/credito-vantage', changeFrequency: 'monthly' as const, priority: 0\.9/, 'La página pública tiene prioridad alta en el sitemap.');

// Avisos por correo (migración 0205): mismo patrón que recargas y compra de acciones, genéricos y aislados.
const emailMig = (await readdir(migDir)).find((f) => f.includes('_0205_vantage_credit_email_outbox'));
assert.ok(emailMig, 'migración 0205 existe');
const emailSql = (await readFile(new URL(emailMig, migDir), 'utf8')).replace(/--.*$/gm, '');
const outboxTable = emailSql.split('create table public.vantage_credit_email_outbox')[1].split(');')[0];
assert.match(outboxTable, /event_type text not null check \(event_type in \('REQUESTED', 'IN_STUDY', 'APPROVED', 'REJECTED'\)\)/, 'CANCELLED nunca envía correo.');
assert.match(outboxTable, /unique \(request_id, event_type, recipient_user_id\)/, 'Una intención por solicitud, evento y destinatario.');
assert.match(outboxTable, /audience = 'APPLICANT' or event_type = 'REQUESTED'/, 'Al administrador solo le avisa la llegada de una solicitud.');
assert.doesNotMatch(outboxTable, /amount|entity|decision|note|phone|profile_kind|full_name|document/i, 'La cola no guarda montos, decisión, notas, teléfono ni documentos.');
assert.match(emailSql, /revoke all on public\.vantage_credit_email_outbox from public, anon, authenticated, service_role/);
assert.match(emailSql, /enable row level security/);
for (const fn of ['claim_vantage_credit_emails(integer, integer)', 'complete_vantage_credit_email(uuid, uuid, text)', 'fail_vantage_credit_email(uuid, uuid, text, integer)']) {
  assert.ok(emailSql.includes(`grant execute on function public.${fn} to service_role`), `${fn} solo service_role`);
}
assert.equal((emailSql.match(/security definer set search_path = ''/g) ?? []).length, 4, 'Las cuatro funciones son security definer con search_path vacío.');
assert.match(emailSql, /after insert or update of status on public\.vantage_credit_requests/, 'Es un trigger AFTER: no puede bloquear la solicitud.');
assert.doesNotMatch(emailSql, /update public\.vantage_credit_requests|insert into public\.(wallet|ledger|transactions)\w*/i, 'No modifica solicitudes, wallet ni ledger.');
assert.match(emailSql, /on conflict \(request_id, event_type, recipient_user_id\) do nothing/, 'Idempotente.');
const core = await read('scripts/lib/interest-email-core.mjs');
const vantageBlock = core.split("name: 'vantage_credit'")[1].split(/\n    \{\n      name: '/)[0];
const vantageCode = vantageBlock.replace(/^\s*\/\/.*$/gm, '');
assert.ok(vantageBlock.includes("claim: 'claim_vantage_credit_emails'") && vantageBlock.includes('optionalUntilMigrated: true'), 'El worker usa la cola y no rompe si falta la migración.');
assert.doesNotMatch(vantageCode, /monto|amount|aprobad|rechazad|\$\{c\??\.(?!audience|event_type)/i, 'El correo es genérico: ni monto, ni resultado, ni datos de la solicitud.');
assert.match(vantageBlock, /\/admin\/creditos/);
assert.match(vantageBlock, /Esto no es una aprobación/, 'El acuse deja claro que no es una aprobación.');
assert.ok(Number(schema.match(/EXPECTED_DATABASE_MIGRATION = '(\d{4})'/)[1]) >= 205, 'esquema esperado >= 0205');

const [ciYml, emailDbTest] = await Promise.all([read('.github/workflows/ci.yml'), read('scripts/vantage-credit-email-db-test.sql')]);
assert.match(ciYml, /scripts\/vantage-credit-email-db-test\.sql/, 'La prueba contra PostgreSQL real corre en CI.');
assert.match(emailDbTest, /rollback;/, 'La prueba de base de datos no deja datos.');

// Protagonismo visual: banner del dashboard, lugar en la home y tarjeta para compartir.
const [banner, homePage, creditPage] = await Promise.all([
  read('src/components/dashboard/DashboardCreditBanner.tsx'), read('src/app/page.tsx'), read('src/app/credito-vantage/page.tsx'),
]);
assert.match(banner, /href="\/dashboard\/creditos"/, 'El banner del dashboard lleva a Créditos.');
assert.match(banner, /formatCop\(VANTAGE_MAX_AMOUNT_COP\)[\s\S]*según estudio de crédito y convenio vigente/, 'El tope se informa siempre según estudio y convenio vigente.');
assert.doesNotMatch(banner, /fetch\(|supabase|useEffect|localStorage/, 'El banner es presentación pura: no lee ni modifica datos.');
assert.doesNotMatch(banner.replace(/className="[^"]*"|sizes="[^"]*"/g, ''), /\d+(?:[.,]\d+)?\s?%|aprobaci[oó]n (?:inmediata|garantizada)|sin papeleo/i, 'El banner no inventa tasas ni promete aprobación (se ignoran las clases de estilo).');
assert.ok(investorDash.indexOf('<DashboardQuickActions />') < investorDash.indexOf('<DashboardCreditBanner />'), 'El banner va justo después de los atajos, antes de las guías.');
assert.ok(homePage.indexOf('<ShareOfferingsSection />') < homePage.indexOf('<VantageCreditSection />') && homePage.indexOf('<VantageCreditSection />') < homePage.indexOf('<PataconFestivalGallery />'), 'En la home, Crédito Vantage es el tercer bloque, justo después de las acciones.');
assert.equal((homePage.match(/<VantageCreditSection \/>/g) ?? []).length, 1, 'La sección aparece una sola vez.');
assert.match(creditPage, /openGraph:[\s\S]*alianza-ctg-vantage\.webp/, 'La página define imagen para compartir.');
assert.match(creditPage, /twitter:/);
assert.match(creditPage, /provider: \{ '@type': 'Organization', name: 'Vantage Libranza Plus' \}[\s\S]*broker: \{ '@type': 'Organization', name: 'CTG One Technology'/, 'Vantage concede el crédito y CTG One lo promueve.');
assert.doesNotMatch(creditPage.split('const jsonLd')[1].split('export default')[0], /rate|interest|tasa|plazo|price|offers/i, 'Los datos estructurados no inventan tasas, plazos ni precios.');
assert.match(creditPage, /replace\(\/<\/g, '\\\\u003c'\)/, 'El JSON-LD escapa «<».');
const imgDir = new URL('../public/images/credito-vantage/', import.meta.url);
for (const f of ['alianza-ctg-vantage.webp', 'pareja.webp']) assert.ok((await readdir(imgDir)).includes(f), `${f} existe`);

// Operación de la bandeja: filtros acotados, consulta paginada y fechas reales.
const [ops, adminPanel] = await Promise.all([read('src/lib/credit/vantage-operations.ts'), read('src/components/admin/VantageCreditAdmin.tsx')]);
const opsJS = ts.transpileModule(ops, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { parseVantageQueue, VANTAGE_QUEUE_PAGE_SIZE, VANTAGE_STATUS_GUIDANCE } = await import(`data:text/javascript;base64,${Buffer.from(opsJS).toString('base64')}`);
const parse = params => parseVantageQueue(new URLSearchParams(params));
assert.deepEqual(parse('').statuses, ['REQUESTED', 'IN_STUDY']);
assert.equal(parse('').oldestFirst, true);
assert.equal(parse('state=CLOSED').oldestFirst, false);
assert.deepEqual(parse('state=APPROVED&profile=DOCENTE&page=2'), {
  state: 'APPROVED', profile: 'DOCENTE', page: 2, statuses: ['APPROVED'],
  oldestFirst: false, from: VANTAGE_QUEUE_PAGE_SIZE, to: 2 * VANTAGE_QUEUE_PAGE_SIZE - 1,
});
for (const bad of ['page=0', 'page=-1', 'page=2.5', 'page=1000000', 'state=INVALID', 'profile=invalid']) assert.equal(parse(bad), null);
assert.match(VANTAGE_STATUS_GUIDANCE.APPROVED, /no confirma el desembolso/);
assert.match(adminApi, /range\(filters.from, filters.to\)/, 'Paginación real sobre PostgreSQL.');
assert.match(adminApi, /count: 'exact', head: true/, 'Contadores no dependen de las filas mostradas.');
assert.match(adminApi, /vantage_credit_corrections_snapshot_server/, 'Metadatos efectivos se consultan con RPC acotada.');
assert.match(adminPanel, /showModal\(\)/, 'Confirmación modal antes de ejecutar cambios.');
assert.match(adminPanel, /pending.current/, 'Evita acciones concurrentes desde la UI.');
assert.doesNotMatch(adminPanel, /window.prompt/, 'Formularios explícitos sustituyen prompts nativos.');
assert.match(userApi, /updated_at, decided_at/, 'El cliente recibe solo fechas de su propia solicitud.');
assert.doesNotMatch(userApi.split('export async function POST')[0], /decision_note|study_reference|storage_path/, 'La lectura personal no incluye notas internas, referencias del estudio ni rutas privadas.');
assert.match(panel, /state.enabled && !hasOpen && state.kycVerified/, 'La pausa impide mostrar la creación.');
assert.match(panel, /Actualizar estado/, 'El cliente puede consultar el estado actualizado.');
console.log('vantage credit invariants ok');

// External tracking is distinct from internal decisions; browser roles never get provider evidence.
const providerMigration = (await readdir(migDir)).find(f => f.includes('_0208_vantage_provider_tracking'));
assert.ok(providerMigration);
const providerSql = await readFile(new URL(providerMigration, migDir), 'utf8');
assert.match(providerSql, /enable row level security/);
assert.match(providerSql, /revoke all on table public.vantage_credit_provider_events from public, anon, authenticated, service_role/);
assert.match(providerSql, /references public.vantage_credit_requests\(id\) on delete cascade/);
assert.match(providerSql, /for update/);
assert.doesNotMatch(providerSql, /insert into public\.(wallet|ledger)|update public\.vantage_credit_requests/i);
assert.doesNotMatch(providerSql, /grant[^;]*(insert|update|delete)[^;]*to service_role/i);
const providerRoute = await read('src/app/api/admin/vantage-credit/provider/route.ts');
assert.match(providerRoute, /requireSuperAdmin/);
assert.match(providerRoute, /sameOrigin/);
assert.match(providerRoute, /confirmed !== true/);
assert.doesNotMatch(userApi.split('export async function POST')[0], /provider_reference|evidence_reference|disbursed_amount_cop|actor_user_id/);
const providerModule = await read('src/lib/credit/vantage-provider.ts');
const providerJS = ts.transpileModule(providerModule, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { providerSummary, allowedProviderEvents } = await import(`data:text/javascript;base64,${Buffer.from(providerJS).toString('base64')}`);
const ev = (sequence, event_type, voids_sequence = null) => ({ sequence, event_type, voids_sequence, occurred_on: '2026-12-29' });
assert.equal(providerSummary([]), null);
assert.deepEqual(providerSummary([ev(2,'PROVIDER_APPROVED'),ev(1,'FILED'),ev(3,'VOID_LAST',2)]), { status: 'FILED', occurredOn: '2026-12-29' });
assert.deepEqual(allowedProviderEvents(ev(1,'FILED')), ['PROVIDER_APPROVED', 'PROVIDER_REJECTED', 'VOID_LAST']);
assert.match(ciYml, /scripts\/vantage-provider-db-test\.sql/);
console.log('vantage external tracking invariants ok');

// 0210: generic provider notices and a bounded, global operational snapshot.
const automationMigration = (await readdir(migDir)).find(f => f.includes('_0210_vantage_operational_automation'));
assert.ok(automationMigration);
const automationSql = await readFile(new URL(automationMigration, migDir), 'utf8');
assert.match(automationSql, /after insert on public\.vantage_credit_provider_events/);
assert.match(automationSql, /'PROVIDER_UPDATE_' \|\| new\.sequence::text, 'APPLICANT', r\.user_id/);
assert.match(automationSql, /on conflict \(request_id, event_type, recipient_user_id\) do nothing/);
assert.match(automationSql, /r\.created_at >= now\(\) - interval '1 year'/);
assert.match(automationSql, /for update of o skip locked/);
assert.match(automationSql, /perform public\._pisao_assert_super_admin\(p_actor_user_id\)/);
assert.match(automationSql, /c\.voids_sequence = e\.sequence/);
assert.match(automationSql, /order by elapsed_hours-target_hours desc,id limit 12/);
assert.match(automationSql, /revoke all on function public\.vantage_credit_operations_snapshot_server\(uuid\) from public, anon, authenticated, service_role/);
assert.doesNotMatch(automationSql, /insert into public\.(wallet|ledger)|update public\.vantage_credit_requests/i);
assert.match(adminApi, /vantage_credit_operations_snapshot_server/);
assert.match(adminApi, /queue\.eq\('id', requestId\)/);
const monitor = await read('src/components/admin/VantageOperationsOverview.tsx');
assert.match(monitor, /objetivos? internos/i);
assert.match(monitor, /no plazos garantizados por Vantage/i);
assert.match(monitor, /onOpen\(alert\)/);
assert.match(adminPanel, /VantageOperationsOverview/);
console.log('vantage operational automation invariants ok');

// 0211: local preparation only, never an external integration or dispatch.
const preflightMigration = (await readdir(migDir)).find(f => f.includes('_0211_vantage_integration_preflight'));
assert.ok(preflightMigration);
const preflightSql = await readFile(new URL(preflightMigration,migDir),'utf8');
assert.match(preflightSql,/create table private\.vantage_credit_integration_preparations/);
assert.match(preflightSql,/enable row level security/);
assert.match(preflightSql,/references public\.vantage_credit_requests\(id\) on delete cascade/);
assert.match(preflightSql,/unique \(request_id, provider_version\)/);
assert.match(preflightSql,/revoke all on table private\.vantage_credit_integration_preparations from public, anon, authenticated, service_role/);
assert.match(preflightSql,/for update/);
assert.match(preflightSql,/kyc_status = 'verified'/);
assert.match(preflightSql,/sha256\(convert_to\(r\.consent_snapshot,'UTF8'\)\)/);
assert.match(preflightSql,/o\.bucket_id = 'vantage-credit-documents'/);
assert.match(preflightSql,/v_docs <> 5 or v_present <> 5/);
assert.match(preflightSql,/v_filed then v_state := 'ALREADY_FILED'/);
assert.match(preflightSql,/p_confirmed is not true/);
assert.match(preflightSql,/v_state->>'fingerprint' is distinct from p_expected_fingerprint/);
assert.doesNotMatch(preflightSql,/insert into public\.(wallet|ledger|vantage_credit_provider_events|vantage_credit_email_outbox)|update public\.vantage_credit_requests|net\.http/i);
const preflightRoute = await read('src/app/api/admin/vantage-credit/integration/route.ts');
assert.match(preflightRoute,/requireSuperAdmin/);
assert.match(preflightRoute,/sameOrigin/);
assert.match(preflightRoute,/confirmed !== true/);
assert.doesNotMatch(preflightRoute,/fetch\(|storage\.from\(|export async function GET/);
assert.match(adminApi,/vantage_credit_preflight_snapshot_server/);
assert.match(adminPanel,/VantageIntegrationPreflight/);
assert.doesNotMatch(userApi,/vantage_credit_preflight|vantage_credit_prepare_integration/);
assert.match(ciYml,/scripts\/vantage-integration-preflight-db-test\.sql/);
console.log('vantage integration preparation invariants ok');

const correctionMigration = (await readdir(migDir)).find(f => f.includes('_0212_vantage_document_corrections'));
assert.ok(correctionMigration);
const correctionSql = await readFile(new URL(correctionMigration, migDir), 'utf8');
assert.match(correctionSql, /cardinality\(p_request_ids\)>20/);
assert.match(correctionSql, /select distinct on \(d.kind\) d.\*/);
assert.match(correctionSql, /revision between 1 and 5/);
assert.match(correctionSql, /status='ACCEPTED'/);
assert.match(correctionSql, /VANTAGE_CORRECTION_PENDING/);
const correctionRoute = await read('src/app/api/credit/vantage/corrections/route.ts');
assert.match(correctionRoute, /sameOrigin\(request\)/);
assert.match(correctionRoute, /auth.transport !== 'cookie'/);
assert.match(correctionRoute, /upsert:false/);
assert.ok(correctionRoute.indexOf('vantage_credit_reserve_correction_server') < correctionRoute.indexOf('.upload('));
assert.ok(correctionRoute.indexOf('.upload(') < correctionRoute.indexOf('vantage_credit_submit_correction_server'));
console.log('vantage document corrections invariants ok');

const incidentMigration = (await readdir(migDir)).find(f => f.includes('_0213_vantage_external_incidents'));
assert.ok(incidentMigration);
const incidentSql = await readFile(new URL(incidentMigration,migDir),'utf8');
assert.match(incidentSql,/enable row level security/);
assert.match(incidentSql,/vantage_incidents_open_request_idx/);
assert.match(incidentSql,/cardinality\(p_request_ids\)>20/);
assert.match(incidentSql,/r.user_id=p_requester_user_id/);
assert.match(incidentSql,/order by i.due_at,i.id limit 12/);
assert.match(incidentSql,/for update/);
assert.match(incidentSql,/on delete cascade/);
assert.match(incidentSql,/p_action='RESOLVED' and v_filing is distinct from i.filing_sequence/);
assert.doesNotMatch(incidentSql,/insert into public.vantage_credit_provider_events|update public.vantage_credit_requests|insert into storage.objects/i);
const incidentRoute=await read('src/app/api/admin/vantage-credit/incidents/route.ts');
assert.match(incidentRoute,/requireSuperAdmin/);
assert.match(incidentRoute,/sameOrigin\(request\)/);
assert.match(incidentRoute,/confirmed!==true/);
assert.match(userApi,/pendingIncidentRequests/);
console.log('vantage external incident invariants ok');

const followupMigration=(await readdir(migDir)).find(f=>f.includes('_0214_vantage_followup_escalation'));
assert.ok(followupMigration);
const followupSql=await readFile(new URL(followupMigration,migDir),'utf8');
assert.match(followupSql,/i.due_at<=now\(\)/);
assert.match(followupSql,/e.recorded_at<=now\(\)-interval '120 hours'/);
assert.match(followupSql,/private.ctg_superadmin_owner/);
assert.match(followupSql,/on conflict on constraint vantage_email_unique_intent do nothing/);
assert.match(followupSql,/skipped:no-longer-due/);
assert.match(followupSql,/for update of o skip locked limit 50/);
assert.match(followupSql,/revoke all on function private.vantage_followup_due\(\) from public,anon,authenticated,service_role/);
assert.doesNotMatch(followupSql,/insert into public.vantage_credit_provider_events|update public.vantage_credit_requests|insert into storage.objects/i);
console.log('vantage automated follow-up invariants ok');

const qualityMigration=(await readdir(migDir)).find(f=>f.includes('_0215_vantage_pilot_quality'));
assert.ok(qualityMigration);
const qualitySql=await readFile(new URL(qualityMigration,migDir),'utf8');
assert.match(qualitySql,/quality_revision integer not null default 0/);
assert.match(qualitySql,/p_checks is distinct from/);
assert.match(qualitySql,/identityMatch.*incomeDocuments.*requirementsReviewed.*authorizedChannel/);
assert.match(qualitySql,/for update/);
assert.match(qualitySql,/v_state->>'fingerprint' is distinct from p_expected_fingerprint/);
assert.match(qualitySql,/prep.quality_revision::bigint=p_expected_revision::bigint\+1/);
assert.match(qualitySql,/p_action='WITHDRAW'/);
assert.match(qualitySql,/filed_recorded_at/);
assert.match(qualitySql,/filedUnreviewed/);
assert.match(qualitySql,/from public,anon,authenticated,service_role/);
assert.doesNotMatch(qualitySql,/insert into public\.(wallet|ledger|vantage_credit_provider_events|vantage_credit_email_outbox)|update public\.vantage_credit_requests|net\.http/i);
const qualityRoute=await read('src/app/api/admin/vantage-credit/quality/route.ts');
assert.match(qualityRoute,/requireSuperAdmin/);
assert.match(qualityRoute,/sameOrigin\(request\)/);
assert.match(qualityRoute,/confirmed !== true/);
assert.doesNotMatch(qualityRoute,/fetch\(|storage\.from\(|export async function GET/);
assert.doesNotMatch(userApi,/vantage_credit_record_quality_server|qualityRevision|qualityReviewedAt/);
console.log('vantage supervised pilot quality invariants ok');

const outcomeMigration=(await readdir(migDir)).find(f=>f.includes('_0216_vantage_outcome_reconciliation'));
assert.ok(outcomeMigration);
const outcomeSql=await readFile(new URL(outcomeMigration,migDir),'utf8');
assert.match(outcomeSql,/enable row level security/);
assert.match(outcomeSql,/on delete cascade/);
assert.match(outcomeSql,/unique \(request_id,idempotency_key\)/);
assert.match(outcomeSql,/for update/);
assert.match(outcomeSql,/v_version<>p_expected_version/);
assert.match(outcomeSql,/v_revision<>p_expected_revision/);
assert.match(outcomeSql,/v_event.event_type not in \('PROVIDER_REJECTED','DISBURSED'\)/);
assert.match(outcomeSql,/limit 12/);
assert.doesNotMatch(outcomeSql,/insert into public\.(wallet|ledger|vantage_credit_provider_events|vantage_credit_email_outbox)|update public\.vantage_credit_requests|net\.http/i);
const outcomeRoute=await read('src/app/api/admin/vantage-credit/reconciliation/route.ts');
assert.match(outcomeRoute,/requireSuperAdmin/);
assert.match(outcomeRoute,/sameOrigin\(request\)/);
assert.match(outcomeRoute,/confirmed!==true/);
assert.doesNotMatch(outcomeRoute,/fetch\(|storage\.from\(|export async function GET/);
assert.doesNotMatch(userApi,/outcomeSnapshot|outcome_reviews_snapshot_server|outcome_review_server/);
console.log('vantage terminal outcome reconciliation invariants ok');

const readinessMigration=(await readdir(migDir)).find(f=>f.includes('_0217_vantage_pilot_readiness'));
assert.ok(readinessMigration);
const readinessSql=await readFile(new URL(readinessMigration,migDir),'utf8');
assert.match(readinessSql,/p_checks is distinct from/);
assert.match(readinessSql,/reconciledDisbursements/);
assert.match(readinessSql,/VANTAGE_PILOT_BLOCKED/);
assert.match(readinessSql,/pg_advisory_xact_lock/);
assert.match(readinessSql,/vantage_pilot_withdrawn/);
assert.match(readinessSql,/insert into public\.admin_audit_log/);
assert.match(readinessSql,/revoke all on function private\.vantage_pilot_readiness_evidence\(\) from public,anon,authenticated,service_role/);
assert.doesNotMatch(readinessSql,/insert into public\.(wallet|ledger|vantage_credit_provider_events|vantage_credit_email_outbox)|update public\.(vantage_credit_requests|vantage_credit_settings)|net\.http/i);
const readinessRoute=await read('src/app/api/admin/vantage-credit/pilot-readiness/route.ts');
assert.match(readinessRoute,/requireSuperAdmin/);
assert.match(readinessRoute,/sameOrigin\(request\)/);
assert.match(readinessRoute,/confirmed !== true/);
assert.doesNotMatch(readinessRoute,/fetch\(|storage\.from\(|export async function GET/);
assert.doesNotMatch(userApi,/pilotReadiness|vantage_credit_pilot_readiness_server|vantage_credit_record_pilot_acceptance_server/);
console.log('vantage pilot readiness invariants ok');
