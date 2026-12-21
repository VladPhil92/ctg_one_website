# Participación del inversor — plan por fases

Estado: **plan + fase 1 (solo lectura)**. Ninguna fase de recompensas está aprobada comercial ni legalmente.

## Ya existe (se reutiliza)
- Códigos y atribuciones de referidos: migración 0160 (`ctg_accelerate_*`), `/api/accelerate/summary`, `/dashboard/accelerate`. Spec: `CTG_ACCELERATE_REFERRALS_SPEC.md`.
- Rewards Foundation (0133–0139): cuenta de puntos y libro append-only, sin reglas de ganancia activas.
- Notificaciones, avisos de estado e historial del dashboard.
- No existe: CTGO usable en el ecosistema, rangos, misiones, actualizaciones por proyecto ni comentarios.

## Fases (un PR cada una)
1. **Mi participación (sin migración, fusionada en #664).** Rango derivado de antigüedad, aportes y referidos verificados; diseño dorado. Beneficios por rango solo descritos como pendientes.
2. **Misiones (migración nueva).** Catálogo de misiones y completados idempotentes; recompensa registrada en el libro de Rewards. Requiere activar una regla de ganancia aprobada y decidir si CTGO es interno o on-chain.
3. **Recompensa de referidos (migración 0182, en PR; apagada por defecto).** Reutiliza 0160. Registra puntos que el referidor *ganaría* (evento único por invitado, tope por persona, reversos) sin acreditar el libro de Rewards: acreditar exige activar Rewards (promotion gate de `CTG_REWARDS_FOUNDATION_V1.md`). Detalle original:  Política versionada, eventos de recompensa y reversos sobre 0160. Paga en CTGO/beneficios, nunca dinero por reclutar. **Consulta con el abogado de Pablo antes de activar** (compensación por referidos de inversores).
4. **Transparencia por proyecto (migración 0181, en PR).** Tablas `project_updates`, `project_update_comments` (siempre PENDING hasta moderación) y `project_impact_metrics` (cifras cargadas a mano con fecha de corte). Escritura solo por rutas de servidor; superadmin publica y modera en `/admin/transparencia`; inversores leen en `/dashboard/transparencia`. Sin dinero ni saldos. Antes:  Actualizaciones publicadas por superadmin, validación/comentarios de inversores moderados y tablero de impacto agregado.
5. **Beneficios por rango (migración nueva).** Catálogo de beneficios y canje (PISÁO, Nvet), tras acuerdos comerciales.

Ninguna migración se aplica sin aprobación explícita de Pablo.
