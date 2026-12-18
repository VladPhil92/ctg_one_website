export type OfferingImage = { src: string; caption: string };
const image = (name: string, caption: string): OfferingImage => ({
  src: `/images/offerings/${name}.webp`, caption,
});

// Visual references supplied for the commercial offering.
export const offeringGalleries: Record<string, OfferingImage[]> = {
  'worldmakers': [
    { src: '/images/offerings/worldmakers-hero-banner.png', caption: 'World Makers · Arte promocional oficial' },
    { src: '/images/offerings/worldmakers-gameplay-overview.png', caption: 'World Makers · Modos de juego' },
    { src: '/images/offerings/worldmakers-gameplay-build.png', caption: 'World Makers · Modo de construcción' },
    { src: '/images/offerings/worldmakers-gameplay-science.png', caption: 'World Makers · Misión científica' },
    { src: '/images/offerings/worldmakers-universe-overview.png', caption: 'World Makers · Universo del proyecto' },
  ],
  'pisao-mall-plaza': [
    image('pisao-concepto', 'Concepto de PISÁO Gastrobar'),
  ],
  'pisao-bocagrande': [
    image('pisao-bocagrande', 'Local Bocagrande'),
    image('pisao-concepto', 'Concepto de PISÁO Gastrobar'),
  ],
  'ctg-pub-sincelejo': [
    image('ctg-sincelejo', 'CTG Craft Beer Sincelejo'),
    image('ctg-pub-concepto', 'Concepto de CTG Craft Beer Pub'),
    image('ctg-bocagrande', 'Referencia de marca · Pub Bocagrande'),
  ],
  'ctg-suites-floridablanca': [
    image('suites-fachada', 'Fachada · CTG Suites Cañaveral'),
    image('suites-patio', 'Patio compartido con CTG Craft Beer y PISÁO'),
    image('suites-recepcion', 'Recepción con los conceptos de CTG Craft Beer y PISÁO'),
    image('suites-habitacion', 'Habitación · CTG Suites'),
    image('suites-habitacion-2', 'Habitación · segunda vista'),
    image('suites-bano-1', 'Baño · vista 1'),
    image('suites-bano-2', 'Baño · vista 2'),
    image('suites-bano-3', 'Baño · vista 3'),
  ],
};
