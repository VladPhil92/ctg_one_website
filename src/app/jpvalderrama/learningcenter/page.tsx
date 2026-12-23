import type { Metadata } from 'next';
import { ArrowRight, BookOpenCheck, GraduationCap, Home, Languages, Monitor, School, UsersRound } from 'lucide-react';
import { EducationFamilyServiceRequest } from '@/components/jpvalderrama/EducationFamilyServiceRequest';
import { EducationInstantPurchaseOffers } from '@/components/jpvalderrama/EducationInstantPurchaseOffers';
import { JPValderramaFooter, JPValderramaHeader } from '@/components/jpvalderrama/JPValderramaShell';
import Link from 'next/link';
import { DEFAULT_OG_IMAGES } from '@/lib/seo/share-image';

const title = 'Valderrama Learning Center | Tutorías privadas | CTG One';
const description = 'Tutorías privadas, refuerzo, preparación de exámenes y acompañamiento académico en modalidad virtual o a domicilio para estudiantes y familias.';

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: 'https://ctgone.com/jpvalderrama/learningcenter' },
  openGraph: { images: DEFAULT_OG_IMAGES, title, description, url: 'https://ctgone.com/jpvalderrama/learningcenter', siteName: 'CTG One', type: 'website' },
  twitter: { card: 'summary', title, description },
};

const services = [
  ['Tutorías privadas', 'Matemáticas, Física, Ciencias, Inglés, Sociales y Español.', UsersRound],
  ['Refuerzo académico', 'Acompañamiento para fortalecer fundamentos y desempeño escolar.', BookOpenCheck],
  ['Preparación académica', 'Preparación de exámenes, exposiciones, trabajos y entregas.', GraduationCap],
  ['Educación bilingüe', 'Profesores bilingües con experiencia en colegios IB y Calendario B.', Languages],
] as const;

export default function ValderramaLearningCenterPage() {
  return (
    <main className="min-h-screen bg-[#f7f0e7] text-[#19130f]">
      <JPValderramaHeader active="learning center" />
      <section className="border-b border-[#6f0d12]/10">
        <div className="mx-auto grid max-w-[1320px] gap-10 px-5 py-16 sm:px-8 lg:grid-cols-[1.15fr_.85fr] lg:items-center lg:px-12 lg:py-24">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[.22em] text-[#6f0d12]">JP Valderrama · Educación privada para familias</p>
            <h1 className="mt-5 font-serif text-5xl leading-[.96] tracking-[-.035em] sm:text-6xl lg:text-[4.8rem]">Valderrama Learning Center</h1>
            <p className="mt-7 max-w-3xl font-serif text-xl leading-9 text-[#564a42]">Tutorías privadas, refuerzo, preparación de exámenes y acompañamiento académico en modalidad virtual o a domicilio.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href="#compra" className="inline-flex min-h-12 items-center gap-2 bg-[#6f0d12] px-6 text-xs font-bold uppercase tracking-[.13em] text-[#fffaf2]">Comprar tutoría <ArrowRight className="h-4 w-4" aria-hidden="true" /></a>
              <Link href="/dashboard/educacion" className="inline-flex min-h-12 items-center gap-2 border border-[#6f0d12]/35 px-6 text-xs font-bold uppercase tracking-[.13em] text-[#6f0d12]">Mi aprendizaje <ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
            </div>
          </div>
          <aside className="border border-[#6f0d12]/16 bg-[#fbf7f1] p-8">
            <School className="h-7 w-7 text-[#6f0d12]" aria-hidden="true" />
            <p className="mt-5 text-[10px] font-bold uppercase tracking-[.2em] text-[#6f0d12]">Educación de élite en tu hogar</p>
            <h2 className="mt-3 font-serif text-3xl">Compra cuando la decisión está caliente.</h2>
            <p className="mt-4 font-serif text-[16px] leading-7 text-[#665950]">Si el servicio tiene precio publicado, no enviamos al cliente a esperar una cotización: elige la opción, crea la orden y continúa al pago de inmediato. La cotización queda reservada para casos realmente personalizados.</p>
          </aside>
        </div>
      </section>

      <section id="compra" className="scroll-mt-24 py-16 sm:py-20">
        <div className="mx-auto max-w-[1200px] px-5 sm:px-8 lg:px-12">
          <p className="text-[10px] font-bold uppercase tracking-[.2em] text-[#6f0d12]">Compra inmediata</p>
          <div className="mt-3 grid gap-5 lg:grid-cols-[1fr_.7fr] lg:items-end">
            <h2 className="font-serif text-4xl leading-tight sm:text-5xl">Elige el servicio y paga ahora.</h2>
            <p className="font-serif text-[16px] leading-7 text-[#665950]">Precio visible → checkout → orden → pago/verificación → agenda. Sin esperar una propuesta comercial cuando el producto ya está definido.</p>
          </div>
          <div className="mt-10"><EducationInstantPurchaseOffers /></div>
        </div>
      </section>

      <section className="border-y border-[#6f0d12]/10 bg-[#efe3d7] py-16 sm:py-20">
        <div className="mx-auto max-w-[1200px] px-5 sm:px-8 lg:px-12">
          <h2 className="font-serif text-4xl sm:text-5xl">Servicios educativos privados</h2>
          <div className="mt-10 grid gap-5 md:grid-cols-2">
            {services.map(([serviceTitle, text, Icon]) => <article key={serviceTitle} className="border border-[#6f0d12]/14 bg-[#fbf7f1] p-7"><Icon className="h-5 w-5 text-[#6f0d12]" aria-hidden="true" /><h3 className="mt-5 font-serif text-2xl">{serviceTitle}</h3><p className="mt-3 font-serif text-[16px] leading-7 text-[#665950]">{text}</p></article>)}
          </div>
          <div className="mt-8 grid gap-5 md:grid-cols-2">
            <article className="border border-[#6f0d12]/14 bg-[#fbf7f1] p-7"><Home className="h-5 w-5 text-[#6f0d12]" aria-hidden="true" /><h3 className="mt-4 font-serif text-2xl">A domicilio</h3><p className="mt-3 text-sm leading-7 text-[#665950]">Acompañamiento privado en el hogar según área, grado, objetivo académico y cobertura disponible.</p></article>
            <article className="border border-[#6f0d12]/14 bg-[#fbf7f1] p-7"><Monitor className="h-5 w-5 text-[#6f0d12]" aria-hidden="true" /><h3 className="mt-4 font-serif text-2xl">Virtual</h3><p className="mt-3 text-sm leading-7 text-[#665950]">Continuidad académica y flexibilidad para familias dentro o fuera de la ciudad.</p></article>
          </div>
        </div>
      </section>

      <section id="solicitud" className="scroll-mt-24 py-16 sm:py-20 lg:py-24">
        <div className="mx-auto grid max-w-[1200px] gap-10 px-5 sm:px-8 lg:grid-cols-[.8fr_1.2fr] lg:px-12">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[.2em] text-[#6f0d12]">Solo para necesidades especiales</p>
            <h2 className="mt-4 font-serif text-4xl leading-tight text-[#17110e] sm:text-5xl">¿Necesitas algo que no está en el catálogo?</h2>
            <p className="mt-6 font-serif text-[17px] leading-8 text-[#665950]">Usa esta ruta únicamente para planes personalizados, proyectos especiales, coberturas excepcionales o necesidades que no tengan un precio publicado. Ahí sí corresponde definir alcance y propuesta antes de contratar.</p>
          </div>
          <EducationFamilyServiceRequest />
        </div>
      </section>
      <JPValderramaFooter />
    </main>
  );
}
