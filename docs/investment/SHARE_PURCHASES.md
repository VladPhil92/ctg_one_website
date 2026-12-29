# Participación en utilidades (antes «compra de acciones»)

> **Actualización 2026-12-29.** Ninguna unidad de negocio vende acciones: el participante adquiere el derecho económico a un porcentaje de las utilidades de la unidad, sin calidad de socio ni derechos políticos. Cambió el lenguaje de sitio, dashboard, admin, correos y contrato (`participacion-v1.0`, riesgos `participacion-riesgo-v1`). Los identificadores técnicos (tablas `share_*`, ruta `/dashboard/invertir/acciones`, referencia `ACC-`) se conservan para no romper datos ni enlaces; no hubo migración. Los datos por unidad (razón social, NIT, base de cálculo del porcentaje, periodicidad de pago y plazo) están en `null` en `src/lib/investment/share-purchase-contract.ts` hasta que la administración los cargue; mientras falten, el contrato no se genera. La aprobación de la versión del contrato la da el SUPER_ADMIN en `/admin/acciones`. El texto de abajo describe la infraestructura original; donde diga «acciones», «compraventa» o «libro de accionistas», léase participación en utilidades.

# Compra de acciones (Fase B)

Estado: **construida y apagada.** Migración 0195 aplicada; 0197 (Fase C) pendiente de aplicar con aprobación de Pablo. Decisión de Pablo (2026-12-29): ningún concepto de abogado es requisito para avanzar ni para encender; los controles técnicos de la plataforma siguen vigentes. Este documento no es fuente de estado en runtime.

## Qué es
Reserva del porcentaje (48 h), pago externo a la sociedad receptora, comprobante y confirmación del SUPER_ADMIN, con reverso. Independiente de Saldo CTG: no escribe en el libro mayor ni en wallets.

## Contrato
- Tablas `share_offering_inventory` (máximo en décimas, precio por 1 % y sociedad receptora; **la base de datos es la fuente del precio y del máximo**, nunca el navegador), `share_payment_destinations`, `share_purchases`, `share_purchase_events` (append-only). RLS activo, sin acceso de `anon`/`authenticated`; `service_role` solo lee tablas y escribe por RPC.
- Disponible = máximo − (reservado vigente + pendiente de validación + confirmado). La reserva bloquea la fila de la oferta, así que dos compradores no pueden pasar del tope.
- Estados: `AWAITING_PAYMENT → PAYMENT_SUBMITTED → CONFIRMED`; salidas `REJECTED`, `EXPIRED`, y `REVERSED` solo desde `CONFIRMED`. Rechazar, vencer o revertir libera el porcentaje.
- Confirmar exige que el monto declarado por el superadmin sea **exactamente** el de la compra; el desajuste queda en auditoría.
- Sociedad receptora (regla del propietario): PISÁO y CTG Craft Beer → PISÁO; hoteles → CTG Suites S.A.S.; World Makers → CTG One Technology S.A.S.
- Apagado por defecto: cada oferta arranca `enabled = false` y los destinos de pago no traen datos. Habilitar una oferta exige un destino habilitado de su sociedad y un motivo de al menos 10 caracteres (auditado).
- El comprador reconoce un texto de riesgos versionado (`SHARE_RISK_ACK_VERSION`) con fecha e IP.

## Superficies
- Usuario: panel "Comprar acciones" dentro de cada oferta en `/dashboard/invertir/acciones` (solo aparece si la oferta está abierta). Rutas `/api/dashboard/share-purchases` y `.../[id]/proof`.
- Superadmin: `/admin/acciones` (destinos de pago, habilitar ofertas, confirmar, rechazar, revertir, ver comprobante con URL firmada de 2 minutos auditada). Ruta `/api/admin/share-purchases`.
- Invariantes: `scripts/test-share-purchases-invariants.mjs`.

## Para encender
1. Concepto legal sobre la oferta de acciones y el límite de inversionistas.
2. Cargar el destino de pago de cada sociedad en `/admin/acciones` (el QR de PISÁO ya existe; CTG Suites y CTG One Technology faltan).
3. Habilitar cada oferta con su motivo.

## Fase C: contrato y constancia (migración 0197, apagada)
- `share_contract_settings`: versión de contrato aprobada por un SUPER_ADMIN (motivo ≥ 10 caracteres, auditado). **Sin versión aprobada no se puede reservar nada.** Cambiar el texto exige cambiar `SHARE_CONTRACT_VERSION` y volver a aprobar.
- El contrato (`src/lib/investment/share-purchase-contract.ts`) es un **borrador a completar por Pablo**: quién vende y en qué calidad, NIT, clase de acciones, procedimiento de formalización, restricciones de transferencia, compensación de la plataforma y foro están en `null`. Mientras alguno falte, el contrato no se genera y la oferta se cierra sola (fail closed). Pablo los completa en ese archivo y se sube la versión.
- Aceptación: el comprador ve el texto exacto (vista previa sin guardar), lo firma electrónicamente, y la base guarda versión, hash, texto completo e instante (que debe ser reciente). El precio, el porcentaje y la referencia los fija el servidor.
- `share_register_entries` (append-only): al confirmar el pago se escribe una entrada `ISSUE` y, si se revierte, una `REVERSAL`; con hash del contrato. Es una **constancia operativa** de la plataforma, no el libro oficial de accionistas.
- Superadmin: sección "Contrato de compraventa" y "Constancia de participación" en `/admin/acciones`.

