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
assert.match(adminApi, /\['REQUESTED', 'IN_STUDY'\]/, 'La cola admin siempre lista las abiertas.');
assert.match(adminApi, /requireSuperAdmin/); assert.match(adminApi, /sameOrigin/);
assert.match(consent, /VANTAGE-CONSENT-v1/); assert.match(mig, /VANTAGE-CONSENT-v1/, 'Versión de consentimiento alineada.');
assert.match(consent, /no es una aprobación/i);
assert.match(mig, /'vantage-credit-documents', 'vantage-credit-documents', false/, 'Bucket privado.');
assert.doesNotMatch(mig, /create policy[^;]*storage\.objects/i, 'Sin políticas de storage para roles de navegador.');
assert.match(mig, /VANTAGE_DOCUMENTS_REQUIRED/, 'Sin los 5 documentos no se envía.');
for (const k of ['CEDULA_FRENTE', 'CEDULA_REVERSO', 'DESPRENDIBLE_1', 'DESPRENDIBLE_2', 'DESPRENDIBLE_3']) assert.ok(mig.includes(k) && lib.includes(k), `documento ${k}`);
assert.match(mig, /full_name text not null/, 'Nombre completo obligatorio.');
assert.match(docsApi, /sameOrigin/); assert.match(docsApi, /matchesDeclaredFileType/); assert.match(docsApi, /MAX_FILE_BYTES = 8 \* 1024 \* 1024/);
assert.match(adminDoc, /requireSuperAdmin/); assert.match(adminDoc, /createSignedUrl\([^)]*120\)/); assert.match(adminDoc, /view_vantage_credit_document/, 'Ver documento se audita.');
assert.doesNotMatch(userApi, /createSignedUrl/, 'El usuario no recibe URLs de documentos.');
assert.match(panel, /return null/, 'El panel se oculta hasta encender.');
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

console.log('vantage credit invariants ok');
