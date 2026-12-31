# Mutuo con interés PISÁO (contrato, comprobante, validación e intereses)

Estado: **implementado en la rama; migración 0176 pendiente de aplicar tras fusión. El cobro está APAGADO por defecto.** Este documento no es fuente de estado en runtime; ver `docs/architecture/SYSTEM_STATE.md`.

## Qué es

Flujo para que un usuario con identidad verificada preste capital a Grupo PISÁO Food & Drinks S.A.S. (NIT 902.061.027) mediante un contrato de mutuo mercantil con interés a 12, 24 o 36 meses: solo intereses hasta los últimos tres meses y capital en tres cuotas iguales al final. Reutiliza la mecánica del simulador (`private-financing.ts`, 3 % mensual sobre saldo pendiente, enteros).

**Naturaleza declarada (guía del abogado de Pablo, 2026-12-22).** El interés del 3 % mensual se considera viable solo si el mutuo se declara siempre como crédito empresarial de fortalecimiento y expansión económica, no como préstamo de consumo ordinario. Esa declaración debe constar de forma consistente en el contrato (cláusulas 2, 3 y 13), el formulario, la home pública y las fichas. No cambiar esa redacción sin revisión jurídica.

**No escribe en el libro mayor de Saldo CTG.** La posición "Inversión en PISÁO" es capital comprometido con un tercero, no saldo gastable ni retirable. Vive en `pisao_loans` / `pisao_loan_installments`.

## Flujo y estados

`AWAITING_PAYMENT → PAYMENT_SUBMITTED → ACTIVE → COMPLETED`, con `REJECTED` y `EXPIRED` como terminales.

1. El usuario fija monto ($100.000 a $100.000.000) y plazo, lee el texto exacto del contrato y lo acepta. El servidor fija fecha/hora (hora de Colombia), referencia `PISAO-XXXXXXXX`, hash SHA-256 y guarda el texto firmado (inmutable).
2. Ve el QR de PISÁO (el mismo de `/api/wallet/payment-qr`, estático: la referencia va en el mensaje del pago) y sube el comprobante (JPG/PNG/WebP/PDF, 8 MB, firma de archivo validada, bucket privado `payment-proofs`, SHA-256 único). Vence a las 48 h sin comprobante.
3. En `/admin/inversion/mutuos` el SUPER_ADMIN usa "Ver documento" (URL firmada de 120 s, auditada), verifica en su banco y **digita el monto recibido**. Solo coincidencia exacta activa el mutuo (`PISAO_AMOUNT_MISMATCH` no cambia nada y queda auditado). Al activar se genera el calendario completo.
4. Intereses y capital: el SUPER_ADMIN marca cada cuota como pagada, en orden, sin comprobante (la evidencia se lleva fuera del sistema). Al pagar la última el mutuo pasa a `COMPLETED`.

## Garantías

- Fail-closed: el usuario solo puede crear solicitudes si `pisao_loan_settings.enabled` y la versión del contrato coincide. Habilitar exige además que el texto no tenga campos legales pendientes (`PISAO_MUTUO_TERMS` en `pisao-mutuo-contract.ts`) y un motivo auditado.
- Idempotencia: `(user_id, idempotency_key)` en la creación; confirmación, rechazo y pago de cuota devuelven el mismo resultado en reintentos; bloqueo de fila y advisory locks.
- Un comprobante (hash) no puede respaldar dos solicitudes. Eventos append-only. Todo SUPER_ADMIN action en `admin_audit_log`.
- Solo `service_role` ejecuta las funciones; las tablas no tienen acceso para `anon` ni `authenticated`.
- Invariantes: `scripts/test-pisao-mutuo-loans-invariants.mjs`.

## Antes de habilitar

El contrato v1.0 (`pisao-mutuo-contract.ts`) está redactado completo (naturaleza de mutuo mercantil, destino de fondos, tasa/plazo/monto fijados por la plataforma, límite de usura con reducción de pleno derecho, desembolso, mora, riesgos, firma electrónica Ley 527 de 1999 y Decreto 2364 de 2012, mérito ejecutivo, datos personales, controversias). Los datos de hecho de `PISAO_MUTUO_TERMS` están cargados (representante legal, domicilio y correo de PISÁO, operador de la plataforma). Si alguno vuelve a `null`, el contrato no se genera y el interruptor no puede encenderse.

El abogado de Pablo revisó y aprobó el texto (2026-12-21). Se enciende desde `/admin/inversion/mutuos` con motivo auditado. Marcar la casilla de aceptación firma y pasa al pago.

## Avisos por correo (migración 0177)

