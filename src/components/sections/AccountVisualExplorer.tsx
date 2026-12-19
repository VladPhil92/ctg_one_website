'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRef, useState, type KeyboardEvent } from 'react';
import { ArrowRight, ArrowUpRight, Beer, Building2, Code2, Utensils, WalletCards } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import styles from './AccountVisualExplorer.module.css';

const experiences = [
  {
    id: 'pisao', icon: Utensils, name: 'PISÁO La casa del patacón',
    sector: ['Gastronomía', 'Dining'],
    description: ['Descubre una propuesta gastronómica cartagenera alrededor del patacón.', 'Discover a Cartagena dining experience centered on the patacón.'],
    image: '/images/offerings/pisao-concepto.webp',
    thumbnail: '/images/share-previews/pisao-mall-plaza-640.webp', framing: 'portrait',
    href: 'https://pisaogastrobar.com', external: true,
    action: ['Explorar PISÁO', 'Explore PISÁO'],
  },
  {
    id: 'beer', icon: Beer, name: 'CTG Craft Beer®',
    sector: ['Bebidas', 'Beverages'],
    description: ['Conoce las cervezas artesanales y consulta las condiciones de participación en cada lote.', 'Discover craft beers and review the participation terms for each batch.'],
    image: '/images/inversion/ctg-craft-beer-golden-pale-ale.webp',
    framing: 'portrait',
    href: '/inversion', action: ['Ver oportunidades', 'View opportunities'],
    note: ['Cada lote tiene sus propias condiciones y riesgos. La rentabilidad no está garantizada.', 'Each batch has its own terms and risks. Returns are not guaranteed.'],
  },
  {
    id: 'suites', icon: Building2, name: 'CTG Suites',
    sector: ['Hospitalidad', 'Hospitality'],
    description: ['Explora nuestra propuesta de alojamiento y las experiencias de hospitalidad del ecosistema.', 'Explore our accommodation offering and hospitality experiences.'],
    image: '/images/offerings/suites-fachada.webp',
    thumbnail: '/images/share-previews/ctg-suites-floridablanca-640.webp', framing: 'portrait',
    href: '/ecosystem', action: ['Explorar hospitalidad', 'Explore hospitality'],
  },
  {
    id: 'technology', icon: Code2, name: 'Desarrollo y Software',
    nameEn: 'Development and Software',
    sector: ['Tecnología', 'Technology'],
    description: ['Explora nuestros proyectos digitales, desde videojuegos educativos hasta salud veterinaria y tecnología cívica.', 'Explore our digital projects, from educational games to veterinary care and civic technology.'],
    image: '/images/offerings/worldmakers-gameplay-overview.png', framing: 'landscape',
    href: '#desarrollo-tecnologico', action: ['Conocer los proyectos', 'Discover the projects'],
  },
  {
    id: 'wallet', icon: WalletCards, name: 'Wallet y actividad', nameEn: 'Wallet and activity',
    sector: ['Tu cuenta', 'Your account'],
    description: ['Conoce CTG One Wallet y consulta tu saldo y movimientos desde tu cuenta.', 'Discover CTG One Wallet and review your balance and transactions from your account.'],
    href: '/wallet', action: ['Explorar Wallet', 'Explore Wallet'],
  },
] as const;

const projects = [
  { name: 'World Makers', href: '#world-makers' },
  { name: 'New Vets Care App', href: '/nvetcareapp' },
  { name: 'MyLearning', href: '/valderrama-learning-center' },
  { name: 'VÉRTICE', href: 'https://vertice.ctgone.com', external: true },
];

export function AccountVisualExplorer() {
  const { locale } = useLanguage();
  const lang = locale === 'es' ? 0 : 1;
  const [selected, setSelected] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const item = experiences[selected];
  const title = lang && 'nameEn' in item ? item.nameEn : item.name;
  const Icon = item.icon;

  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number;
    switch (event.key) {
      case 'ArrowRight': next = (index + 1) % experiences.length; break;
      case 'ArrowLeft': next = (index + experiences.length - 1) % experiences.length; break;
      case 'Home': next = 0; break;
      case 'End': next = experiences.length - 1; break;
      default: return;
    }
    event.preventDefault();
    setSelected(next);
    tabs.current[next]?.focus();
  }

  return (
    <div className="mt-10 flex flex-col">
      <div role="tablist" aria-label={lang ? 'Explore CTG One experiences' : 'Explorar experiencias CTG One'}
        className={styles.rail}>
        {experiences.map((experience, index) => {
          const TileIcon = experience.icon;
          const name = lang && 'nameEn' in experience ? experience.nameEn : experience.name;
          return (
            <button key={experience.id} type="button" role="tab" id={`account-experience-tab-${experience.id}`}
              ref={node => { tabs.current[index] = node; }}
              aria-selected={selected === index} aria-controls="account-experience-panel"
              tabIndex={selected === index ? 0 : -1}
              onClick={() => setSelected(index)} onKeyDown={event => navigate(event, index)}
              className={styles.tile}>
              <span className={styles.thumb} aria-hidden="true">
                {'image' in experience
                  ? <Image src={'thumbnail' in experience ? experience.thumbnail : experience.image} alt="" fill sizes="80px" className={styles.thumbPhoto} />
                  : <TileIcon size={21} />}
              </span>
              <span className={styles.tileText}>
                <span className={styles.tileSector}>{experience.sector[lang]}</span>
                <span className={styles.tileName}>{name}</span>
              </span>
            </button>
          );
        })}
      </div>
      <div className={styles.stage} id="account-experience-panel" role="tabpanel"
        aria-labelledby={`account-experience-tab-${item.id}`} tabIndex={0}>
        <div key={item.id} className={styles.scene}>
          <div data-experience-visual={item.id} className={styles.visual} data-framing={'framing' in item ? item.framing : undefined} aria-hidden="true">
            {'image' in item ? (
              <div className={styles.photoFrame}>
                <Image src={item.image} alt="" fill sizes="(max-width: 767px) 100vw, 60vw" className={styles.photo} />
              </div>
            ) : (
              <div className={styles.walletArt}>
                <div className={styles.walletCard}>
                  <span className={styles.walletMark}><WalletCards size={28} /></span>
                  <span>CTG One Wallet</span>
                  <div className={styles.walletLines}><i /><i /><i /></div>
                </div>
              </div>
            )}
          </div>
          <div className={styles.stageContent}>
            <div className={styles.eyebrow}><Icon size={16} aria-hidden="true" />{item.sector[lang]}</div>
            <h3 className={styles.title}>{title}</h3>
            <p className={styles.description}>{item.description[lang]}</p>
            <Link href={item.href} target={'external' in item ? '_blank' : undefined}
              rel={'external' in item ? 'noopener noreferrer' : undefined} className={styles.action}>
              {item.action[lang]} {'external' in item ? <ArrowUpRight size={17} aria-hidden="true" /> : <ArrowRight size={17} aria-hidden="true" />}
            </Link>
            {'note' in item && <p className={styles.note}>{item.note[lang]}</p>}
            {item.id === 'technology' && (
              <div className={styles.projects}>
                {projects.map(project => (
                  <Link key={project.name} href={project.href} target={project.external ? '_blank' : undefined}
                    rel={project.external ? 'noopener noreferrer' : undefined}>
                    {project.name} <ArrowUpRight size={12} aria-hidden="true" />
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
