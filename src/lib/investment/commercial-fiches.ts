export const commercialFiches = {
  acciones: {
    title: 'Participación en utilidades',
    summary: 'Participa en las utilidades de unidades de negocio de la red CTG One.',
    options: ['Restaurantes y bares', 'Hoteles y hostales', 'Aplicaciones y software'],
    details: 'Antes de participar, revisa la sociedad responsable, el porcentaje de utilidades que adquieres, cómo se calculan y cuándo se pagan, el plazo, las restricciones de cesión y los riesgos. Es un derecho económico: no te hace socio ni accionista.',
    action: 'Consultar participaciones',
  },
  franquicias: {
    title: 'Franquicias',
    summary: 'Conoce las marcas disponibles para una consulta de franquicia.',
    options: ['PISÁO La Casa del Patacón', 'CTG Craft Beer Pub'],
    details: 'La evaluación depende del territorio y de las condiciones de la marca. Solicita el valor de la licencia, la inversión total estimada, la duración y las regalías aplicables.',
    action: 'Consultar franquicia',
  },
  financiamiento: {
    title: 'Financiamiento privado',
    summary: 'Interés mensual propuesto: 3% a 12 meses, 2,6% a 24 meses y 2,3% a 36 meses. Consulta los plazos y las condiciones aplicables.',
    options: ['12 meses', '24 meses', '36 meses'],
    details: 'El contrato propuesto es un mutuo mercantil con interés que se declara siempre como crédito empresarial de fortalecimiento y expansión económica, no como préstamo de consumo ordinario. La tasa propuesta depende del plazo: 3% mensual a 12 meses (42,58% efectivo anual), 2,6% a 24 meses (36,08%) y 2,3% a 36 meses (31,38%), sujeta a la clasificación y al límite legal aplicable a cada operación. Se propone devolver el capital durante los tres últimos meses, con intereses sobre el saldo pendiente.',
    action: 'Consultar condiciones',
  },
} as const;

export type CommercialMode = keyof typeof commercialFiches;
export function isCommercialMode(value: string): value is CommercialMode {
  return Object.prototype.hasOwnProperty.call(commercialFiches, value);
}

export function inquirySubject(title: string, option?: string) {
  return `Consulta CTG One · ${title}${option ? ` · ${option}` : ''}`;
}
