# Visibilidad de aprobación: avisos in-app y métricas del embudo

Sin migración ni tabla nueva. Todo se deriva de estados existentes.

- **Avisos al usuario** (`GET /api/dashboard/status-notices`, panel `StatusNoticesPanel` en el dashboard): reflejan el estado actual de las solicitudes de inversión (`investment_interest_requests`) y de los mutuos PISÁO (`pisao_loans`, cuotas pagadas). Solo lectura, limitado al usuario autenticado. No envían correo: el correo existente (outbox de mutuos y correos de solicitudes) sigue siendo independiente. «Visto» se guarda en el navegador (`localStorage`), no en base de datos.
- **Tono**: motivador; no hay avisos de mora ni incumplimiento (eso queda en el contrato).
- **Superadmin** (`GET /api/admin/investment/funnel`, `InvestmentFunnelPanel` en `/admin`): solicitudes y mutuos por estado con montos, comprobantes pendientes, tiempo medio de aprobación (comprobante → confirmación) y total pendiente. Solo SUPER_ADMIN; falla cerrado si hay más de 20.000 filas.
- Cifras con punto de miles (`formatCopDots`). Los montos son enteros COP.
- Si más adelante se quiere «leído» entre dispositivos o avisos con historial, requeriría una tabla nueva y migración aprobada por Pablo.
