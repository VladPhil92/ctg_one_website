# Política de retiros (borrador técnico)

Estado: borrador. Migración 0202 construida, apagada y pendiente de aprobación de Pablo antes de aplicarla. Los límites y plazos son decisiones de negocio de Pablo y no están definidos; los puntos jurídicos requieren validación del abogado. La propuesta completa (flujo, brechas, canales, decisiones) vive en el documento de política compartido con Pablo.

## Qué agrega la migración 0202 (retiro de inversión)

- `investment_withdrawal_policy` (singleton, solo servidor). `enforced=false` por defecto: con la política apagada, `request_withdrawal()` se comporta como antes.
- La política no puede encenderse mientras falte cualquier cifra (restricción CHECK): monto mínimo, máximo por solicitud, por 24 horas y por 30 días, espera tras cambiar el destino y caducidad de solicitudes. No se sembró ninguna cifra.
- Con la política encendida, `request_withdrawal()` exige KYC verificado, destino verificado por un administrador (atado a la huella exacta), espera tras cambio de destino y los límites, todo bajo el bloqueo por usuario.
- `cancel_withdrawal()`: el participante cancela su solicitud mientras esté en REQUESTED.
- `expire_stale_withdrawals_server()` (service_role): cancela solicitudes REQUESTED vencidas y libera la reserva. Falta programarla.
- `set_withdrawal_policy_server()` y `verify_payout_destination_server()` (service_role): solo SUPER_ADMIN, o SUPER_ADMIN/FINANCE_ADMIN para verificar; motivo obligatorio; auditoría; nadie verifica su propio destino.

## Pendiente (fases siguientes)

- Rutas y pantallas: política en /admin, verificación de destino, botón cancelar, comprobante y avisos.
- Doble aprobación y modo operador único para retiros.
- Función de saldo retirable (ganancias y depósitos menos bloqueos) y reverso de pagos devueltos por el banco.
- Retiros del Saldo CTG y canales Bre-B, Polygon, Bitcoin: dependen de socio financiero, custodio y abogado.
- Staking: solo cuando exista la tecnología e infraestructura para operarlo.
