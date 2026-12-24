# Compra de acciones (Fase B)

Estado: **construida y apagada.** Migración 0195 pendiente de aplicar con aprobación de Pablo; no se enciende sin el concepto de su abogado. Este documento no es fuente de estado en runtime.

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

## Fase C (no construida)
Contrato de compraventa con aceptación y registro en el libro de accionistas; el pago confirmado hoy no formaliza por sí solo la titularidad.
