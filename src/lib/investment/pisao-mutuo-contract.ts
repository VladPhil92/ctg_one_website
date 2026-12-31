import { createHash } from 'node:crypto';
import { formatCOP } from './interest-format';
import { PISAO_AFFILIATION_DISCLOSURE, PISAO_AGREED_RATE_BP_BY_TERM, PISAO_MONTHLY_RATE_BP_BY_TERM, formatBp, type ProductiveClassification } from './pisao-compliance';

// Contrato de mutuo mercantil con interés entre el usuario (Mutuante) y Grupo PISÁO Food & Drinks S.A.S.
// (Mutuario). El texto jurídico está redactado aquí; solo los DATOS DE HECHO que el código no puede conocer
// quedan en null. Mientras alguno siga en null el contrato no se genera y el cobro no puede habilitarse
// (fail closed). Monto, tasa, plazo, fechas, referencia y calendario los fija la plataforma, nunca el navegador.
// v1.2 (aprobada por el abogado de Pablo, concepto Fase 03 del 22-dic-2026; vigente en producción desde el 24-dic-2026):
// revela la vinculación societaria, quita la redacción de independencia de la cláusula 1 y registra la clasificación
// de crédito productivo urbano.
// v1.3 (2026-12-31): la tasa depende del plazo (12 meses 3 %, 24 meses 2,6 %, 36 meses 2,3 % mensual vencido).
// Texto modificado: requiere la aprobación del abogado antes de habilitar esta versión en /admin/inversion/mutuos.
export const PISAO_MUTUO_CONTRACT_VERSION = 'v1.3';

const RATE_WORDS: Record<number, string> = { 300: 'tres por ciento (3 %)', 260: 'dos coma seis por ciento (2,6 %)', 230: 'dos coma tres por ciento (2,3 %)' };

export const PISAO_MUTUO_TERMS = {
  mutuarioName: 'GRUPO PISÁO FOOD & DRINKS S.A.S.',
  mutuarioNit: '902.061.027',
  // Datos de hecho confirmados por el administrador (2026-12-21). Si alguno vuelve a null el contrato no se genera.
  representativeName: 'Juan Pablo Valderrama Pino' as string | null,
  representativeId: 'C.C. 1.047.444.344' as string | null,
  mutuarioDomicile: 'Floridablanca, Santander (Cra 21 # 35-109)' as string | null,
  mutuarioNoticeEmail: 'cerveceriacartagena@gmail.com' as string | null,
  platformOperator: 'CTG One Technology S.A.S.' as string | null,
  // Comisión que percibe la plataforma por el mutuo (concepto, punto 14). Confirmada por el administrador el 2026-12-23:
  // CTG One cobra a PISÁO el 2 % de cada mutuo. Si vuelve a null el contrato no se genera.
  platformCompensation: 'una comisión del 2 % del monto de cada mutuo, pagada por PISÁO a la plataforma' as string | null,
} as const;

export type PisaoContractTerms = { [K in keyof typeof PISAO_MUTUO_TERMS]: string | null };

export type MutuoContractInput = {
  fullName: string;
  email: string;
  amountCop: number;
  termMonths: 12 | 24 | 36;
  acceptedAtIso: string;
  reference: string;
  // Clasificación de crédito productivo urbano fijada por el servidor con la certificación vigente.
  classification: ProductiveClassification;
};

export function pendingContractFields(terms: PisaoContractTerms = PISAO_MUTUO_TERMS): string[] {
  return Object.entries(terms).filter(([, v]) => v === null || String(v).trim() === '').map(([k]) => k);
}

