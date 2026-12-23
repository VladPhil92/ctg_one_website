import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL('../' + path, import.meta.url), 'utf8');

// Manifest: installable, brand colours, required icons incl. maskable.
const manifest = JSON.parse(await read('public/manifest.webmanifest'));
assert.equal(manifest.display, 'standalone');
assert.equal(manifest.theme_color, '#050505');
assert.ok(manifest.start_url.startsWith('/'), 'start_url relativo');
const sizes = manifest.icons.map((i) => `${i.sizes}:${i.purpose}`);
for (const need of ['192x192:any', '512x512:any', '512x512:maskable']) assert.ok(sizes.includes(need), `ícono ${need}`);
for (const icon of manifest.icons) await read('public' + icon.src).catch(() => assert.fail(`falta ${icon.src}`));

// Service worker: offline fallback only. Nothing sensitive may be cached.
const sw = await read('public/sw.js');
assert.ok(sw.includes("request.mode !== 'navigate'"), 'solo navegaciones');
assert.ok(!/cache\.put|cache\.add\(request|caches\.open\([^)]*\)\.then\(\s*\(?c\)?\s*=>\s*c\.put/.test(sw), 'no cachea respuestas de red');
assert.ok(sw.includes("OFFLINE_URL = '/offline.html'") && sw.includes('PRECACHE = [OFFLINE_URL'), 'precache de la página sin conexión');
for (const forbidden of ['/api', '/dashboard', '/wallet', 'supabase']) {
  assert.ok(!sw.includes(`'${forbidden}`), `sw no debe tratar ${forbidden}`);
}
const offline = await read('public/offline.html');
assert.ok(offline.includes('noindex'), 'offline no indexable');

// Wiring.
const layout = await read('src/app/layout.tsx');
assert.ok(layout.includes("manifest: '/manifest.webmanifest'") && layout.includes('<ServiceWorkerRegistration />'));
const proxy = await read('src/proxy.ts');
assert.ok(proxy.includes('sw.js|manifest.webmanifest|offline.html'), 'el proxy no procesa archivos PWA');
const cfg = await read('next.config.js');
assert.ok(cfg.includes("source: '/sw.js'") && cfg.includes('no-cache'), 'sw.js siempre revalidado');

// Error pages exist and respect reduced motion.
for (const f of ['src/app/not-found.tsx', 'src/app/error.tsx', 'src/app/global-error.tsx']) await read(f);
assert.ok((await read('src/components/status/StatusPage.module.css')).includes('prefers-reduced-motion'));

// Accessibility fixes stay in place.
assert.ok((await read('src/components/sections/ContactSection.tsx')).includes('<h1 '), 'contacto tiene h1');
assert.ok((await read('src/components/sections/RewardsSection.tsx')).includes('<h1 '), 'rewards tiene h1');
assert.ok((await read('src/components/LanguageSwitcher.tsx')).includes('item.toUpperCase()}, ${label}'), 'nombre accesible incluye el texto visible');

console.log('PWA y accesibilidad: invariantes OK');
