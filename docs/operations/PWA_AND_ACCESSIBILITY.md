# App instalable y accesibilidad

## Instalable (PWA)
- `public/manifest.webmanifest`: nombre, color de tema `#050505`, íconos 192/512 y maskable (moneda dorada sobre fondo de marca), acceso directo a `/dashboard`.
- `public/sw.js`: service worker mínimo. Solo muestra `public/offline.html` cuando una navegación falla por falta de red. **No guarda respuestas, sesiones, API, dashboard ni datos financieros**; solo `offline.html` y el ícono 192.
- `ServiceWorkerRegistration` lo registra solo en producción. `/sw.js` se sirve con `no-cache` (next.config.js) y el proxy excluye estos archivos.
- Al cambiar `offline.html` o los íconos precacheados, subir la versión `CACHE` en `sw.js`.

## Páginas de error
`not-found.tsx`, `error.tsx` y `global-error.tsx` usan `StatusPage` (bilingüe, respeta reduced-motion).

## Auditoría axe
`scripts/a11y-audit.cjs` (manual, requiere `npm i --no-save axe-core`). Páginas públicas auditadas en escritorio y móvil: 0 hallazgos WCAG A/AA tras esta fase. El dashboard exige sesión y no se auditó automáticamente.
