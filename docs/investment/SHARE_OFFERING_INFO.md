# Ficha informativa de acciones (Fase A)

Estado: **sin migración, sin dinero.** Este documento no es fuente de estado en runtime.

## Qué es
Página `/dashboard/invertir/acciones/[id]` (requiere sesión, `noindex`) enlazada desde cada oferta del catálogo. Muestra sociedad emisora, documentos legales, valoración, rendimiento de ventas (solo negocios en operación) y proyecciones (solo proyectos no desplegados), con el aviso de riesgos.

## Contenido
Vive en `src/lib/investment/share-offering-info.ts`. Todo arranca como "Pendiente de publicar"; nunca se infieren valoraciones, ventas ni proyecciones. Para publicar algo se edita ese archivo con su fecha de corte (`asOf`) y se revisa con el equipo legal. Los enlaces de documentos solo pueden ser HTTPS o rutas internas.

## Botón "Comprar acciones"
Lleva al simulador de la oferta, que calcula el importe y registra una solicitud de interés (`INTEREST_REQUESTS.md`). El pago en línea no existe todavía.

## Fase B (no construida)
Inventario vendido/reservado en el servidor, reserva con vencimiento, pago al QR de la sociedad receptora (`paymentEntity`: PISÁO y CTG Craft Beer → PISÁO; hoteles → CTG Suites S.A.S.; World Makers → CTG One Technology S.A.S.), comprobante y confirmación del superadmin. Requiere migración con aprobación de Pablo, concepto legal sobre la oferta de acciones y los datos de cuenta de cada sociedad.
