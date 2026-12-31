// Invariantes de los controles derivados del concepto jurídico Fase 03 (22-dic-2026). Todo sigue APAGADO por defecto.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const need = (src, fragment, label) => assert.ok(src.includes(fragment), `${label} missing: ${fragment}`);
const b64 = (js) => 'data:text/javascript;base64,' + Buffer.from(js).toString('base64');
const tr = (p) => ts.transpile(read(p), { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 });
const k = await import(b64(tr('src/lib/investment/pisao-compliance.ts')));

// Rango en SMMLV (enteros, bordes inclusivos).
const smmlv = 1_750_905;
assert.equal(k.productiveBand(100_000, smmlv), 'POPULAR_UP_TO_6');
assert.equal(k.productiveBand(6 * smmlv, smmlv), 'POPULAR_UP_TO_6');
assert.equal(k.productiveBand(6 * smmlv + 1, smmlv), 'URBAN_UP_TO_25');
assert.equal(k.productiveBand(25 * smmlv, smmlv), 'URBAN_UP_TO_25');
assert.equal(k.productiveBand(25 * smmlv + 1, smmlv), 'LARGER_UP_TO_120');
assert.equal(k.productiveBand(100_000_000, smmlv), 'LARGER_UP_TO_120');
assert.equal(k.productiveBand(120 * smmlv + 1, smmlv), null);
assert.equal(k.productiveBand(1.5, smmlv), null, 'no decimals');

// Clasificación: la menor entre la tasa pactada y el tope; si el tope no cubre la tasa, no hay contrato.
const cert = { valid_from: '2026-12-01', valid_to: '2026-12-31', resolution: 'R', smmlv_cop: smmlv, ceiling_up_to_6_bp: 9191, ceiling_up_to_25_bp: 6467, ceiling_up_to_120_bp: 4373 };
assert.equal(k.classifyProductiveLoan(100_000_000, cert)?.ceilingBp, 4373);
assert.equal(k.classifyProductiveLoan(100_000_000, { ...cert, ceiling_up_to_120_bp: 4235 }), null, 'tope 42,35 % < 42,58 %: bloquea');
assert.equal(k.classifyProductiveLoan(100_000_000, { ...cert, ceiling_up_to_120_bp: 4258 })?.ceilingBp, 4258, 'tope igual a la tasa: permitido');
assert.equal(k.classifyProductiveLoan(100_000, null), null, 'sin certificación no hay contrato');
assert.equal(k.PISAO_AGREED_RATE_BP, 4258);
assert.deepEqual({ ...k.PISAO_AGREED_RATE_BP_BY_TERM }, { 12: 4258, 24: 3608, 36: 3138 });
assert.deepEqual({ ...k.PISAO_MONTHLY_RATE_BP_BY_TERM }, { 12: 300, 24: 260, 36: 230 });
// La tasa depende del plazo: un tope de 40,00 % bloquea 12 meses pero admite 24 y 36.
assert.equal(k.classifyProductiveLoan(100_000_000, { ...cert, ceiling_up_to_120_bp: 4000 }, 12), null);
assert.equal(k.classifyProductiveLoan(100_000_000, { ...cert, ceiling_up_to_120_bp: 4000 }, 24)?.ceilingBp, 4000);
assert.equal(k.classifyProductiveLoan(100_000_000, { ...cert, ceiling_up_to_120_bp: 3200 }, 24), null);
assert.equal(k.classifyProductiveLoan(100_000_000, { ...cert, ceiling_up_to_120_bp: 3200 }, 36)?.ceilingBp, 3200);
assert.equal(k.classifyProductiveLoan(100_000_000, { ...cert, ceiling_up_to_120_bp: 3137 }, 36), null);

// Salud de la certificación mensual.
assert.equal(k.certificationHealth(null, '2026-12-10').health, 'MISSING');
assert.equal(k.certificationHealth(cert, '2027-01-02').health, 'EXPIRED');
assert.equal(k.certificationHealth(cert, '2026-12-28').health, 'EXPIRING_SOON');
assert.equal(k.certificationHealth(cert, '2026-12-10').health, 'OK');
assert.equal(k.certificationHealth({ ...cert, ceiling_up_to_120_bp: 4235 }, '2026-12-10').health, 'BELOW_AGREED_RATE');

// Revelación de vinculación: nada que sugiera independencia, ni en el aviso ni en el contrato.
assert.match(k.PISAO_AFFILIATION_DISCLOSURE, /mismo grupo empresarial/);
assert.match(k.PISAO_AFFILIATION_DISCLOSURE, /conflicto de interés/);
const contractSrc = read('src/lib/investment/pisao-mutuo-contract.ts');
need(contractSrc, 'PISAO_AFFILIATION_DISCLOSURE', 'contract discloses the affiliation');
need(contractSrc, "platformCompensation: 'una comisión del 2 % del monto de cada mutuo, pagada por PISÁO a la plataforma'", 'commission confirmed by the administrator is disclosed');
assert.ok(!/actúa únicamente como medio tecnológico|independiente/i.test(contractSrc.replace(/\/\/.*$/gm, '')), 'clause 1 must not suggest independence');
need(contractSrc, 'input.classification.bandLabel', 'contract records the productive-credit classification');
need(contractSrc, 'retención en la fuente', 'contract mentions withholding');
need(read('src/lib/investment/pisao-loans.ts'), 'classifyProductiveLoan', 'contract is only built with a covering certification');
need(read('src/components/dashboard/PisaoLoanFlow.tsx'), 'PISAO_AFFILIATION_DISCLOSURE', 'UI shows the disclosure before acceptance');
need(read('src/components/dashboard/PisaoLoanFlow.tsx'), 'PISAO_RISK_WARNINGS_ES', 'UI shows risk warnings before acceptance');
need(read('src/components/admin/PisaoOfferControls.tsx'), 'certificationHealth', 'admin sees the monthly certification status');

assert.equal(k.PISAO_WITHHOLDING_RATE_PCT, 4, 'retención sobre intereses fijada en 4 % por el administrador (29-dic-2026)');
need(read('src/app/admin/inversion/mutuos/page.tsx'), 'PISAO_WITHHOLDING_RATE_PCT', 'el panel muestra la tarifa de retención');

// Nada cambia el interruptor ni agrega migraciones en este paquete.
assert.ok(Number(/EXPECTED_DATABASE_MIGRATION = '(\d+)'/.exec(read('src/lib/observability/schema-version.ts'))?.[1]) >= 194, 'el contrato de esquema no retrocede de la migración 0194');
console.log('PISÁO compliance invariants (concepto Fase 03): PASS');
