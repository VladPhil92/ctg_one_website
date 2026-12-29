# Concepto jurídico Fase 03 (mutuo pagado desde la Wallet): condiciones y mapa de cumplimiento

Fuente: concepto del 22-dic-2026 firmado por el abogado Andrés Valderrama Cogollo, «Aprobado con condiciones» en los tres ejes. Este documento es una **lectura técnica para el equipo**, no es asesoría jurídica ni reemplaza el concepto. Estado en runtime: ver `docs/architecture/SYSTEM_STATE.md`; aquí no se copian estados mutables.

## Resumen ejecutivo

1. **La Fase 03 es viable solo con condiciones**: custodia y transferencia de fondos por una entidad vigilada (banco, SEDPE o fiducia), controles automáticos de cupo y tasa, KYC/AML reforzado y Contrato de Mutuo v2.0 aprobado. **Ninguna operación de Fase 03 con recursos reales** puede celebrarse antes de eso.
2. **El mutuo actual por transferencia también requiere ajustes**: acreditar destinación productiva urbana/mayor monto, control mensual de tasa techo y topes agregados (máx. 18 personas / 45 obligaciones, con margen frente a 20 / 50).
3. **Mientras la v1.1 no esté desplegada, debe mantenerse bloqueada la admisión de nuevas solicitudes.** Este paquete no toca el interruptor de producción.
4. Oferta **cerrada** (invitación a un círculo determinado), no abierta al público.
5. El 3 % mensual (42,58 % E.A.) solo cabe bajo los topes de crédito productivo; el tope cambia cada mes (ver «Hallazgo de tasas»).

## Mapa: condición → estado en el código

| # | Condición del concepto | Estado | Dónde |
|---|---|---|---|
| 1-3 | Cerrar la oferta; no oferta pública | **Cumple en código** (invitación por usuario, auditada) | migración 0191, `/admin/inversion/mutuos` |
| 2 | Bloqueo duro agregado: 18 acreedores / 45 obligaciones | **Cumple en código** (bloqueo en `create_pisao_loan_server`, con lock global) | 0191 |
| 7-8 | Tasa ≤ tope de usura certificado; control mensual; bloquear si el tope baja de 42,58 % | **Cumple para solicitudes nuevas** (certificación mensual append-only; sin certificación vigente no hay contrato). **Detección cuota a cuota construida (0196, sin aplicar hasta OK de Pablo)**; la reducción/devolución del exceso sigue siendo decisión humana | 0191, 0196, `pisao-compliance.ts` |
| 7 | Documentar en cada contrato destinación productiva, ubicación urbana y rango en SMMLV | **Nuevo en este paquete**: el contrato firmado (sellado con SHA-256) declara la clasificación, el SMMLV y el tope certificado aplicados | `pisao-mutuo-contract.ts` cláusulas 3 y 5 |
| 8 | Aviso al superadmin cuando la certificación falta, vence o queda bajo la tasa | **Nuevo en este paquete** | `PisaoOfferControls.tsx` |
| 14 | Revelar vínculo societario antes de aceptar y en el contrato; quitar redacción de independencia de la cláusula 1; revelar comisión de la plataforma | **Nuevo en este paquete** (aviso en pantalla, cláusula 1 reescrita). Comisión confirmada por Pablo (2026-12-23): 2 % del monto de cada mutuo, pagada por PISÁO (`platformCompensation`). La constancia de aprobación de v1.2 del 24-dic-2026 precisa que se calcula sobre el capital efectivamente desembolsado y se causa contra factura tras la Fecha de Desembolso | `pisao-compliance.ts`, `PisaoLoanFlow.tsx` |
| 11 | Advertencias de riesgo, ausencia de garantía estatal/FOGAFÍN, canal PQR | **Nuevo en este paquete** (advertencias antes de firmar). PQR ya existe (0190) | `PisaoLoanFlow.tsx`, `PQR_AND_DUAL_APPROVAL.md` |
| 6 | Matriz de responsabilidades y separación patrimonial | **Contrato**: cláusula 12 (g)(h) agrega el derecho de crédito quirografario; la matriz completa va en v2.0 (borrador) | `CONTRATO_MUTUO_V2_BORRADOR.md` |
| 9 | Contrato v2.0 (cláusulas 1, 4, 5, 6, 9) | **Borrador** para revisión del abogado; no está en código ni aprobado | `CONTRATO_MUTUO_V2_BORRADOR.md` |
| 13 | Retención (Pablo fijó 4 % el 29-dic-2026), certificados anuales, exógena, GMF | **Tarifa fijada; certificados por contador** (ver verificación de citas). El contrato menciona la retención sin fijar tarifa | borrador v2.0 |
| 4-5, 10, 12, 14 (registro) | Aliado vigilado, 2FA/OTP, pagaré DECEVAL, SARLAFT, grupo empresarial | **Dependen de terceros**; ver lista abajo. Nada de esto se simula en código |

