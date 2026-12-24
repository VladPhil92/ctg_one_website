# Solicitudes de inversión (embudo de interés)

Estado: **implementado en la rama, migración 0173 pendiente de aplicar tras fusión.** Este documento no es fuente de estado en runtime; ver `docs/architecture/SYSTEM_STATE.md`.

## Qué es

Registro auditable de expresiones de interés en las modalidades del dashboard de usuario: acciones de negocios, franquicias y financiamiento privado. Sustituye al `mailto:` como vía principal (el correo queda como alternativa).

**No es** una orden, reserva, contrato, depósito ni asiento contable. No toca wallet, ledger ni inventario, y no promueve ninguna capacidad a `LIVE`.

## Contrato

- Tablas `investment_interest_requests` y `investment_interest_request_events` (historial append-only). RLS activo y sin privilegios para `anon`/`authenticated`; acceso solo por `service_role` desde rutas del servidor.
- El importe de acciones se recalcula en servidor desde `share-offerings.ts` (enteros, décimas de porcentaje); el financiamiento valida rango y plazo con `private-financing.ts`. El navegador nunca fija precios.
- RPC solo servidor: `submit_…` (idempotente por `(user_id, idempotency_key)`, una solicitud abierta por oferta, máximo 5 abiertas y 10 por 24 h), `withdraw_…` (solo el dueño) y `transition_…` (SUPER_ADMIN, nota obligatoria, `admin_audit_log`).
- Estados: `SUBMITTED → IN_REVIEW ⇄ CONTACTED → CLOSED_FORMALIZED | CLOSED_DECLINED`; `WITHDRAWN` solo lo solicita el usuario. Los estados terminales son finales. La máquina vive en SQL y se refleja en `src/lib/investment/interest-requests.ts`.
- La nota interna nunca se expone al usuario; la nota visible se elige por transición.

## Superficies

- Usuario: fichas en `/dashboard/invertir/[modalidad]` y `/dashboard/invertir/solicitudes`.
- Superadmin: `/admin/inversion/solicitudes` (solo `SUPER_ADMIN`; un único operador, sin segundo aprobador).
- Invariantes: `scripts/test-investment-interest-requests-invariants.mjs`.

## Email notices (migration 0174)

A visible admin status change enqueues one row in `investment_interest_email_outbox` (unique per event). `scripts/send-interest-emails.mjs` is an on-demand, service-role worker that leases rows and sends a generic notice through Resend; it carries no notes or amounts. It exits without claiming anything unless `RESEND_API_KEY` and `INTEREST_EMAIL_FROM` are set. Retries back off 5 minutes; after 5 attempts a row becomes `FAILED`. `.github/workflows/interest-email-worker.yml` runs it every 5 minutes; it stays disabled (notice only) until the repository secrets `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `RESEND_API_KEY` and `INTEREST_EMAIL_FROM` exist, and the scheduled run is also gated by the repository variable `INTEREST_EMAIL_WORKER_ENABLED=true`. A manual run with the `test_to` input sends one test email to that address only, without claiming any queued row.

Users can opt out in `/dashboard/preferencias` (`emailInterestNotices`, stored with the other dashboard preferences; default on). The worker closes an opted-out intent as `SENT` with `provider_message_id = 'skipped:opt-out'` without calling the provider. This preference is presentation-only metadata and never authorizes anything.

## Correos de avisos y centro de actividad

Los correos de avisos de solicitudes y mutuos PISÁO enlazan a `/dashboard/actividad?origen=correo&area=invest|portfolio`. La página solo acepta áreas conocidas (`parseActivityAreaParam`), muestra una nota explicativa y no concede nada por el parámetro. El correo sigue sin incluir notas ni montos; el detalle se ve únicamente dentro de la cuenta. El aviso de validación de cuenta sigue apuntando directo a `/dashboard/kyc`. Sin migración.

## Robustez del worker de correos

La lógica vive en `scripts/lib/interest-email-core.mjs` (entrada: `scripts/send-interest-emails.mjs`) y se prueba con proveedor y cliente simulados en `scripts/test-interest-email-worker-behavior.mjs` (sin red).

- Cada llamada al proveedor tiene tiempo límite de 15 s; un fallo de red o timeout falla solo esa fila.
- 429 y 5xx respetan `Retry-After` (acotado a 60–3600 s); el resto de errores reintenta a los 300 s. El tope de 5 intentos sigue en la base de datos.
- Si una cola no puede reclamar filas (p. ej. base de datos caída), se registra y las demás colas siguen; el job termina con código distinto de 0 para que GitHub Actions lo muestre.
- La preferencia de no recibir avisos se revisa antes de llamar al proveedor; la clave de idempotencia por fila no cambia.
