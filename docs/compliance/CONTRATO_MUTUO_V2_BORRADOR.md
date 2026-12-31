# Contrato de Mutuo v2.0: BORRADOR para revisión del abogado

> **BORRADOR NO VIGENTE. No está aprobado por ningún abogado ni se ha implementado.** Lo preparó el equipo técnico a partir de lo que ordena el concepto jurídico del 22-dic-2026 (punto 9), solo para las cláusulas 1, 4, 5, 6 y 9. Las demás cláusulas se heredan de v1.2 del código sin cambios y no se repiten aquí. Todo lo marcado «[ABOGADO]» o «[DATO]» está por decidir. No debe ponerse en producción ni citarse como texto del abogado.

## Cláusula 1. Partes, roles y vinculación societaria
1.1 MUTUARIO: Grupo PISÁO Food & Drinks S.A.S. (NIT 902.061.027). MUTUANTE: el usuario identificado en la plataforma.
1.2 OPERADOR TECNOLÓGICO: CTG One Technology S.A.S. [DATO: razón social y NIT definitivos] captura la instrucción del Mutuante, valida las reglas de negocio y transmite la orden de pago al aliado financiero. No custodia ni transfiere fondos.
1.3 ALIADO FINANCIERO VIGILADO: [DATO: nombre y NIT; banco, SEDPE o fiducia] custodia los recursos del Mutuante, bloquea el monto y ejecuta la transferencia a PISÁO.
1.4 VINCULACIÓN Y CONFLICTO DE INTERÉS: PISÁO y CTG One Technology pertenecen al mismo grupo empresarial y comparten fundador, accionista mayoritario y representante legal. [DATO: inscripción de la situación de control en Cámara de Comercio]. Comisión de la plataforma por este mutuo: 2 % del monto de cada mutuo, pagada por PISÁO [ABOGADO: confirmar base y momento de pago]. Este contrato no declara independencia entre las sociedades.
1.5 SEPARACIÓN PATRIMONIAL Y RESPONSABILIDADES [ABOGADO: matriz del punto 6]: antes del desembolso los fondos son del Mutuante y siguen su suerte en embargo o sucesión; la plataforma y el aliado responden por fallas técnicas, errores de procesamiento o brechas de seguridad atribuibles a sus sistemas; tras el desembolso el Mutuante tiene un derecho de crédito quirografario frente a PISÁO, transmisible a sus herederos y sujeto a la Ley 1116 de 2006.

## Cláusula 4. Monto, plazo y clasificación del crédito
4.1 Monto, plazo y tasa los fija la plataforma al aceptar (monto $100.000 a $100.000.000; 12, 24 o 36 meses; tasa mensual vencida según el plazo: 3 % a 12 meses (42,58 % E.A.), 2,6 % a 24 meses (36,08 % E.A.) y 2,3 % a 36 meses (31,38 % E.A.), sobre saldo).
4.2 CLASIFICACIÓN: crédito productivo urbano o de mayor monto según el rango en SMMLV a la fecha de aceptación (hasta 6; más de 6 a 25; más de 25 a 120), con el SMMLV y la certificación aplicados registrados en el contrato. PISÁO declara la destinación productiva y la ubicación urbana de la actividad financiada y acreditará la destinación cuando se le solicite [ABOGADO: documentos de acreditación].
4.3 No es crédito de consumo, microcrédito ni captación de ahorro.

## Cláusula 5. Límite de usura y ajuste mensual
5.1 La tasa aplicable es la menor entre la tasa pactada según el plazo (3 %, 2,6 % o 2,3 % mensual) y el tope de usura vigente para la clasificación de la cláusula 4.
5.2 La plataforma registra cada certificación mensual de la Superintendencia Financiera y no admite contratos nuevos si el tope queda por debajo de la tasa ofertada.
5.3 Todo exceso cobrado se imputa a capital o se reintegra de oficio (art. 884 C.Co.; art. 72 Ley 45 de 1990) [ABOGADO: confirmar mecanismo y si aplica a cada cuota de contratos en curso; hoy no está implementado].

## Cláusula 6. Desembolso desde la Wallet
6.1 Con autorización de débito **independiente y expresa**, confirmada con doble factor (OTP/2FA) [DATO: proveedor 2FA], el Mutuante instruye reservar el monto en su cuenta en el aliado vigilado.
6.2 El aliado ejecuta la transferencia a PISÁO. Si falla la reserva o la transferencia, el dinero permanece íntegramente bajo titularidad del Mutuante, sin cobro alguno.
6.3 La Fecha de Desembolso es aquella en que el aliado confirma la transferencia a PISÁO. El registro o marcación interna no acredita disponibilidad de dinero: todo abono exige respaldo de transferencia o recibo efectivamente verificado.
6.4 Los mutuos anteriores pagados por transferencia bancaria conservan su régimen y no generan saldos en la Wallet.

## Cláusula 9. Pagos de capital e intereses
9.1 PISÁO paga a la cuenta del Mutuante [DATO: ¿vía aliado o cuenta bancaria registrada?]; cada pago se imputa solo con recibo o transferencia verificados.
9.2 Orden de imputación: gastos, mora, intereses remuneratorios, capital.
9.3 RETENCIÓN EN LA FUENTE: PISÁO, como agente retenedor, practicará la retención sobre los intereses pagados o abonados en cuenta [PENDIENTE CONTABLE: el concepto indica 7 % sin cuantía mínima; las citas normativas están marcadas «a verificar», no fijar tarifa hasta que confirme el contador] y expedirá cada año el certificado de retención al Mutuante, y reportará los pagos en la información exógena. GMF según corresponda.
9.4 Objeción de registros: 15 días calendario.

## Anexos requeridos por el concepto (no incluidos)
Pagaré desmaterializado (DECEVAL) o título ejecutivo electrónico con constancia de entrega de fondos; firma electrónica expresa del representante legal de PISÁO; advertencias de riesgo y protocolo PQR (Ley 1480 de 2011).
