# Crédito Vantage (libranza)

Estado: **Fase 1 — informativa y verificador preliminar, sin persistencia** (sin migración).

## Modelo de negocio
CTG One Technology promueve el crédito en convenio con Vantage Libranza Plus. Vantage aporta el capital y cobra por libranza; CTG One procesa el estudio con código autorizado por Vantage. El desembolso **no** pasa por Saldo CTG / Wallet ni por el ledger canónico.

## Alcance de la fase 1
- Datos de dominio y elegibilidad preliminar: `src/lib/credit/vantage-credit.ts` (tope «hasta $150.000.000 según estudio»; no hay tasas, plazos ni cuotas).
- Página pública `/credito-vantage`, sección en la home, `/dashboard/creditos`, tarjeta en Wallet y servicio en el hub del dashboard (`DEVELOPMENT`).
- Verificador declarativo (nada se guarda): pensionado de pagaduría con convenio o docente público nombrado por concurso de secretaría con convenio; sin embargos; compra de cartera si declara otros créditos.
- Contacto: WhatsApp +57 318 642 8218.

## Pendiente (fase 2, requiere migración y OK de Pablo)
Solicitud persistida con estado, consentimiento de tratamiento de datos y consulta a centrales de riesgo, documentos privados, panel de administración y notificaciones.

## Pendiente de abogado
Aviso de riesgo y publicidad de crédito, habeas data/centrales de riesgo, consentimiento de libranza, y confirmar con Vantage el uso del nombre/marca y las listas de convenio vigentes. Los porcentajes de ampliación 2027 del material son proyección, no garantía.
