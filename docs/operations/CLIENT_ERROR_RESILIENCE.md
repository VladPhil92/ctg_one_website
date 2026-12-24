# Resiliencia del dashboard y reporte de errores del cliente

Estado: implementado, **reporte apagado por defecto**. Sin migración.

## Estados de carga y error
- Carga: `loading.tsx` por sección usando `DashboardSkeleton`.
- Error: `DashboardErrorState` (retry, enlace al dashboard, referencia `digest`). Usado por `src/app/dashboard/error.tsx` y por `error.tsx` de cada sección del dashboard (wallet, invertir, portafolio, inversión, KYC, actividad, documentos, educación, historial, seguridad, rewards, accelerate, depósitos, avisos, participación, preferencias, transparencia, revisión de identidad y recuperación de identidad). `security` e `identity-recovery` también tienen `loading.tsx`. No modifica saldos ni operaciones.

## Reporte de errores (primera parte, apagado)
- Cliente: `NEXT_PUBLIC_CLIENT_ERROR_REPORTING=1`; servidor: `CLIENT_ERROR_REPORTING_ENABLED=1`. Ambos deben estar activos.
- Contenido: superficie, nombre seguro del error, `digest` y ruta normalizada. Nunca mensaje, stack, usuario, correo, montos ni query.
- Destino: solo el log estructurado propio (`client.render_error`). Sin terceros, sin base de datos, con límite de frecuencia.

## Pruebas
- `scripts/test-client-error-resilience-invariants.mjs` (en `npm test`).
- `tests/e2e/critical-journeys.spec.mjs`: registro, recorridos con sesión simulada en Supabase local aislado del CI (invertir, solicitudes, portafolio, KYC, actividad, documentos, historial, avisos, preferencias, rewards, transparencia, participación, seguridad de la cuenta) y Wallet por navegación interna; el reintento ya lo cubre dashboard-validation. El mutuo PISÁO (depende del abogado) y el alta completa con confirmación por correo no tienen E2E aún. No toca datos reales.
