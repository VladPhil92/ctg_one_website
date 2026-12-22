# Participación del inversor — plan por fases

Estado: fases 1 a 4 y 3b construidas y apagadas donde implican recompensas. Ninguna fase de recompensas está aprobada comercial ni legalmente.

## Ya existe (se reutiliza)
- Códigos y atribuciones de referidos: migración 0160 (`ctg_accelerate_*`), `/api/accelerate/summary`, `/dashboard/accelerate`. Spec: `CTG_ACCELERATE_REFERRALS_SPEC.md`.
- Rewards Foundation (0133–0139): cuenta de puntos y libro append-only, sin reglas de ganancia activas.
- Fases 1 a 4 y 3b ya construidas (ver abajo). La sección "No existe" de la versión inicial quedó obsoleta.
- Notificaciones, avisos de estado e historial del dashboard.

## Fases (un PR cada una)
1. **Mi participación (sin migración, fusionada en #664).** Rango derivado de antigüedad, aportes y referidos verificados; diseño dorado. Beneficios por rango solo descritos como pendientes.
2. **Misiones con CTGO (migración 0186, aplicada; apagada por defecto).** CTGO ya circula en mainnet con valoración real, por lo que esta fase **solo registra** (sombra) cuántos CTGO enteros debería el programa a quien completa una misión; NO transfiere tokens, no acredita billetera ni libro de Rewards. Misiones = acciones no financieras verificables en servidor (hoy: identidad verificada; un comentario de transparencia aprobado). Nunca dependen del monto invertido, de comprar/mantener CTGO ni de referidos (eso es CTG Accelerate). Una compleción por persona y misión (idempotente), presupuesto total con tope serializado, reverso auditado, cuenta cerrada anonimiza. Superadmin configura en `/admin/misiones`; el inversor ve `/dashboard/participacion`. **Fase 2b (pendiente, migración nueva):** entrega on-chain (custodia, KYC/sanciones, impuestos, límites) tras revisión legal. Riesgos a consultar con el abogado: ver PR.
3. **Referidos = CTG Accelerate (migración 0183, aplicada; apagada por defecto).** Accelerate es el sistema oficial de referidos y su recompensa sirve para acelerar contratos abiertos; CTG Rewards (CTGO) queda solo para compras y uso del ecosistema. Esta fase registra, en centavos de COP, el *crédito de aceleración* que el referidor tendría (evento único por invitado, tope, reversos) y NO lo aplica a ningún contrato. **Fase 3b (migración 0185, aplicada; apagada):** aplicar el crédito a un contrato abierto con consentimiento del usuario, solo donde el contrato lo permita, con presupuesto financiado, idempotencia y asiento en el libro canónico; exige revisión legal del abogado de Pablo.
4. **Transparencia por proyecto (migración 0181, aplicada).** Tablas `project_updates`, `project_update_comments` (siempre PENDING hasta moderación) y `project_impact_metrics` (cifras cargadas a mano con fecha de corte). Escritura solo por rutas de servidor; superadmin publica y modera en `/admin/transparencia`; inversores leen en `/dashboard/transparencia`. Sin dinero ni saldos. Antes:  Actualizaciones publicadas por superadmin, validación/comentarios de inversores moderados y tablero de impacto agregado.
5. **Beneficios por rango (migración nueva).** Catálogo de beneficios y canje (PISÁO, Nvet), tras acuerdos comerciales.

Ninguna migración se aplica sin aprobación explícita de Pablo.

## Lista de encendido (todo está apagado por defecto)
Antes de encender cada interruptor, Pablo debe cerrar lo que le corresponde:
1. **Referidos** (`/admin/referidos`): consulta con su abogado sobre recompensas ligadas a traer inversores; decidir crédito por referido y tope.
2. **Aplicar crédito a mutuos** (0185): consentimiento del usuario, contrato que lo permita, presupuesto financiado y visto bueno legal.
3. **Misiones** (`/admin/misiones`): dirección real del contrato CTGO, montos por misión y tope de presupuesto; la entrega on-chain (fase 2b) sigue pendiente de revisión legal.
4. **Transparencia** (`/admin/transparencia`): cargar la primera novedad y cifras de impacto verificadas; moderar los comentarios.
5. **Beneficios por rango** (fase 5): no construida; necesita acuerdos comerciales (PISÁO, Nvet).

