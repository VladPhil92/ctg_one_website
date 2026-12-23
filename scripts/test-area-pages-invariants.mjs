import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');

// Colores por área: coherentes con DashboardVisual (dorado, coral, ámbar, azul).
const css = await read('src/components/dashboard/AreaPage.module.css');
for (const [area, rgb] of [['invest', '227,182,83'], ['rewards', '255,126,106'], ['learn', '240,160,70'], ['identity', '96,165,250']]) {
  assert.match(css, new RegExp(`data-area='${area}'\\] \\{ --area-rgb: ${rgb}`), `color del área ${area}`);
}
assert.match(css, /prefers-reduced-motion: reduce/, 'respeta reduced-motion');
assert.match(css, /forced-colors: active/, 'respeta forced-colors');
assert.match(css, /max-width: 639px/, 'ajuste móvil');

const surface = await read('src/components/dashboard/AccountSurface.tsx');
assert.match(surface, /prefers-reduced-motion:reduce\)\{\.accountHero,\.accountPanel\{animation:none\}/, 'AccountSurface sin animación con reduced-motion');
assert.doesNotMatch(surface, /rgba\(201,169,98,/, 'AccountSurface usa el color del área, no dorado fijo');

// Cada página rediseñada declara su área.
const expectations = {
  'src/app/dashboard/rewards/page.tsx': 'area="rewards"',
  'src/app/dashboard/accelerate/page.tsx': 'area="rewards"',
  'src/app/dashboard/kyc/page.tsx': 'area="identity"',
  'src/app/dashboard/seguridad/mfa/page.tsx': 'area="identity"',
  'src/app/dashboard/participacion/page.tsx': 'area="invest"',
  'src/app/dashboard/transparencia/page.tsx': 'area="invest"',
  'src/app/dashboard/depositos/page.tsx': 'area="money"',
  'src/app/dashboard/invertir/page.tsx': 'data-area="invest"',
  'src/app/dashboard/invertir/[modalidad]/page.tsx': 'data-area="invest"',
  'src/app/dashboard/invertir/solicitudes/page.tsx': 'data-area="invest"',
  'src/app/dashboard/educacion/page.tsx': 'data-area="learn"',
  'src/app/dashboard/preferencias/page.tsx': 'data-area="identity"',
  'src/app/dashboard/documentos/page.tsx': 'data-area="identity"',
  'src/app/dashboard/historial/page.tsx': 'data-area="money"',
  'src/app/dashboard/seguridad/cuenta/page.tsx': 'data-area="identity"',
  'src/app/dashboard/educacion/instructor/page.tsx': 'data-area="learn"',
  'src/app/dashboard/educacion/operaciones/page.tsx': 'data-area="learn"',
  'src/app/dashboard/educacion/operaciones/ciclo/page.tsx': 'data-area="learn"',
  'src/app/dashboard/educacion/operaciones/servicios/page.tsx': 'data-area="learn"',
  'src/app/dashboard/educacion/servicios/page.tsx': 'data-area="learn"',
};
for (const [file, needle] of Object.entries(expectations)) assert.ok((await read(file)).includes(needle), `${file} declara ${needle}`);

// Solo presentación: el módulo CSS no contiene promesas ni texto de negocio.
assert.doesNotMatch(css, /rentabilidad|garantiz|content:\s*'[A-Za-z]/i, 'CSS sin texto de negocio');
// Transición entre áreas: template con animación que se desactiva con reduced-motion.
assert.match(await read('src/app/dashboard/template.tsx'), /styles\.enter/, 'template del dashboard anima la entrada');
assert.match(css, /\.enter \{ animation: none; \}/, 'transición entre áreas respeta reduced-motion');
console.log('Area pages invariants OK');
