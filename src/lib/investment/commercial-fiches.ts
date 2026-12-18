export const commercialFiches = {
  acciones: {
    title: 'Acciones de negocios',
    summary: 'Consulta paquetes de participación societaria en empresas de la red CTG One.',
    options: ['Restaurantes y bares', 'Hoteles y hostales', 'Aplicaciones y software'],
    details: 'Antes de adquirir un paquete, revisa la sociedad emisora, el número y clase de acciones, los derechos económicos y políticos, las restricciones de transferencia y los riesgos.',
    action: 'Consultar paquetes',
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
    summary: 'Consulta los plazos propuestos y las condiciones que deben validarse antes de contratar.',
    options: ['6 meses', '12 meses', '24 meses', '36 meses', '48 meses', '60 meses'],
    details: 'La propuesta contempla una tasa del 3 % mensual y devolución del capital durante los tres últimos meses. La base de cálculo, las cuotas y las fechas deben quedar definidas en el contrato. La tasa implica riesgo de incumplimiento.',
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
