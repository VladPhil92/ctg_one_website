// Fotos propias de PISÁO Gastrobar. Los textos describen solo lo que se ve; el evento y la sede los indicó el propietario.
export type PisaoPhotoGroup = 'festival' | 'sede';
export type PisaoPhoto = {
  id: string;
  src: string;
  width: number;
  height: number;
  group: PisaoPhotoGroup;
  alt: string;
};

export const PISAO_PHOTO_GROUP_LABEL: Record<PisaoPhotoGroup, string> = {
  festival: 'Festival del Patacón 2026',
  sede: 'Nuestra sede en Mall Plaza',
};

export const PISAO_PHOTOS: readonly PisaoPhoto[] = [
  { id: 'festival-patacon-equipo', src: '/images/offerings/pisao-festival-patacon-equipo.webp', width: 1200, height: 900, group: 'festival',
    alt: 'El equipo de PISÁO Gastrobar posa frente al stand número 8 del Festival del Patacón 2026.' },
  { id: 'festival-patacon-degustacion', src: '/images/offerings/pisao-festival-patacon-degustacion.webp', width: 1086, height: 1448, group: 'festival',
    alt: 'Una visitante prueba un patacón relleno en el stand de PISÁO durante el Festival del Patacón 2026.' },
  { id: 'mall-plaza-servicio', src: '/images/offerings/pisao-mall-plaza-servicio.webp', width: 1086, height: 1448, group: 'sede',
    alt: 'Una integrante del equipo de PISÁO Gastrobar atiende a clientes con camisetas de la Selección Colombia en la sede de Mall Plaza.' },
  { id: 'mall-plaza-barra', src: '/images/offerings/pisao-mall-plaza-barra.webp', width: 1086, height: 1448, group: 'sede',
    alt: 'Clientes con camisetas de la Selección Colombia disfrutan una cerveza en la barra de PISÁO Gastrobar, en Mall Plaza.' },
  { id: 'mall-plaza-terraza', src: '/images/offerings/pisao-mall-plaza-terraza.webp', width: 1086, height: 1448, group: 'sede',
    alt: 'La terraza de PISÁO Gastrobar en Mall Plaza, con mesas bajo toldos y banderines.' },
  { id: 'mall-plaza-patacon', src: '/images/offerings/pisao-mall-plaza-patacon.webp', width: 1080, height: 1512, group: 'sede',
    alt: 'Una integrante del equipo sostiene en una bandeja negra un patacón con queso, lechuga y carne desmechada, en el local de PISÁO Gastrobar.' },
  { id: 'mall-plaza-minihamburguesas', src: '/images/offerings/pisao-mall-plaza-minihamburguesas.webp', width: 720, height: 1008, group: 'sede',
    alt: 'Una integrante del equipo prueba una mini hamburguesa de una bandeja con tres, en el local de PISÁO Gastrobar.' },
] as const;

export const pisaoPhoto = (id: string) => PISAO_PHOTOS.find((photo) => photo.id === id);
