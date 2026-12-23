# Centro de actividad del dashboard

Campana en el encabezado del dashboard (`ActivityBell`) y página `/dashboard/actividad` con línea de tiempo y filtro por área.

## Fuente de datos (solo lectura, sin migración)

`GET /api/dashboard/activity-center` une, por usuario autenticado (sesión por cookie):

- avisos de solicitudes de inversión y mutuos PISÁO (`readStatusNotices`, mismo lector que `/api/dashboard/status-notices`);
- bandeja `dashboard_notification_inbox`;
- depósitos (`wallet_topup_claims`, RLS del usuario);
- últimos movimientos de Wallet y de inversión (`buildFinancialHistory`);
- recordatorio de documento (`my_account_validation_status`).

Cada fuente falla por separado: la respuesta marca `partial: true` y la interfaz muestra lo disponible. La lógica pura está en `src/lib/account/activity-center.ts`.

## "Visto"

Se guarda en `localStorage` por usuario (como `StatusNoticesPanel`). Los avisos pendientes de acción (documento) cuentan en la campana hasta resolverse. Un "leído" entre dispositivos requeriría una tabla y migración nuevas; no existe hoy y necesita aprobación explícita.

## Accesibilidad

Botón con `aria-expanded`/`aria-controls`, panel `role="dialog"` que cierra con Escape y devuelve el foco, regiones `aria-live`, objetivos táctiles de 44 px, animaciones solo con `prefers-reduced-motion: no-preference` y soporte `forced-colors`.
