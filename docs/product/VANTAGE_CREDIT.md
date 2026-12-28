# Crédito Vantage (libranza)

Estado: **Fase 1** informativa y verificador preliminar (fusionada). **Fase 2** solicitud persistida y panel admin, migración 0204, apagada por defecto.

## Modelo de negocio
CTG One Technology promueve el crédito en convenio con Vantage Libranza Plus. Vantage aporta el capital y cobra por libranza; CTG One procesa el estudio con código autorizado por Vantage. El desembolso **no** pasa por Saldo CTG / Wallet ni por el ledger canónico.

## Alcance de la fase 1
- Datos de dominio y elegibilidad preliminar: `src/lib/credit/vantage-credit.ts` (tope «hasta $150.000.000 según estudio»; no hay tasas, plazos ni cuotas).
- Página pública `/credito-vantage`, sección en la home, `/dashboard/creditos`, tarjeta en Wallet y servicio en el hub del dashboard (`DEVELOPMENT`).
- Verificador declarativo (nada se guarda): pensionado de pagaduría con convenio o docente público nombrado por concurso de secretaría con convenio; sin embargos; compra de cartera si declara otros créditos.
- Contacto: WhatsApp +57 318 642 8218.

## Fase 2: solicitud persistida (migración 0204, apagada)
- Tablas `vantage_credit_settings` (interruptor, apagado) y `vantage_credit_requests` (hechos inmutables, sin DELETE, una solicitud abierta por usuario, tope 1..150.000.000 COP). RLS sin grants directos; solo funciones `*_server` ejecutables por `service_role`.
- Reglas en SQL: KYC verificado, embargos declarados bloquean (no se guarda), docente exige nombramiento por concurso, compra de cartera = declara otros créditos, consentimiento versionado con hash y texto exacto (`VANTAGE-CONSENT-v1`), idempotencia.
- Estados: `REQUESTED`, `IN_STUDY`, `APPROVED` (aprobada en el estudio), `REJECTED`, `CANCELLED`. Solo SUPER_ADMIN decide, con nota y auditoría en `admin_audit_log`. No se registra desembolso ni se toca Wallet/ledger/CTGO; no se modelan tasas, plazos ni cuotas.
- Superficies: `POST/GET /api/credit/vantage`, `/api/admin/vantage-credit`, panel en `/dashboard/creditos` (oculto hasta encender), `/admin/creditos`.
- Probada en Postgres 16 local con stubs (idempotencia, bloqueos, estados terminales, inmutabilidad, auditoría).

## Pendiente
Documentos (fase 3: bucket privado, tipos y tamaño), avisos por correo de estado, y antes de encender: concepto del abogado (habeas data, centrales de riesgo, publicidad de crédito, texto del consentimiento v1 es borrador) y confirmación de Vantage (marca y listas).