export function renderPisaoMutuoContract(input: MutuoContractInput, terms: PisaoContractTerms = PISAO_MUTUO_TERMS): string | null {
  if (pendingContractFields(terms).length > 0) return null;
  const t = terms;
  const capitalStart = input.termMonths - 2;
  const amount = formatCOP(input.amountCop);
  const rateWords = RATE_WORDS[PISAO_MONTHLY_RATE_BP_BY_TERM[input.termMonths]];
  const agreedEa = formatBp(PISAO_AGREED_RATE_BP_BY_TERM[input.termMonths]);
  return [
    `CONTRATO DE MUTUO MERCANTIL CON INTERÉS — CRÉDITO EMPRESARIAL DE FORTALECIMIENTO Y EXPANSIÓN ECONÓMICA`,
    `Referencia ${input.reference} · Versión ${PISAO_MUTUO_CONTRACT_VERSION} · Aceptación electrónica: ${input.acceptedAtIso}`,

    `CLÁUSULA 1. PARTES Y VINCULACIÓN SOCIETARIA. MUTUARIO: ${t.mutuarioName}, sociedad comercial identificada con NIT ${t.mutuarioNit}, con domicilio en ${t.mutuarioDomicile}, representada legalmente por ${t.representativeName}, identificado con documento ${t.representativeId} (en adelante, "PISÁO"). MUTUANTE: ${input.fullName}, usuario de la plataforma ctgone.com con correo ${input.email}, cuya identidad fue verificada por la plataforma (en adelante, "el Mutuante"). PLATAFORMA: ctgone.com, operada por ${t.platformOperator}, que actúa como medio tecnológico para la aceptación electrónica, el registro y el seguimiento; no es parte del mutuo, no garantiza su pago y no capta recursos del público. REVELACIÓN DE CONFLICTO DE INTERÉS: ${PISAO_AFFILIATION_DISCLOSURE} Comisión, tarifa o beneficio económico que percibe la plataforma por este mutuo: ${t.platformCompensation}.`,

    `CLÁUSULA 2. NATURALEZA DE LA OPERACIÓN. Este contrato es un mutuo mercantil con interés (Código de Comercio, art. 884; Código Civil, arts. 2221 y ss.) y las partes declaran expresamente que constituye un crédito empresarial de fortalecimiento y expansión económica de PISÁO, celebrado entre un particular y una sociedad comercial para financiar su actividad empresarial. No es un préstamo de consumo ordinario, no es crédito de consumo, no es microcrédito, no es crédito de vivienda ni una operación de captación de ahorro, y PISÁO no actúa como entidad financiera. Las partes lo celebran con fines de fortalecimiento, desarrollo económico y expansión comercial del Mutuario.`,

    `CLÁUSULA 3. OBJETO Y DESTINO DE LOS FONDOS. El Mutuante entrega a PISÁO, a título de mutuo mercantil (crédito empresarial de fortalecimiento y expansión económica), la suma de ${amount} pesos colombianos (el "Capital"), y PISÁO se obliga a restituirla con los intereses pactados. PISÁO se obliga a destinar el Capital exclusivamente a fortalecer y expandir su operación: capital de trabajo, inventarios, adecuaciones, apertura y expansión de sedes y demás necesidades de la operación comercial de su objeto social, y no a fines de consumo ni a actividades ilícitas. CLASIFICACIÓN: PISÁO declara que la actividad financiada es productiva, de carácter urbano (domicilio en ${t.mutuarioDomicile}), y la plataforma la registra como ${input.classification.bandLabel}, con salario mínimo mensual de ${formatCOP(input.classification.smmlvCop)} aplicado a la fecha de aceptación.`,

    `CLÁUSULA 4. MONTO, TASA Y PLAZO FIJADOS POR LA PLATAFORMA. Monto: ${amount}. Plazo: ${input.termMonths} meses contados desde la Fecha de Desembolso. Interés remuneratorio: ${rateWords} mensual vencido, equivalente a ${agreedEa} efectivo anual, sobre el saldo de capital pendiente al inicio de cada periodo mensual. Estos valores los calcula y fija la plataforma al momento de la aceptación a partir de la solicitud del Mutuante y no pueden modificarse de forma unilateral. Los cálculos se hacen en pesos enteros, con redondeo al peso más cercano (mitad hacia arriba).`,

    `CLÁUSULA 5. LÍMITE LEGAL DE INTERESES. Las partes declaran que la tasa pactada no excede el límite legal certificado por la Superintendencia Financiera de Colombia para esta clase de operación a la fecha de aceptación. A la aceptación, el tope certificado para esta clasificación es de ${formatBp(input.classification.ceilingBp)} efectivo anual (${input.classification.resolution}, vigente hasta el ${input.classification.validTo}); la tasa pactada de ${agreedEa} efectivo anual no lo excede. La plataforma verifica cada certificación mensual y no admite contratos nuevos si el tope queda por debajo de la tasa. Si en cualquier momento resultara superior al límite legal, se entenderá reducida de pleno derecho a ese límite, y lo cobrado en exceso se imputará a capital o se restituirá (Código de Comercio, art. 884; Ley 45 de 1990).`,

    `CLÁUSULA 6. DESEMBOLSO. El Mutuante pagará el Capital, en una sola transferencia, mediante el código QR de pago de PISÁO que muestra la plataforma, incluyendo en el mensaje la referencia ${input.reference}. Subirá en la plataforma el comprobante dentro de las 48 horas siguientes a la aceptación; vencido ese plazo sin comprobante la solicitud caduca sin efecto ni costo para ninguna parte. El comprobante es solo evidencia aportada por el Mutuante. La Fecha de Desembolso es aquella en que PISÁO verifica en su cuenta bancaria que recibió exactamente ${amount} y lo confirma en la plataforma. Si el valor recibido no coincide con el pactado, el contrato no se desembolsa y los fondos recibidos se devolverán al Mutuante sin descuento por la vía por la cual llegaron.`,

    `CLÁUSULA 7. PAGO DE INTERESES. Los intereses se pagarán mensualmente, mes vencido, dentro de los cinco (5) días calendario siguientes al cierre de cada periodo mensual, contado desde la Fecha de Desembolso. Durante los primeros ${input.termMonths - 3} meses solo se pagan intereses.`,

    `CLÁUSULA 8. PAGO DEL CAPITAL. El Capital se restituirá en los tres (3) últimos meses del plazo (meses ${capitalStart} a ${input.termMonths}) en tres cuotas mensuales iguales, junto con los intereses del respectivo periodo calculados sobre el saldo pendiente; cualquier fracción de peso se ajusta en la última cuota. El calendario exacto de cuotas, con fecha y valor, lo genera la plataforma en la Fecha de Desembolso, se pone a disposición del Mutuante y hace parte de este contrato como Anexo 1. El prepago total o parcial requiere acuerdo escrito de las partes.`,

    `CLÁUSULA 9. LUGAR Y FORMA DE PAGO; CONSTANCIA. PISÁO pagará a la cuenta bancaria que el Mutuante tenga registrada en la plataforma y registrará en ella cada pago realizado; la plataforma lo mostrará al Mutuante con fecha, valor y concepto. El Mutuante podrá objetar un registro dentro de los quince (15) días calendario siguientes a su publicación. Los pagos se imputan en este orden: gastos, intereses de mora, intereses remuneratorios y capital. Los intereses están sujetos a la retención en la fuente que corresponda según la ley tributaria; PISÁO, como agente retenedor, practicará la retención y expedirá cada año el certificado respectivo al Mutuante.`,

    `CLÁUSULA 10. MORA Y VENCIMIENTO ANTICIPADO. Si PISÁO no paga una cuota en su fecha, incurre en mora y debe intereses moratorios a la tasa máxima legal permitida, sin exceder el límite de la Cláusula 5. Si la mora supera diez (10) días calendario, o si PISÁO es admitido a un proceso de insolvencia o liquidación, o destina el Capital a un fin distinto del pactado, el Mutuante podrá declarar vencido el plazo y exigir el saldo de capital, intereses causados y de mora, previo aviso escrito al correo ${t.mutuarioNoticeEmail}, otorgando cinco (5) días hábiles para subsanar.`,

    `CLÁUSULA 11. GARANTÍAS. La obligación no cuenta con garantía real ni personal; se respalda con el patrimonio general de PISÁO como deudor.`,

    `CLÁUSULA 12. RIESGOS QUE EL MUTUANTE DECLARA CONOCER. (a) Existe riesgo de incumplimiento de PISÁO en el pago de intereses y capital. (b) El Capital queda comprometido y no es líquido durante todo el plazo. (c) Esta operación no es un depósito, no cuenta con seguro de depósitos ni garantía del Estado, ni de FOGAFÍN, de la plataforma o de CTG One. (d) La plataforma no garantiza rentabilidad ni la devolución del Capital. (e) El mutuo no es un valor ni otorga participación en la sociedad. (f) Los cálculos mostrados son los pactados y no una promesa de resultados del negocio. (g) PISÁO y la plataforma están vinculadas societariamente (Cláusula 1). (h) El Mutuante solo tiene un derecho de crédito sin garantía real ni personal, que sigue las reglas de insolvencia de la Ley 1116 de 2006.`,

    `CLÁUSULA 13. DECLARACIONES DEL MUTUANTE. El Mutuante declara que es mayor de edad y legalmente capaz; que actúa por su propia cuenta y no como intermediario; que los recursos provienen de actividades lícitas y no están relacionados con lavado de activos ni financiación del terrorismo; que autoriza las verificaciones de identidad y de riesgo exigidas por la ley; que leyó este contrato completo, incluidos los riesgos; y que el mutuo es un crédito empresarial de fortalecimiento y expansión económica que se destina a financiar la actividad comercial de PISÁO, no a consumo. PISÁO declara que existe legalmente, que su representante tiene facultades suficientes para obligarla y que cumplirá la normativa de prevención de lavado de activos que le sea aplicable.`,

    `CLÁUSULA 14. ACEPTACIÓN ELECTRÓNICA Y FIRMA. Conforme a la Ley 527 de 1999 y el Decreto 2364 de 2012, las partes reconocen plena validez y fuerza probatoria a este contrato como mensaje de datos. El Mutuante, autenticado en su cuenta, manifiesta su consentimiento y firma electrónicamente marcando la casilla de aceptación, tras ver el texto íntegro con el monto, la tasa y el plazo. Esa acción equivale a su firma. PISÁO manifiesta su consentimiento por medio de la plataforma al recibir los fondos y confirmar el desembolso. La plataforma conserva, como prueba de integridad y atribución, la fecha y hora del servidor, la versión del texto, el hash SHA-256 del documento, el monto, el plazo, la identificación del usuario y la dirección IP.`,

    `CLÁUSULA 15. MÉRITO EJECUTIVO. Este contrato, el calendario de pagos y los registros de pago de la plataforma contienen obligaciones claras, expresas y exigibles a cargo de PISÁO y, cumplidos los requisitos del artículo 422 del Código General del Proceso, prestan mérito ejecutivo.`,

    `CLÁUSULA 16. DATOS PERSONALES. Los datos del Mutuante se tratarán conforme a la Ley 1581 de 2012, el Decreto 1377 de 2013 y la política de tratamiento de datos de ctgone.com, para ejecutar este contrato, cumplir obligaciones legales y atender consultas. El Mutuante puede ejercer sus derechos como titular a través de los canales de la plataforma.`,

    `CLÁUSULA 17. NOTIFICACIONES. A los correos electrónicos de las partes: PISÁO, ${t.mutuarioNoticeEmail}; Mutuante, el de su cuenta (${input.email}).`,

    `CLÁUSULA 18. LEY APLICABLE Y CONTROVERSIAS. Este contrato se rige por la ley colombiana. Las diferencias se buscarán resolver primero por arreglo directo durante quince (15) días calendario; si no se logra, se acudirá a conciliación previa conforme a la Ley 640 de 2001 y, en su defecto, a los jueces de ${t.mutuarioDomicile}.`,

    `CLÁUSULA 19. DISPOSICIONES FINALES. La nulidad o ineficacia de una cláusula no afecta las demás. Cualquier modificación exige acuerdo escrito. Este contrato constituye el acuerdo completo de las partes sobre su objeto.`,
  ].join('\n\n');
}

export function contractSha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}
