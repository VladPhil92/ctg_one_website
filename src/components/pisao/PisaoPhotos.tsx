import Image from 'next/image';
import { PISAO_PHOTOS, PISAO_PHOTO_GROUP_LABEL, pisaoPhoto, type PisaoPhotoGroup } from '@/data/pisao-photos';

const GROUPS: PisaoPhotoGroup[] = ['festival', 'sede'];

/** Una sola foto de PISÁO, recortada al formato pedido. Decorativa para el flujo: no lleva texto financiero. */
export function PisaoPhotoCover({ id, aspect = '16 / 9', sizes = '(min-width: 768px) 720px, 100vw', priority = false, className = '' }:
  { id: string; aspect?: string; sizes?: string; priority?: boolean; className?: string }) {
  const photo = pisaoPhoto(id);
  if (!photo) return null;
  return (
    <div className={`relative w-full overflow-hidden ${className}`} style={{ aspectRatio: aspect }}>
      <Image src={photo.src} alt={photo.alt} fill sizes={sizes} priority={priority} className="object-cover" />
    </div>
  );
}

/**
 * Galería de PISÁO Gastrobar agrupada por evento y sede. Con `limit` muestra una tira compacta.
 * Las imágenes se cargan de forma diferida salvo que se pida `priority`.
 */
export function PisaoPhotoGallery({ title = 'PISÁO Gastrobar en imágenes', limit, className = '' }: { title?: string; limit?: number; className?: string }) {
  const photos = typeof limit === 'number' ? PISAO_PHOTOS.slice(0, Math.max(1, limit)) : PISAO_PHOTOS;
  return (
    <section aria-labelledby="pisao-photos-title" className={`rounded-2xl border border-[#e3b653]/25 bg-[#101315] p-5 sm:p-6 ${className}`}>
      <h2 id="pisao-photos-title" className="font-outfit text-xl font-semibold text-white">{title}</h2>
      <div className="mt-4 space-y-5">
        {GROUPS.map((group) => {
          const inGroup = photos.filter((photo) => photo.group === group);
          if (!inGroup.length) return null;
          return (
            <div key={group}>
              <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-[#e3b653]">{PISAO_PHOTO_GROUP_LABEL[group]}</h3>
              <ul className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {inGroup.map((photo) => {
                  // La foto horizontal del equipo ocupa dos columnas para no recortar a las personas.
                  const landscape = photo.width > photo.height;
                  return (
                    <li key={photo.id} className={`relative overflow-hidden rounded-xl border border-white/10 ${landscape ? 'col-span-2 aspect-[4/3]' : 'aspect-[3/4]'}`}>
                      <Image src={photo.src} alt={photo.alt} fill sizes={landscape ? '(min-width: 640px) 440px, 92vw' : '(min-width: 640px) 220px, 46vw'} className="object-cover" />
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}
