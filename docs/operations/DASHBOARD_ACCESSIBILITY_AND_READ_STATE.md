# Dashboard: auditoría de accesibilidad y «leído» entre dispositivos

Estado de este documento: instantánea de la fase A (2026-12-23). La verdad vigente sigue en `src/lib/observability/schema-version.ts` y en el código.

## 1. Auditoría de accesibilidad del dashboard

El dashboard exige sesión y no hay cuenta de prueba. Método usado (no versionado, nada toca producción):

- servidor de desarrollo con `NEXT_PUBLIC_UI_PREVIEW=1` y dos parches **locales y temporales** (un `useAuth` con usuario simulado y un `createClient` de servidor que devuelve un cliente vacío). Se revierten antes de confirmar cambios;
- Playwright con rutas simuladas para `/api/**` (503 por defecto; datos simulados solo para el centro de actividad);
- axe-core (`wcag2a/aa`, `wcag21a/aa`, `best-practice`) en escritorio (1280) y móvil (390), más Lighthouse (accesibilidad y buenas prácticas) y un recorrido con Tab de 45 paradas por página comprobando foco visible.

Alcance: `/dashboard`, `/dashboard/{actividad,notificaciones,documentos,historial,portafolio,invertir,wallet,depositos,educacion,rewards,preferencias,transparencia,participacion,accelerate,kyc,seguridad/cuenta,seguridad/mfa}` y `/inversion/app`. Se auditan estados vacíos o de error (la API simulada no devuelve datos de negocio): una auditoría con cuenta real sigue pendiente.

Correcciones (sin cambiar el diseño aprobado):

- contraste: texto `text-white/20…/48` pasa a `/55` en las páginas y componentes del dashboard; el CSS embebido de `AccountSurface` sube sus tintas de texto a ≥ 0,5; sin ese cambio había 3,1–4,4:1;
- el botón primario sólido de las áreas (`AreaPage.module.css`) quedaba con texto oscuro sobre una tinta translúcida (1,36:1, p. ej. «Guardar contraseña»); ahora usa el color sólido del área;
- landmark `main` en `/inversion/app` y `h1` en `/dashboard/notificaciones` (el título del buzón pasa a h1 cuando ocupa la página);
- el código decorativo de las tarjetas de `/inversion/app` se oculta a lectores de pantalla.

Resultado: axe sin hallazgos en el contenido propio de las páginas; Lighthouse accesibilidad 100 en `/dashboard`, `/dashboard/documentos` y `/dashboard/wallet`. Orden de tabulación coherente y foco visible en todas las paradas.

Pendiente fuera de este paquete (lo corrige el PR de PWA/accesibilidad, que toca `Navbar` y `LanguageSwitcher`): `label-content-name-mismatch` en el selector de idioma y el logo, y el landmark de «contenido principal» del `Navbar`. No se tocaron esos archivos aquí para evitar conflictos.

## 2. «Leído» entre dispositivos (migración 0193)

Antes, el «visto» del centro de actividad vivía solo en `localStorage`. La migración `20261223200000_0193_activity_center_read_state.sql` añade **una fila por usuario** con una marca monotónica `seen_through`.

- Solo informativo: no oculta ni altera avisos, saldos, ledger ni permisos; solo baja el contador de «sin ver».
- Solo el dueño: RLS activada y forzada, política `SELECT` con `auth.uid()`. El navegador no tiene `INSERT/UPDATE/DELETE`; la única escritura es `mark_activity_center_seen(timestamptz)`, que toma el usuario de `auth.uid()` y no recibe ids.
- Monótona y acotada: la marca solo avanza (`greatest`) y un valor futuro se recorta a «ahora» (+5 min de tolerancia de reloj).
- Con el patrón de 0171/0175: cuerpos `SECURITY DEFINER` en `dashboard_private` y envolturas `SECURITY INVOKER` públicas; ningún permiso a `anon`.
- API: `GET/PATCH /api/dashboard/activity-center/seen` (solo cookie, `sameOrigin` en la escritura). El `GET` del centro de actividad sigue siendo de solo lectura.
- Respaldo: si la migración no está aplicada la API responde 503 y el hook conserva el «visto» local, igual que antes. Se usa la marca más reciente entre navegador y servidor.
- Prueba en PostgreSQL desechable: `scripts/activity-center-read-state-db-test.sql` (paso en CI antes del Golden Path).
- **No aplicada en producción.** Requiere la aprobación explícita de Pablo. Al fusionar, `EXPECTED_DATABASE_MIGRATION` pasa a `0193`: no fusionar este PR antes de aplicar la migración, o el chequeo de esquema de producción fallará.
