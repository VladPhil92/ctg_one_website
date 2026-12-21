# Seguimiento de cuentas sin documento de identidad

Estado: **implementado en la rama; migración 0175 pendiente de aplicar tras fusión.** No es fuente de estado en runtime; ver `docs/architecture/SYSTEM_STATE.md`.

## Qué resuelve

Las cuentas que se registran pero nunca envían documento de identidad no recibían recordatorio y el Superadmin no tenía cómo pedirles la validación ni darlas de baja.

## Superficies

- Superadmin: `/admin/usuarios/sin-documento` (enlace desde Usuarios y en el menú, "Sin documento"). Misma puerta que la cola KYC: rol autorizado más segundo factor activo (`identityRecoveryReviewer`). Lista cuentas `role=user`, sin KYC enviado, con antigüedad, recordatorios y bloqueos de baja.
- Usuario: banner en `/dashboard` mientras no exista KYC enviado. Aparece por recordatorio del administrador o automáticamente desde el día 3 de antigüedad. El usuario puede posponerlo; el aviso de baja programada no se puede ocultar.
- API: `/api/admin/account-followup` (GET lista, POST acciones) y `/api/dashboard/validation-reminder` (PATCH, posponer).

## Recordatorio

Un recordatorio in-app por usuario cada 7 días como máximo, con mensaje opcional (300 caracteres). Cada envío queda en `admin_audit_log`.

**Correo preparado, no activo.** Cada recordatorio crea una fila `HELD` en `account_validation_email_outbox`. No existe función de reclamo ni worker: activar correo exige una migración nueva con esas funciones y una decisión explícita del propietario (la cola de correos y Resend siguen en pausa).

## Baja segura

1. **Elegibilidad** (`private.account_closure_blockers`, fail closed): sin saldo, sin movimientos de wallet, sin actividad de inversión, sin solicitudes de interés, sin compras ni aportes, sin puntos, sin KYC iniciado y sin rol privilegiado. Se evalúa al listar, al programar y al finalizar.
2. **Programar**: motivo obligatorio (10 a 500 caracteres), periodo de gracia de 7 a 90 días (30 por defecto), nadie puede dar de baja su propia cuenta. Registra `email_masked`, nunca el correo completo.
3. **Gracia**: la baja se puede cancelar con motivo. Si el usuario sube documento, la elegibilidad falla y la baja ya no puede finalizarse.
4. **Finalizar**: solo tras la gracia, con confirmación escrita `ELIMINAR`. La base revalida y bloquea; el servidor elimina el usuario de Auth y solo entonces la base marca `COMPLETED` (y exige que el usuario ya no exista). Un reintento tras fallo parcial es seguro.
5. `account_closure_requests` no tiene clave foránea al usuario para sobrevivir a la eliminación; la evidencia permanente es ella más `admin_audit_log`.

Limitación conocida: el chequeo de saldo cubre `wallets` y los historiales listados; si se añaden nuevos dominios con datos por usuario, deben sumarse a `account_closure_blockers`.

## Aprobación

Un solo administrador: sin segundo aprobador. La protección es MFA, motivo, gracia y auditoría. La migración no borra datos; solo la acción manual de finalizar elimina una cuenta.