## Pendiente fuera del código
Que Pablo defina vendedor y modalidad (emisión nueva o cesión) y complete el texto; y que la sociedad lleve su libro oficial de accionistas.

## Fase D1: "Mis acciones" en el portafolio (sin migración)
`SharePortfolioPanel` (en `/dashboard/portafolio`) lee `/api/dashboard/share-purchases` y suma **solo compras CONFIRMADAS** por oferta (décimas de porcentaje y pesos enteros). Las reservas abiertas se listan aparte como "aún no son participación"; rechazadas, vencidas y revertidas no cuentan. La respuesta trae `ownerId` y el cliente descarta datos de otro usuario. Si no hay compras ni reservas, el panel no se muestra.

## Fase D2: fichas informativas administrables (migración 0198, sin dinero)
- `/admin/acciones` → "Fichas informativas por empresa": razón social, estado (en operación / en desarrollo), documentos (solo enlaces `https://`), valoración (pesos enteros, base y fecha), ventas (solo en operación) y proyecciones (solo en desarrollo). Primero se guarda un **borrador**; solo "Guardar y publicar" lo muestra a los inversores.
- Tablas `share_offering_profiles` (borrador, publicado, versión) y `share_offering_profile_versions` (historial append-only de lo publicado). RLS sin acceso desde navegadores; escritura solo por RPC de superadmin con auditoría.
- La validación se hace tres veces: formulario, servidor (`parseOfferingProfile`) y base (`_share_profile_is_valid`). Una ficha publicada inválida se ignora y la página vuelve a "Pendiente de publicar".
- La página del inversor nunca lee el borrador. Retirar la publicación exige motivo.
- No toca inventario, compras, constancia ni wallet.

## Fase E: avisos y barrido de reservas (migración 0199, sin dinero)
- **Correo** (`share_purchase_email_outbox`, mismo patrón que mutuos): comprobante recibido → a cada SUPER_ADMIN con perfil admin; pago confirmado, rechazo, reverso y reserva vencida → al comprador. Los correos son genéricos (sin montos, porcentajes ni notas). Un trigger sobre `share_purchase_events` encola; el worker `scripts/send-interest-emails.mjs` envía (mismo flujo y variables que los demás avisos; hasta aplicar 0199 esa cola se omite sin romper las otras).
- **Barrido:** al inicio de cada corrida el worker llama `expire_stale_share_purchases_server`, así la reserva vencida se libera y se avisa aunque nadie entre a la plataforma. La liberación al consultar o reservar sigue existiendo: la disponibilidad nunca depende del worker.
- **En la plataforma:** el centro de actividad (`/dashboard/actividad`) muestra el estado de cada compra (sin montos ni porcentajes). Una reserva sin comprobante cuenta como pendiente en la campana hasta que se pague, se rechace o venza.
- El worker solo corre si está activa la variable `INTEREST_EMAIL_WORKER_ENABLED` y los secretos del proveedor de correo.

## Contrato v1.0 y concepto jurídico del 25-dic-2026

El abogado Andrés Valderrama Cogollo emitió concepto **aprobado con condiciones** (recibido como archivo; antecedente histórico, ya no es requisito para abrir ofertas por decisión de Pablo del 2026-12-29). Qué quedó en el código (`share-purchase-contract.ts`, versión `acciones-v1.0`, riesgos `acciones-riesgo-v2`):

- clase de acciones, formalización en 10 días hábiles, restricciones de transferencia y foro, tal como los fijó el abogado;
- cláusulas nuevas: pago desde cuenta propia, condición suspensiva de la inscripción, garantías y saneamiento del vendedor, origen lícito de fondos y listas restrictivas, vinculación societaria, reintegro en 10 días hábiles con comprobante;
- texto de riesgos con dilución, ausencia de mercado secundario, ausencia de garantía estatal o de FOGAFÍN y vínculo de CTG One con las emisoras.

Sigue en `null` a propósito (el contrato no se genera y la oferta no abre): calidad en que vende cada sociedad (emisora o cedente, según acta), NIT de las sociedades distintas de Grupo PISÁO y la compensación de la plataforma. CTG Craft Beer PUB Sincelejo no tiene vendedor definido.

Condiciones técnicas del concepto (migración 0201, apagadas por defecto):

- **Invitación cerrada.** Solo reserva quien fue invitado a esa oferta desde `/admin/acciones`. Tope de 99 destinatarios distintos por sociedad receptora del pago (el abogado fija "menos de 100"); quien fue invitado cuenta aunque se le retire la invitación. Se agrupa por sociedad receptora (más estricto que por emisora, porque CTG Craft Beer paga a PISÁO). La ficha informativa sigue visible para cualquier usuario con sesión: decidir con el abogado si también debe restringirse (promoción abierta).
- **Doble aprobación.** Pagos de 10 % o más del capital, o de 10 o más SMMLV, necesitan dos superadmins distintos. El SMMLV lo carga la administración (nunca se asume); sin SMMLV se exige a todo pago. Se puede desactivar con motivo (auditado) porque el concepto la "recomienda". Mientras haya un solo superadmin, un pago que la exija no puede confirmarse.
- **Devolución.** Revertir una compra confirmada exige referencia del reintegro bancario, monto igual al pago y fecha; quedan guardados y no se editan. No se calcula el plazo de 10 días hábiles ni se sube archivo del comprobante.