Cuando el SUPER_ADMIN confirma el pago, rechaza o marca una cuota como pagada, un trigger encola una intención de correo (`pisao_loan_email_outbox`, una por evento, idempotente). El mismo trabajador `scripts/send-interest-emails.mjs` la envía por Resend: correo genérico que enlaza a `/dashboard/invertir`, sin montos, notas ni calendario. Respeta la preferencia `emailInterestNotices` y falla cerrado sin `RESEND_API_KEY`/`INTEREST_EMAIL_FROM`. Reintenta cada 5 minutos, máximo 5 intentos. El trabajador se ejecuta a mano; no hay programador.

## FP-04: lectura de portafolio y actividad
- El resumen financiero y el portafolio incorporan mutuos ACTIVE/COMPLETED, cobrados y confirmados; los pendientes quedan excluidos.
- La consulta es de solo lectura y de alcance del usuario autenticado; nunca modifica el saldo de Wallet.
- Se distingue capital histórico, capital pendiente, capital devuelto, interés registrado como pagado e interés pendiente de calendario. Los pagos administrativos aparecen en actividad e informe CSV como conceptos separados, sin inferir créditos de Wallet.
- Un calendario incompleto o datos incoherentes devuelven estado no disponible, no un saldo cero. Límite de seguridad de 500 posiciones por usuario.
- Validación pendiente en producción con mutuo confirmado de prueba, incluida reconciliación de pago real y evidencias.

## Closed offer and rate ceiling (0191)

New requests require all of: collection enabled, a current rate certification whose ceiling for the amount band covers
42.58 % E.A., an active invitation for the lender, and room under the aggregate limits (18 lenders, 45 outstanding
obligations). A SUPER_ADMIN manages invitations and records the monthly certification at `/admin/inversion/mutuos`,
copying the figures from the official resolution; the migration seeds none, so it blocks new requests until then.

Not covered: the ceiling is checked when the request is signed, not at later installments, and existing schedules are
not recalculated. The bands assume urban productive credit. Also pending from the legal opinion: contract wording and
disclosure, withholding (set to 4 % on 2026-12-29, see `PISAO_WITHHOLDING_RATE_PCT`), signature reinforcements and the registrations with third parties.

## Concepto jurídico Fase 03 (22-dic-2026)

El texto del contrato pasó a `v1.2` (aprobada por el abogado de Pablo; vigente en producción desde 2026-12-24; retención fijada en 4 % el 2026-12-29): revela la vinculación PISÁO–CTG One, registra la clasificación de crédito productivo urbano (rango en SMMLV, tope certificado) y menciona la retención en la fuente. El campo `platformCompensation` de `PISAO_MUTUO_TERMS` declara la comisión confirmada por Pablo el 2026-12-23 (2 % del monto de cada mutuo, pagada por PISÁO); si vuelve a `null` el contrato no se genera. Detalle, mapa de condiciones y dependencias de terceros: `docs/compliance/PISAO_FASE03_CONCEPTO_JURIDICO.md`.

## Tasa según el plazo (decisión de Pablo, 2026-12-31; migración 0219, contrato v1.3)

La tasa de interés es mensual vencida sobre el saldo de capital pendiente y depende del plazo:

| Plazo | Mensual | Puntos básicos | Efectivo anual (redondeado hacia arriba a pb) |
|---|---|---|---|
| 12 meses | 3 % | 300 | 42,58 % (4258) |
| 24 meses | 2,6 % | 260 | 36,08 % (3608) |
| 36 meses | 2,3 % | 230 | 31,38 % (3138) |

- Fuentes únicas: `src/lib/investment/private-financing.ts` (cálculo y pantallas), `pisao-compliance.ts` (tope de usura por plazo y contrato) y, en la base de datos, `public._pisao_rate_bp_for_term`, `_pisao_effective_annual_bp_for_term` y `_pisao_monthly_interest(saldo, tasa_pb)` (0219). Un test de invariantes verifica que coinciden.
- La tasa se guarda en `pisao_loans.monthly_rate_bp` al firmar; el calendario de cuotas y la aceleración de Accelerate la leen de allí. Los mutuos firmados antes de 0219 conservan 3 % (300 pb) y sus cuotas no se recalculan.
- Tope de usura: al crear la solicitud, el tope certificado de la banda debe cubrir el efectivo anual del plazo elegido (24 y 36 meses tienen más holgura que 12). El estado general de la certificación (`BELOW_AGREED_RATE`) sigue midiéndose contra la tasa mayor (12 meses).
- El texto del contrato cambió (cláusulas 4 y 5), por lo que la versión pasó a `v1.3`: el abogado debe aprobarla y Pablo habilitarla en /admin/inversion/mutuos antes de aceptar solicitudes nuevas.
