# Mutuo con interés PISÁO (contrato, comprobante, validación e intereses)

Estado: **implementado en la rama; migración 0176 pendiente de aplicar tras fusión. El cobro está APAGADO por defecto.** Este documento no es fuente de estado en runtime; ver `docs/architecture/SYSTEM_STATE.md`.

## Qué es

Flujo para que un usuario con identidad verificada preste capital a Grupo PISÁO Food & Drinks S.A.S. (NIT 902.061.027) mediante un contrato de mutuo con interés a 12, 24 o 36 meses: solo intereses hasta los últimos tres meses y capital en tres cuotas iguales al final. Reutiliza la mecánica del simulador (`private-financing.ts`, 3 % mensual sobre saldo pendiente, enteros).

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

El contrato v1.0 (`pisao-mutuo-contract.ts`) está redactado completo (naturaleza de mutuo mercantil, destino de fondos, tasa/plazo/monto fijados por la plataforma, límite de usura con reducción de pleno derecho, desembolso, mora, riesgos, firma electrónica Ley 527 de 1999 y Decreto 2364 de 2012, mérito ejecutivo, datos personales, controversias). Solo faltan **datos de hecho** en `PISAO_MUTUO_TERMS`: representante legal (nombre y documento), domicilio de PISÁO, correo de notificaciones de PISÁO y razón social/NIT del operador de la plataforma. Mientras alguno sea `null` el contrato no se genera y el interruptor no puede encenderse.

El texto es un borrador jurídico y debe revisarlo un abogado colombiano antes de habilitar (incluye tope de usura vigente para la clasificación de la operación, captación masiva y marco de la plataforma). Después se enciende desde `/admin/inversion/mutuos` con motivo auditado. Marcar la casilla de aceptación firma y pasa al pago.
