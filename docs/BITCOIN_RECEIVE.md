# Recepción de BTC nativo

La ruta `GET /api/wallet/receive/bitcoin` entrega exclusivamente una dirección Bitcoin mainnet de custodia asignada al usuario autenticado. Requiere KYC verificado, una fila activa y la habilitación explícita del servidor. Se admiten direcciones SegWit v0 y Taproot v1 con checksum válido. Las direcciones Polygon, WBTC y de recarga compartida quedan excluidas.

## Preparación operativa

1. Seleccionar y contratar o desplegar un sistema de custodia Bitcoin con recuperación y control de claves auditados. La dirección debe pertenecer a esa infraestructura y estar asociada inequívocamente al usuario.
2. Aplicar la migración 0180. El operador autorizado provisiona la dirección pública y su referencia de custodia en `wallet_bitcoin_receive_accounts` mediante un proceso de servidor privilegiado. Inicialmente la fila queda en cuarentena. Tras verificar la asociación y la capacidad de recuperar los fondos, registrar `custody_verified_at` y activar la fila. No guardar semillas ni claves privadas en la base de datos.
3. Implementar y validar el seguimiento de depósitos, confirmaciones, reorganizaciones, conciliación y recuperación operativa con el proveedor elegido antes de habilitar recepción comercial. Esta ruta publica direcciones y no acredita depósitos ni ejecuta retiros.
4. Solo después de esa revisión, configurar `WALLET_BITCOIN_RECEIVE_ENABLED=true` en CTG One. Si se revoca una dirección o se desactiva el interruptor, la API deja de publicarla. Conservar la capacidad de vigilar direcciones previamente entregadas.

La interfaz de CTG Wallet ofrece Bitcoin y Polygon por separado. La disponibilidad depende del servidor y de la cuenta. La recepción BTC no convierte WBTC ni utiliza la dirección EVM.
