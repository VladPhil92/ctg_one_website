# Política de retiros (borrador técnico)

Estado: borrador. Migración 0202 construida, apagada y pendiente de aprobación de Pablo antes de aplicarla. Los límites y plazos son decisiones de negocio de Pablo y no están definidos; Pablo confirmó el 29-dic-2026 que el marco legal está aprobado, por lo que esta política no depende de revisión del abogado. La propuesta completa (flujo, brechas, canales, decisiones) vive en el documento de política compartido con Pablo.

## Qué agrega la migración 0202 (retiro de inversión)

- `investment_withdrawal_policy` (singleton, solo servidor). `enforced=false` por defecto: con la política apagada, `request_withdrawal()` se comporta como antes.
- La política no puede encenderse mientras falte cualquier cifra (restricción CHECK): monto mínimo, máximo por solicitud, por 24 horas y por 30 días, espera tras cambiar el destino y caducidad de solicitudes. No se sembró ninguna cifra.
- Con la política encendida, `request_withdrawal()` exige KYC verificado, destino verificado por un administrador (atado a la huella exacta), espera tras cambio de destino y los límites, todo bajo el bloqueo por usuario.
- `cancel_withdrawal()`: el participante cancela su solicitud mientras esté en REQUESTED.
- `expire_stale_withdrawals_server()` (service_role): cancela solicitudes REQUESTED vencidas y libera la reserva. Falta programarla.
- `set_withdrawal_policy_server()` y `verify_payout_destination_server()` (service_role): solo SUPER_ADMIN, o SUPER_ADMIN/FINANCE_ADMIN para verificar; motivo obligatorio; auditoría; nadie verifica su propio destino.

## Fase 2B (sin migración)

- `/admin/finance/withdrawal-policy` (solo SUPER_ADMIN con MFA): fijar cifras, encender o apagar la política y verificar destinos, con motivo obligatorio y auditoría. Botón «Cargar valores propuestos» con las cifras confirmadas por Pablo el 29-dic-2026 (mínimo $50.000, $5.000.000 por solicitud, $10.000.000 por 24 horas, $30.000.000 por 30 días, 48 h de espera, 7 días de caducidad). Nada se enciende solo.
- Inversor: botón «Cancelar solicitud» mientras esté en REQUESTED y mensajes claros cuando una regla bloquea el retiro.

## Retiro del Saldo CTG (migración 0207, apagada)

- Flujo: solicitud → reserva en el registro de reservas (0188, rail `cop_transfer`) → aprobación → pago confirmado con referencia bancaria → captura (el único débito). Rechazo, cancelación, pago fallido y caducidad liberan los fondos. Nada se borra; cada paso deja un evento.
- Requiere tres interruptores: `wallet_withdrawal_gate.enabled` (propio, apagado), `investment_withdrawal_policy.enforced` (la misma política y los mismos límites del retiro de inversión, contados en conjunto) y `wallet_fund_hold_gate_v2.enabled` (0188, afecta todos los rieles de reservas).
- KYC verificado (`profiles.kyc_status`), destino del titular verificado por un operador, espera tras cambio de destino. Opción `require_separate_payer`: quien aprueba no puede confirmar el pago.
- Todo es solo servidor (service_role). Capa de aplicación (fase 2D):
  - Usuario: `/api/wallet/withdrawals` (GET estado; POST registrar destino, solicitar con clave de idempotencia, cancelar) y panel «Retirar saldo disponible» en `/dashboard/wallet`. El titular sale de la sesión, nunca del cuerpo; los errores de base de datos se traducen a códigos estables.
  - Operador (SUPER_ADMIN o FINANCE_ADMIN con MFA): `/api/admin/wallet/withdrawals` y `/admin/finance/wallet-withdrawals` (cola, verificar destino, aprobar, rechazar, confirmar pago con referencia y fecha, pago fallido, conciliación). Solo SUPER_ADMIN cambia el interruptor y la regla de pagador distinto.
  - Caducidad: `sweepExpiredWithdrawals` en el worker programado (`scripts/send-interest-emails.mjs`) llama `expire_stale_withdrawals_server` (inversión) y `expire_wallet_withdrawals_server` (wallet); no depende de que alguien abra un panel.
  - Endurecimiento (migración 0208, tras la revisión del PR 799): la verificación de un destino queda atada a la huella que el operador revisó (si el titular lo cambió, se rechaza y hay que revisar de nuevo; vale para wallet e inversión, y las funciones de verificación sin huella dejan de ser ejecutables); el estado de los interruptores se lee con una función de servidor (la tabla de reservas no es legible para el rol de servicio); y las colas de destinos pendientes se filtran en SQL antes del límite.
  - Orden para abrir: 1) política encendida, 2) interruptor del wallet, 3) reservas de fondos (0188; afecta a todos sus usos). Con cualquiera apagado el panel del usuario muestra que los retiros aún no están habilitados y solo permite registrar el destino.
- Prueba en base de datos real: `scripts/wallet-withdrawals-db-test.sql` (corre en CI).

## Pendiente (fases siguientes)

- Comprobante y avisos por correo (requieren una migración de cola de correos).
- Doble aprobación y modo operador único para retiros.
- Función de saldo retirable (ganancias y depósitos menos bloqueos) y reverso de pagos devueltos por el banco.
- Canales Bre-B, Polygon, Bitcoin: dependen de socio financiero y custodio.
- Staking: solo cuando exista la tecnología e infraestructura para operarlo.