## Qué depende de terceros o de decisiones de Pablo

| Dependencia | Responsable | Bloquea |
|---|---|---|
| Aliado financiero vigilado (banco, SEDPE o fiducia) que custodie y ejecute transferencias; contrato con CTG One | Pablo / aliado | Toda la Fase 03 |
| Auditoría del saldo ya registrado en la Wallet contra cuentas de entidad vigilada (punto 4) | Pablo / contabilidad / aliado | Fase 03 |
| Pagaré desmaterializado en DECEVAL o título ejecutivo electrónico con constancia de entrega de fondos | Abogado / DECEVAL / PISÁO | Mérito ejecutivo (punto 10) |
| Doble factor (OTP/2FA) para la autorización de débito, independiente del contrato | Desarrollo (tras elegir proveedor) | Fase 03 |
| Firma electrónica expresa del representante legal de PISÁO en cada contrato | PISÁO / abogado | Contrato v2.0 |
| SARLAFT del aliado; KYC/AML reforzado, listas, ROS ante la UIAF; revisión anual de umbrales SAGRILAFT / medidas mínimas | Aliado / oficial de cumplimiento | Desembolsos |
| Inscripción de la situación de control o grupo empresarial en Cámara de Comercio (Ley 222 de 1995) | Pablo / abogado | Revelación completa |
| Facturación de la comisión del 2 % (causada contra factura tras el desembolso, según la constancia v1.2) | Contador | Cobro de la comisión |
| Parametrización contable de retención en la fuente, certificados anuales, exógena y GMF | Contador | Pagos de intereses |
| Revisión del abogado de: borrador v2.0, textos de aviso y advertencias | Abogado | Aprobar v1.2 / v2.0 |
| Registro legal de CTG One Technology S.A.S. (razón social y NIT definitivos) | Pablo | Datos del contrato |

## Hallazgo de tasas (importante)

La búsqueda pública mostró que el tope de «crédito productivo de mayor monto» **cambia cada mes** y estuvo por debajo de 42,58 % E.A. hace poco: noviembre de 2026 (Resolución 1707 de 2026): 42,35 % E.A. El concepto cita 43,73 % para diciembre (Resolución 1908 de 2026), cifra que **no pude verificar** en fuentes públicas. Consecuencia: el control mensual no es un trámite, y en un mes como noviembre los montos de más de 25 SMMLV habrían quedado bloqueados. El código lo trata así (tope < 42,58 % → sin contrato nuevo para ese rango).

## Verificación de citas del concepto

Verificado (fuentes públicas): captación masiva y habitual en el art. 2.18.2.1 del Decreto 1068 de 2015 (umbral de más de 20 personas o más de 50 obligaciones) y art. 316 del Código Penal; Decreto 455 de 2023 como base de los segmentos de crédito productivo; la usura certificada se calcula como 1,5 veces el interés bancario corriente (art. 884 C.Co., art. 305 C.P.).

