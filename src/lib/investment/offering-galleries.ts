export type OfferingImage = { src: string; caption: string };
const image = (name: string, caption: string): OfferingImage => ({
  src: `/images/offerings/${name}.webp`, caption,
});

// Visual references supplied for the commercial offering.
export const offeringGalleries: Record<string, OfferingImage[]> = {
  'worldmakers': [
    image('worldmakers-portada', 'WorldMakers · Portada del universo'),
    image('worldmakers-antes-despues', 'WorldMakers · Transformación del mundo'),
    image('worldmakers-construccion', 'WorldMakers · Construcción ecológica'),
    image('worldmakers-experimento', 'WorldMakers · Laboratorio de experimentación'),
    image('worldmakers-logo', 'WorldMakers · Identidad de marca'),
    image('worldmakers-repo-character-01-curious-explorer', 'Personaje · Explorador curioso'),
    image('worldmakers-repo-character-02-scientist-inventor', 'Personaje · Científica inventora'),
    image('worldmakers-repo-character-03-nature-guardian', 'Personaje · Guardián de la naturaleza'),
    image('worldmakers-repo-character-04-luna-explorer', 'Personaje · Luna exploradora'),
    image('worldmakers-repo-visual-identity-guide', 'Guía de identidad visual'),
    image('worldmakers-repo-forms-style-policy', 'Guía de formas y estilo'),
    { src: '/images/offerings/worldmakers-hero-banner.png', caption: 'World Makers · Arte promocional oficial' },
    { src: '/images/offerings/worldmakers-gameplay-overview.png', caption: 'World Makers · Modos de juego' },
    { src: '/images/offerings/worldmakers-gameplay-build.png', caption: 'World Makers · Modo de construcción' },
    { src: '/images/offerings/worldmakers-gameplay-science.png', caption: 'World Makers · Misión científica' },
    { src: '/images/offerings/worldmakers-universe-overview.png', caption: 'World Makers · Universo del proyecto' },
  ],
  'big-day-tota': [
    image('big-day-tota-1', 'Acceso principal · Hotel Big Day'),
    image('big-day-tota-2', 'Vista aérea del hotel y el lago'),
    image('big-day-tota-3', 'Fachada del hotel'),
    image('big-day-tota-4', 'Vista lateral del hotel'),
    image('big-day-tota-5', 'Panorámica del Lago de Tota'),
    image('big-day-tota-6', 'Muelle sobre el lago'),
    image('big-day-tota-7', 'Señalización Big Day Hotels'),
    image('big-day-tota-8', 'Muelle al atardecer'),
    image('big-day-tota-9', 'Habitación con vista al lago'),
    image('big-day-tota-10', 'Habitación doble'),
    image('big-day-tota-11', 'Habitación · vista interior'),
    image('big-day-tota-12', 'Baño · vista interior'),
    image('big-day-tota-13', 'Paisaje del Lago de Tota'),
  ],
  'pisao-mall-plaza': [
    image('pisao-concepto', 'Concepto de PISÁO Gastrobar'),
    image('pisao-festival-patacon-equipo', 'Festival del Patacón 2026 · El equipo de PISÁO en el stand 8'),
    image('pisao-festival-patacon-degustacion', 'Festival del Patacón 2026 · Degustación en el stand de PISÁO'),
    image('pisao-mall-plaza-servicio', 'Sede Mall Plaza · Atención a clientes'),
    image('pisao-mall-plaza-barra', 'Sede Mall Plaza · La barra'),
    image('pisao-mall-plaza-terraza', 'Sede Mall Plaza · La terraza'),
    image('pisao-mall-plaza-patacon', 'Sede Mall Plaza · Patacón de la casa'),
    image('pisao-mall-plaza-minihamburguesas', 'Sede Mall Plaza · Mini hamburguesas'),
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

// Build-time WebP derivatives are served directly as static files.
export function galleryPreviewSource(source: string, width: 640 | 960): string {
  const match = /^\/images\/offerings\/([a-zA-Z0-9_-]+)\.(?:png|webp|jpe?g)$/i.exec(source);
  if (!match) throw new Error('Unsupported gallery image path');
  return `/images/gallery-preview-v1/${match[1]}-${width}.webp`;
}
