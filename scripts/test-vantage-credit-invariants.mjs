import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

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
console.log('vantage credit invariants ok');
