'use client';

import Link from 'next/link';
import Image from 'next/image';
import { ArrowUpRight, Blocks, Code2, GraduationCap, Landmark, PawPrint } from 'lucide-react';
import { Container } from '@/components/ui';
import { useLanguage } from '@/contexts/LanguageContext';

export const TechnologyDevelopmentIntro: React.FC = () => {
  const { locale } = useLanguage();
  const es = locale === 'es';
  const projects = [
    { name: 'World Makers', href: '#world-makers', icon: Blocks, label: es ? 'Videojuego educativo' : 'Educational game' },
    { name: 'New Vets Care App', href: '/nvetcareapp', icon: PawPrint, label: es ? 'Salud veterinaria' : 'Veterinary care' },
    { name: 'MyLearning', href: '/valderrama-learning-center', icon: GraduationCap, label: 'Valderrama Learning Center App' },
    { name: 'VÉRTICE', href: 'https://vertice.ctgone.com', icon: Landmark, label: es ? 'Tecnología cívica' : 'Civic technology', external: true },
  ];

  return (
    <section id="desarrollo-tecnologico" aria-labelledby="technology-development-title" className="scroll-mt-28 border-b border-white/[0.06] bg-[#05080d] pb-8 pt-14 sm:pb-10 sm:pt-20">
      <Container size="large">
        <div className="max-w-4xl">
          <div className="mb-4 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-[#f1c75b]">
            <Code2 size={17} aria-hidden="true" />
            CTG One Technology
          </div>
          <h2 id="technology-development-title" className="font-outfit text-4xl font-semibold tracking-[-0.045em] text-white sm:text-5xl">
            {es ? 'Desarrollo Tecnológico' : 'Technology Development'}
          </h2>
          <p className="mt-4 max-w-3xl text-base leading-relaxed text-white/70 sm:text-lg">
            {es
              ? 'Conoce los proyectos de software de CTG One Technology. Desde videojuegos educativos hasta soluciones veterinarias, educativas y cívicas, cada proyecto responde a una necesidad específica. Explora sus propuestas y descubre cómo evolucionan.'
              : 'Discover CTG One Technology’s software projects. From educational games to veterinary, learning and civic tools, each project addresses a specific need. Explore their ideas and see how they evolve.'}
          </p>
        </div>
        <nav aria-label={es ? 'Proyectos de desarrollo tecnológico' : 'Technology development projects'} className="mt-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {projects.map(({ name, href, icon: Icon, label, external }) => (
            <Link key={name} href={href} target={external ? '_blank' : undefined} rel={external ? 'noopener noreferrer' : undefined}
              className="group flex items-start gap-3 rounded-2xl border border-white/10 bg-white/[0.025] p-4 transition hover:border-[#d6ae56]/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#f1c75b]">
              {name === 'VÉRTICE' ? (
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#f6f8fb] p-1">
                  <Image src="/images/vertice/vertice-symbol.webp" alt="" width={777} height={991} sizes="28px" className="h-full w-full object-contain" />
                </span>
              ) : <Icon size={20} className="mt-1 shrink-0 text-[#f1c75b]" aria-hidden="true" />}
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-white">{name}</span>
                <span className="mt-1 block text-xs leading-5 text-white/60">{label}</span>
              </span>
              <ArrowUpRight size={15} className="shrink-0 text-white/50 group-hover:text-[#f1c75b]" aria-hidden="true" />
            </Link>
          ))}
        </nav>
      </Container>
    </section>
  );
};