**A verificar** (no confirmado):
- Resolución 1908 de 2026 y sus topes de diciembre (91,91 / 64,67 / 43,73 % E.A.).
- Que el art. 2.18.2.1 exija además «50 % del patrimonio líquido»: una fuente secundaria lo afirma, el texto transcrito por la Superfinanciera no lo muestra.
- Retención en la fuente: el concepto indica 7 % con base en el art. 395 E.T. y el art. 1.2.4.2.5 del Decreto 1625 de 2016. Fuentes consultadas citan 7 % y también 4 % según el tipo de rendimiento, y asocian el art. 1.2.4.2.5 a otro supuesto. **No se codificó ninguna tarifa**; decide el contador con el abogado.
- Art. 6.1.1.1.1 Decreto 2555 de 2010 (oferta pública a 100 o más personas), Ley 964 de 2005 art. 2, Ley 1735 de 2014 (SEDPE), art. 72 Ley 45 de 1990, arts. 26-30 Ley 222 de 1995, arts. 47 y 50 Ley 1480 de 2011 (el art. 50 en particular), Ley 1116 de 2006, art. 422 CGP, Decreto 2364 de 2012.

## Qué hace y qué no hace este paquete

- Agrega controles y textos **sin migración** y sin encender nada: la versión de contrato del código pasa a `v1.2` (borrador); el interruptor de producción conserva la versión aprobada anterior, de modo que **no se admiten solicitudes nuevas** hasta que Pablo y el abogado aprueben `v1.2` y Pablo habilite la versión desde el panel.
- No implementa la Fase 03 (Wallet → PISÁO): requiere aliado vigilado, v2.0 aprobado y 2FA.
- No recalcula contratos ya firmados. La revisión cuota a cuota (0196) solo detecta y calcula; no edita cuotas ni cobra.

## Constancia de aprobación de v1.2 (24-dic-2026)

Pablo informó que el abogado editó y firmó la constancia que aprueba el texto v1.2 y los avisos, sin pedir cambios al texto del contrato. Es la autoridad para habilitar `v1.2` desde `/admin/inversion/mutuos`; el archivo firmado se conserva fuera del repositorio. La revisión del tope cuota a cuota en contratos ya firmados está construida en la migración 0196 (ver abajo); la cláusula 5 reduce el exceso de pleno derecho y el sistema ahora lo detecta y lo calcula, sin corregirlo ni cobrarlo.

## Revisión del tope de usura cuota a cuota (0196)

- **Cuándo corre**: sola, dentro de la transacción que registra cada certificación mensual (si falla, la certificación no se bloquea; el panel muestra «revisión desactualizada»), y a mano con «Revisar ahora» (solo SUPER_ADMIN) en `/admin/inversion/mutuos`.
- **Qué compara**: el interés pactado de cada cuota ya causada (periodo cerrado) de mutuos ACTIVE/COMPLETED contra el máximo que permite el tope E.A. certificado para su rango de monto: `saldo × ((1 + tope)^(1/12) − 1)`, en decimal exacto, redondeo al peso (mitad hacia arriba). Un tope igual o mayor a 42,58 % E.A. nunca genera exceso.
- **Resultado**: foto inmutable por revisión (`pisao_usury_reviews`, `pisao_usury_findings`). Cuota pendiente: «reducir antes de cobrar». Cuota pagada: «devolver o imputar a capital». Cuotas causadas sin certificación para su periodo se reportan como «sin certificación», nunca se dan por buenas.
- **Qué no hace**: no edita cuotas, no marca pagos, no toca el mutuo ni Saldo CTG, no cobra ni devuelve nada.
- **Supuestos que debe confirmar el abogado**: (1) el tope aplicable a una cuota es el certificado vigente el día en que cierra su periodo; (2) el rango por SMMLV se toma de la certificación vigente al aceptar el contrato; (3) el exceso de una cuota ya pagada se devuelve o se imputa a capital a elección del acreedor.
- **Prueba**: `scripts/pisao-usury-review-db-test.sql` (PostgreSQL real, en CI) e invariantes `scripts/test-pisao-usury-review-invariants.mjs`.
