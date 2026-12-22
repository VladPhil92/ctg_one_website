# Términos del wallet y de la tarjeta CTG One — BORRADOR para revisión legal

> **Estado: borrador sin valor jurídico.** No está publicado, no está enlazado desde la aplicación y no se puede presentar a usuarios hasta que el abogado de CTG One lo revise, lo ajuste y lo apruebe por escrito. Las normas aplicables, la estructura (aliado regulado, emisor, custodio) y la sociedad contratante están **pendientes de definición**. Los corchetes `[...]` son datos que no se deben inventar.

Relación con el sistema: ver `docs/architecture/CTG_FINANCIAL_INTEGRATION_MASTER_PLAN.md`. La capacidad pública sigue gobernada por `src/data/technology-proof.ts`.

## 1. Partes y alcance
1.1 Proveedor de la interfaz: [razón social y NIT de CTG One Technology S.A.S. — en registro].
1.2 Entidad regulada que mantiene los fondos y/o emite la tarjeta: [por definir con el emisor o socio financiero].
1.3 Qué cubren estos términos: consulta de saldo COP, recargas y, cuando existan y estén autorizados, gasto con tarjeta y retiros. Hoy solo están activas consulta y recargas conciliadas.

## 2. Identidad y cuenta
2.1 Se requiere identidad verificada (KYC). Una persona, una cuenta verificada.
2.2 El usuario es responsable de su segundo factor y de no compartir credenciales.
2.3 CTG One puede suspender operaciones por riesgo, orden de autoridad o inconsistencia de datos. [Plazos y notificación: por definir.]

## 3. Saldo y recargas
3.1 El saldo se expresa en pesos colombianos (COP).
3.2 Una recarga se acredita solo tras verificar el comprobante y la conciliación. Los comprobantes o pantallazos no son saldo.
3.3 El saldo no es una inversión ni genera intereses. Las inversiones y mutuos son contratos separados y no se pagan con el saldo salvo que se habilite y se informe expresamente.
3.4 Los saldos de criptoactivos son distintos del saldo COP.

## 4. Tarjetas (cuando existan)
4.1 Hoy solo existe una lista de espera; inscribirse no es una solicitud de tarjeta ni garantiza emisión.
4.2 Condiciones de emisión, comisiones, límites, congelamiento, reposición y entrega: [según contrato del emisor].
4.3 Autorizaciones y reservas: una compra puede reservar fondos antes de liquidarse; el saldo disponible descuenta las reservas.
4.4 Disputas y contracargos: [procedimiento y plazos del emisor y de la red].

## 5. Retiros y transferencias (cuando existan)
[Límites, plazos, verificaciones, costos y GMF: por definir con el socio financiero y el contador.]

## 6. Riesgos y responsabilidad
6.1 Avisos de riesgo sobre fraude, suplantación y errores del usuario. [Texto por definir.]
6.2 Limitación de responsabilidad: [solo dentro de lo permitido por la ley; revisar frente al estatuto del consumidor].

## 7. Quejas, peticiones y reclamos
[Canal, tiempos de respuesta, defensor del consumidor financiero si aplica.]

## 8. Datos personales
Se trata según la política de privacidad vigente y la autorización del titular. [Encargados: emisor, custodio, proveedores de correo y de infraestructura; transferencias internacionales.]

## 9. Prevención de lavado y financiación del terrorismo
El usuario acepta la verificación, el monitoreo y los reportes que la ley exija. Ver `docs/compliance/AML_PROGRAM_DRAFT.md`.

## 10. Ley aplicable, cambios y vigencia
[Ley colombiana; mecanismo de cambios con aviso previo; jurisdicción — por definir.]

## Pendientes antes de publicar
- [ ] Estructura legal definida y aprobada por escrito por el abogado.
- [ ] Sociedad con NIT definitivo.
- [ ] Contrato del emisor o socio financiero firmado.
- [ ] Texto de riesgos y quejas aprobado.
- [ ] Capacidad en `technology-proof.ts` actualizada solo con evidencia de producción.
