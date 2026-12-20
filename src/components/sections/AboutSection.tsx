'use client';

import React, { useState } from 'react';
import { Container } from '@/components/ui';
import { FadeInSection } from '@/components/ui/FadeInSection';
import { Badge } from '@/components/ui/Badge';
import { useLanguage } from '@/contexts/LanguageContext';
import { OPERATING_BUSINESS_UNIT_COUNT, OPERATING_BUSINESS_UNITS } from '@/data/content';
import config from '@/config/config.json';
import { getCapabilityProof, type ProofStatus } from '@/data/technology-proof';
import {
  Activity,
  ArrowUpRight,
  BrainCircuit,
  Cloud,
  Code2,
  Cpu,
  Database,
  GitBranch,
  Layers3,
  Building2,
  MapPin,
  Network,
  ShieldCheck,
  Workflow,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { ArchitectureStack, CapabilityArt, HeroPlatformIllustration, OfficesLink, OperatingLoop } from '@/components/illustrations/AboutIllustrations';

type Maturity = ProofStatus;

const offices = config.contact.offices;
const HQ = offices.find((office) => office.administrative) ?? offices[0];

type Capability = {
  icon: LucideIcon;
  art: 'code' | 'ai' | 'workflow' | 'data' | 'network' | 'cloud';
  title: string;
  description: string;
  technologies: string[];
  status: Maturity;
};

const identityStatus = getCapabilityProof('identity-auth').status;
const dataSecurityStatus = getCapabilityProof('data-security').status;
const deliveryStatus = getCapabilityProof('delivery-platform').status;
const observabilityStatus = getCapabilityProof('observability-baseline').status;
const aiStatus = getCapabilityProof('ai-layer').status;

const statusClass: Record<Maturity, string> = {
  LIVE: 'border-accent/30 text-accent bg-accent/[0.035]',
  PARTIAL: 'border-white/[0.1] text-text-secondary bg-white/[0.02]',
  'IN DEVELOPMENT': 'border-white/[0.08] text-text-dim bg-white/[0.015]',
  ROADMAP: 'border-white/[0.06] text-text-dim bg-transparent',
};

export const AboutSection: React.FC = () => {
  const { locale } = useLanguage();
  const es = locale === 'es';
  const [activeLayer, setActiveLayer] = useState<number | null>(null);

  const copy = es
    ? {
        badge: 'Nosotros · CTG One Technology',
        eyebrow: 'Tecnología aplicada a operaciones reales',
        title: 'Creamos la tecnología detrás de',
        titleHighlight: 'nuestras propias empresas.',
        intro:
          'CTG One Technology es una empresa tecnológica de Cartagena, Colombia. Creamos el software que usan nuestras propias empresas — en hospedaje, gastronomía, salud, bienes raíces y más — y lo probamos primero en nuestra propia operación diaria. Solo decimos que algo está disponible cuando funciona de verdad. Las funciones más avanzadas de inteligencia artificial todavía están en desarrollo.',
        secondary:
          'Construimos desde dentro de los negocios: identificamos necesidades reales, ponemos el software a funcionar en la operación diaria, y convertimos lo que aprendemos en tecnología que pueden usar los demás negocios del ecosistema.',
        stats: [
          [String(OPERATING_BUSINESS_UNIT_COUNT), 'Negocios operativos'],
          ['2024', 'Fundación'],
          ['1', 'Tecnología compartida'],
          [String(offices.length), offices.length === 1 ? 'Sede' : 'Sedes'],
        ],
        capabilitiesBadge: 'Capacidades verificables',
        capabilitiesTitle: 'De la necesidad operativa al',
        capabilitiesHighlight: 'sistema en producción.',
        capabilitiesIntro:
          'Cada bloque indica su madurez. LIVE significa implementación comprobable en el proyecto actual; PARTIAL identifica capacidades existentes pero todavía no consolidadas como plataforma compartida; IN DEVELOPMENT y ROADMAP representan trabajo futuro.',
        modelBadge: 'Modelo operativo',
        modelTitle: 'Construir dentro del negocio cambia',
        modelHighlight: 'cómo desarrollamos tecnología.',
        modelText:
          'Detectamos fricciones operativas, modelamos procesos, construimos una solución, la integramos, desplegamos y medimos. El objetivo es reducir la distancia entre estrategia y software, sin confundir una visión tecnológica con una capacidad que todavía no ha llegado a producción.',
        modelSteps: ['Observar', 'Modelar', 'Construir', 'Integrar', 'Desplegar', 'Medir'],
        stackBadge: 'Arquitectura compartida',
        stackTitle: 'Una base común, con estados de madurez visibles.',
        legendLive: 'implementación comprobable en el proyecto actual.',
        legendPartial: 'existe, pero aún no está consolidada como plataforma compartida.',
        layerNote: 'Capa',
        stackText:
          'Identidad, datos, lógica de negocio y despliegue ya forman parte de la arquitectura productiva. Automatización e integraciones existen de forma parcial. La observabilidad avanzada permanece como una prioridad de profesionalización y no se presenta como una capacidad completa.',
        principle:
          'Nuestra credibilidad tecnológica depende de una regla simple: lo que mostramos como activo debe poder demostrarse en código, infraestructura o producto funcionando.',
        explore: 'Explorar tecnología',
        ecoBadge: 'Ecosistema',
        ecoTitle: 'Las empresas donde',
        ecoHighlight: 'la tecnología se prueba primero.',
        ecoText: 'Cada unidad es un entorno operativo real. La lista se alimenta del registro canónico de unidades del sitio, de modo que se mantiene al día con el resto de ctgone.com.',
        officesBadge: 'Sedes',
        officesMapLabel: 'Mapa de Colombia con las sedes',
        officesTitle: 'Presencia en',
        officesHighlight: 'dos ciudades de Colombia.',
        officesText: 'Sede administrativa en Cartagena y una segunda sede en Floridablanca, Santander. Datos tomados de la configuración oficial de contacto del sitio.',
        hqLabel: 'Sede administrativa',
        officeLabel: 'Sede',
        shown: 'Unidades operativas',
      }
    : {
        badge: 'About · CTG One Technology',
        eyebrow: 'Technology applied to real operations',
        title: 'We create the technology behind',
        titleHighlight: 'our own businesses.',
        intro:
          'CTG One Technology is a technology company based in Cartagena, Colombia. We create the software our own businesses use — across hospitality, food and drink, health, real estate and more — and test it first in our own daily operations. We only call something available once it actually works. Our most advanced AI features are still in development.',
        secondary:
          'We build from inside the businesses: we identify real needs, put software to work in daily operations, and turn what we learn into technology the rest of the ecosystem can use.',
        stats: [
          [String(OPERATING_BUSINESS_UNIT_COUNT), 'Operating businesses'],
          ['2024', 'Founded'],
          ['1', 'Shared technology'],
          [String(offices.length), offices.length === 1 ? 'Office' : 'Offices'],
        ],
        capabilitiesBadge: 'Verifiable capabilities',
        capabilitiesTitle: 'From operating need to',
        capabilitiesHighlight: 'production system.',
        capabilitiesIntro:
          'Every block shows its maturity. LIVE means implementation can be verified in the current project; PARTIAL identifies existing capabilities not yet consolidated as a shared platform; IN DEVELOPMENT and ROADMAP represent future work.',
        modelBadge: 'Operating model',
        modelTitle: 'Building inside the business changes',
        modelHighlight: 'how we develop technology.',
        modelText:
          'We identify operational friction, model processes, build a solution, integrate it, deploy it, and measure it. The goal is to reduce the distance between strategy and software without confusing technology vision with a capability that has not reached production.',
        modelSteps: ['Observe', 'Model', 'Build', 'Integrate', 'Deploy', 'Measure'],
        stackBadge: 'Shared architecture',
        stackTitle: 'A common foundation with visible maturity states.',
        legendLive: 'implementation can be verified in the current project.',
        legendPartial: 'exists, but is not yet consolidated as a shared platform.',
        layerNote: 'Layer',
        stackText:
          'Identity, data, business logic, and deployment are already part of the production architecture. Automation and integrations exist partially. Advanced observability remains a professionalization priority and is not presented as a complete capability.',
        principle:
          'Our technology credibility depends on a simple rule: anything presented as live must be demonstrable in code, infrastructure, or a working product.',
        explore: 'Explore technology',
        ecoBadge: 'Ecosystem',
        ecoTitle: 'The businesses where',
        ecoHighlight: 'technology is tested first.',
        ecoText: 'Each unit is a real operating environment. The list is fed by the site\'s canonical unit registry, so it stays in sync with the rest of ctgone.com.',
        officesBadge: 'Offices',
        officesMapLabel: 'Map of Colombia showing the offices',
        officesTitle: 'Presence in',
        officesHighlight: 'two Colombian cities.',
        officesText: 'Administrative headquarters in Cartagena and a second office in Floridablanca, Santander. Data comes from the site\'s official contact configuration.',
        hqLabel: 'Administrative headquarters',
        officeLabel: 'Office',
        shown: 'Operating units',
      };

  const capabilities: Capability[] = es
    ? [
        {
          icon: Code2,
          art: 'code',
          title: 'Ingeniería de software',
          description: 'Aplicaciones Next.js y React, TypeScript, dashboards, autenticación, Route Handlers, lógica server-side y productos digitales desplegados en producción.',
          technologies: ['Next.js', 'TypeScript', 'React', 'Server-side'],
          status: 'LIVE',
        },
        {
          icon: BrainCircuit,
          art: 'ai',
          title: 'IA aplicada',
          description: 'La visión incluye agentes, RAG, asistencia contextual y automatización basada en modelos. Estas capacidades todavía no constituyen una capa productiva verificable del repositorio.',
          technologies: ['AI Agents', 'RAG', 'LLM Workflows'],
          status: aiStatus,
        },
        {
          icon: Workflow,
          art: 'workflow',
          title: 'Automatización de procesos',
          description: 'Existen flujos server-side, validaciones, triggers de base de datos y lógica de estados; falta consolidarlos en una capa transversal de orquestación y automatización.',
          technologies: ['Workflows', 'DB Triggers', 'Validation'],
          status: 'PARTIAL',
        },
        {
          icon: Database,
          art: 'data',
          title: 'Datos y plataformas transaccionales',
          description: 'PostgreSQL, Supabase Auth, Row Level Security, almacenamiento, ledgers, trazabilidad y estructuras transaccionales soportan funciones reales de la plataforma.',
          technologies: ['PostgreSQL', 'Supabase', 'RLS', 'Ledger'],
          status: dataSecurityStatus,
        },
        {
          icon: Network,
          art: 'network',
          title: 'Integraciones e infraestructura compartida',
          description: 'La aplicación ya comparte autenticación, datos, almacenamiento y componentes; pagos e integraciones externas amplias permanecen condicionados a configuración y despliegue real.',
          technologies: ['Identity', 'Storage', 'APIs', 'Integrations'],
          status: 'PARTIAL',
        },
        {
          icon: Cloud,
          art: 'cloud',
          title: 'Cloud, seguridad y despliegue',
          description: 'GitHub, GitHub Actions, Render, variables de entorno, autorización server-side y controles de acceso forman parte de la operación productiva actual.',
          technologies: ['GitHub', 'Render', 'CI/CD', 'Security'],
          status: deliveryStatus,
        },
      ]
    : [
        {
          icon: Code2,
          art: 'code',
          title: 'Software engineering',
          description: 'Next.js and React applications, TypeScript, dashboards, authentication, Route Handlers, server-side logic, and digital products deployed to production.',
          technologies: ['Next.js', 'TypeScript', 'React', 'Server-side'],
          status: 'LIVE',
        },
        {
          icon: BrainCircuit,
          art: 'ai',
          title: 'Applied AI',
          description: 'The vision includes agents, RAG, contextual assistance, and model-driven automation. These capabilities do not yet constitute a verifiable production layer in the repository.',
          technologies: ['AI Agents', 'RAG', 'LLM Workflows'],
          status: aiStatus,
        },
        {
          icon: Workflow,
          art: 'workflow',
          title: 'Process automation',
          description: 'Server-side flows, validation, database triggers, and state logic exist today; a reusable cross-ecosystem orchestration layer has not yet been consolidated.',
          technologies: ['Workflows', 'DB Triggers', 'Validation'],
          status: 'PARTIAL',
        },
        {
          icon: Database,
          art: 'data',
          title: 'Data and transactional platforms',
          description: 'PostgreSQL, Supabase Auth, Row Level Security, storage, ledgers, traceability, and transactional structures support real platform functions.',
          technologies: ['PostgreSQL', 'Supabase', 'RLS', 'Ledger'],
          status: dataSecurityStatus,
        },
        {
          icon: Network,
          art: 'network',
          title: 'Integrations and shared infrastructure',
          description: 'The application already shares authentication, data, storage, and components; payments and broader external integrations remain dependent on real production configuration.',
          technologies: ['Identity', 'Storage', 'APIs', 'Integrations'],
          status: 'PARTIAL',
        },
        {
          icon: Cloud,
          art: 'cloud',
          title: 'Cloud, security, and deployment',
          description: 'GitHub, GitHub Actions, Render, environment configuration, server-side authorization, and access controls are part of the current production operation.',
          technologies: ['GitHub', 'Render', 'CI/CD', 'Security'],
          status: deliveryStatus,
        },
      ];

  const architecture: Array<{ icon: LucideIcon; label: string; status: Maturity }> = [
    { icon: ShieldCheck, label: es ? 'Identidad y acceso' : 'Identity & access', status: identityStatus },
    { icon: Database, label: es ? 'Datos transaccionales' : 'Transactional data', status: dataSecurityStatus },
    { icon: Cpu, label: es ? 'Lógica de negocio' : 'Business logic', status: 'LIVE' },
    { icon: Workflow, label: es ? 'Automatización' : 'Automation', status: 'PARTIAL' },
    { icon: GitBranch, label: es ? 'Integraciones' : 'Integrations', status: 'PARTIAL' },
    { icon: Activity, label: es ? 'Observabilidad' : 'Observability', status: observabilityStatus },
  ];

  return (
    <section id="about" className="relative overflow-hidden bg-bg-primary">
      <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
        <div className="absolute -top-24 right-[-12%] w-[760px] h-[760px] rounded-full" style={{ background: 'radial-gradient(circle, rgba(212,162,89,0.075) 0%, rgba(212,162,89,0.02) 36%, transparent 68%)' }} />
        <div className="absolute inset-x-0 top-[610px] h-px bg-gradient-to-r from-transparent via-accent/15 to-transparent" />
        <div className="absolute left-[8%] top-[12%] h-[78%] w-px bg-gradient-to-b from-transparent via-white/[0.035] to-transparent" />
        <div className="absolute right-[8%] top-[5%] h-[88%] w-px bg-gradient-to-b from-transparent via-accent/[0.055] to-transparent" />
      </div>

      <div className="relative pt-10 sm:pt-16 md:pt-20 pb-20 sm:pb-28 md:pb-32">
        <Container>
          <div className="grid lg:grid-cols-[1.1fr_0.9fr] gap-10 lg:gap-12 items-center">
            <FadeInSection direction="left">
              <div>
                <Badge variant="accent" className="mb-7">{copy.badge}</Badge>
                <div className="flex items-center gap-3 mb-5">
                  <span className="w-8 h-px bg-accent/60" />
                  <span className="text-[11px] sm:text-xs uppercase tracking-[0.18em] text-text-dim">{copy.eyebrow}</span>
                </div>
                <h1 className="font-outfit font-semibold text-4xl sm:text-5xl md:text-6xl xl:text-[4.2rem] leading-[1.03] tracking-[-0.04em] max-w-3xl mb-8">
                  <span className="text-white">{copy.title}</span>{' '}
                  <span className="text-accent">{copy.titleHighlight}</span>
                </h1>
                <p className="text-sm sm:text-base text-text-secondary leading-relaxed mb-5 max-w-2xl">{copy.intro}</p>
                <p className="text-xs sm:text-sm text-text-muted leading-relaxed max-w-2xl">{copy.secondary}</p>
              </div>
            </FadeInSection>

            <FadeInSection direction="right" delay={0.12}>
              <HeroPlatformIllustration className="w-full max-w-[520px] mx-auto drop-shadow-[0_0_60px_rgba(212,162,89,0.18)]" />
            </FadeInSection>
          </div>

          <FadeInSection delay={0.18}>
            <div className="grid grid-cols-2 lg:grid-cols-4 border-y border-white/[0.055] mt-12">
              {copy.stats.map(([value, label], index) => (
                <div key={label} className={`relative py-7 sm:py-9 px-4 sm:px-7 ${index > 0 ? 'border-l border-white/[0.045]' : ''}`}>
                  <span className="absolute top-3 right-3 text-[8px] tracking-[0.2em] text-accent/35" aria-hidden="true">0{index + 1}</span>
                  <div className="text-2xl sm:text-3xl font-outfit font-medium text-white tracking-tight mb-1.5">{value}</div>
                  <div className="text-[11px] sm:text-xs uppercase tracking-[0.12em] text-text-dim">{label}</div>
                </div>
              ))}
            </div>
          </FadeInSection>
        </Container>
      </div>

      <div className="relative py-20 sm:py-28 md:py-36 bg-bg-secondary border-y border-white/[0.035]">
        <Container>
          <FadeInSection>
            <div className="max-w-3xl mb-12 sm:mb-16">
              <Badge variant="accent" className="mb-6">{copy.capabilitiesBadge}</Badge>
              <h2 className="font-outfit font-semibold text-3xl sm:text-4xl md:text-5xl tracking-[-0.035em] leading-[1.05] mb-6">
                <span className="text-white">{copy.capabilitiesTitle}</span>{' '}
                <span className="text-accent">{copy.capabilitiesHighlight}</span>
              </h2>
              <p className="text-sm sm:text-base text-text-muted leading-relaxed max-w-2xl">{copy.capabilitiesIntro}</p>
            </div>
          </FadeInSection>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 border border-white/[0.05] rounded-2xl overflow-hidden bg-white/[0.008]">
            {capabilities.map((capability, index) => {
              const Icon = capability.icon;
              return (
                <FadeInSection key={capability.title} delay={0.04 + index * 0.05}>
                  <div className="group relative h-full min-h-[460px] p-7 sm:p-8 border-b border-r border-white/[0.045] hover:bg-accent/[0.025] transition-colors duration-500 overflow-hidden">
                    <div className="absolute top-0 right-0 w-28 h-28 rounded-full translate-x-1/2 -translate-y-1/2 border border-accent/[0.08] group-hover:scale-125 transition-transform duration-700" />
                    <div className="relative mb-6 h-40 rounded-xl border border-white/[0.05] bg-gradient-to-br from-accent/[0.07] via-transparent to-black/30 overflow-hidden transition-transform duration-500 group-hover:-translate-y-0.5">
                      <div className="absolute inset-0 opacity-[0.35]" style={{ backgroundImage: 'radial-gradient(rgba(255,255,255,0.09) 1px, transparent 1px)', backgroundSize: '14px 14px' }} />
                      <CapabilityArt kind={capability.art} className="relative h-full w-full p-2" />
                    </div>
                    <div className="flex items-start justify-between gap-3 mb-5">
                      <span className="w-12 h-12 rounded-2xl border border-accent/30 bg-gradient-to-br from-accent/[0.14] to-accent/[0.02] flex items-center justify-center text-accent shadow-[0_0_28px_rgba(212,162,89,0.12)]">
                        <Icon size={22} strokeWidth={1.4} />
                      </span>
                      <span className={`text-[11px] uppercase tracking-[0.12em] px-2.5 py-1.5 rounded-full border ${statusClass[capability.status]}`}>{capability.status}</span>
                    </div>
                    <h3 className="text-lg sm:text-xl font-outfit font-medium text-white mb-3 tracking-tight">{capability.title}</h3>
                    <p className="text-xs sm:text-sm text-text-muted leading-relaxed mb-7">{capability.description}</p>
                    <div className="flex flex-wrap gap-2">
                      {capability.technologies.map((technology) => (
                        <span key={technology} className="text-[11px] uppercase tracking-[0.08em] px-2.5 py-1.5 rounded-full border border-white/[0.06] text-text-dim bg-black/20">{technology}</span>
                      ))}
                    </div>
                  </div>
                </FadeInSection>
              );
            })}
          </div>
        </Container>
      </div>

      <div className="relative py-20 sm:py-28 md:py-36">
        <Container>
          <div className="grid lg:grid-cols-2 gap-12 lg:gap-20 items-center">
            <FadeInSection direction="left">
              <div>
                <Badge variant="accent" className="mb-6">{copy.modelBadge}</Badge>
                <h2 className="font-outfit font-semibold text-3xl sm:text-4xl md:text-5xl tracking-[-0.035em] leading-[1.05] mb-6">
                  <span className="text-white">{copy.modelTitle}</span>{' '}
                  <span className="text-accent">{copy.modelHighlight}</span>
                </h2>
                <p className="text-sm sm:text-base text-text-muted leading-relaxed max-w-xl">{copy.modelText}</p>
              </div>
            </FadeInSection>

            <FadeInSection direction="right" delay={0.12}>
              <div className="relative aspect-square max-w-[500px] mx-auto flex items-center justify-center">
                <OperatingLoop className="absolute inset-0 h-full w-full" />
                <div className="relative w-28 h-28 rounded-full border border-accent/30 bg-black/60 flex flex-col items-center justify-center shadow-[0_0_90px_rgba(212,162,89,0.12)]">
                  <Layers3 className="text-accent mb-2" size={24} strokeWidth={1.3} />
                  <span className="text-[11px] uppercase tracking-[0.12em] text-text-dim text-center px-3">CTG One Core</span>
                </div>
                {copy.modelSteps.map((step, index) => {
                  const angle = (index / copy.modelSteps.length) * Math.PI * 2 - Math.PI / 2;
                  const x = 50 + 42 * Math.cos(angle);
                  const y = 50 + 42 * Math.sin(angle);
                  return (
                    <div key={step} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${x}%`, top: `${y}%` }}>
                      <div className="min-w-[78px] sm:min-w-[92px] text-center px-3 py-2 rounded-full border border-accent/20 bg-bg-primary/95 backdrop-blur-sm shadow-[0_0_24px_rgba(212,162,89,0.08)]">
                        <span className="block text-[9px] text-accent/70 tracking-[0.2em]">0{index + 1}</span>
                        <span className="text-[11px] uppercase tracking-[0.1em] text-text-muted">{step}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </FadeInSection>
          </div>
        </Container>
      </div>

      <div className="relative py-20 sm:py-28 md:py-32 border-t border-white/[0.035]">
        <Container>
          <FadeInSection>
            <div className="max-w-3xl mb-12">
              <Badge variant="accent" className="mb-6">{copy.ecoBadge}</Badge>
              <h2 className="font-outfit font-semibold text-3xl sm:text-4xl md:text-5xl tracking-[-0.035em] leading-[1.05] mb-6">
                <span className="text-white">{copy.ecoTitle}</span>{' '}
                <span className="text-accent">{copy.ecoHighlight}</span>
              </h2>
              <p className="text-sm sm:text-base text-text-muted leading-relaxed max-w-2xl">{copy.ecoText}</p>
            </div>
          </FadeInSection>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {OPERATING_BUSINESS_UNITS.map((unit, index) => (
              <FadeInSection key={unit.id} delay={0.03 + index * 0.03}>
                <div className="group relative h-full flex items-center gap-4 rounded-2xl border border-white/[0.06] bg-white/[0.012] p-5 overflow-hidden hover:border-accent/25 transition-colors duration-500">
                  <span className="absolute -right-8 -top-8 w-24 h-24 rounded-full blur-2xl opacity-20 group-hover:opacity-40 transition-opacity" style={{ background: unit.color }} aria-hidden="true" />
                  <span className="relative w-12 h-12 shrink-0 rounded-2xl border flex items-center justify-center" style={{ borderColor: `${unit.color}55`, background: `${unit.color}14`, color: unit.color }}>
                    <Building2 size={20} strokeWidth={1.4} />
                  </span>
                  <span className="relative text-sm sm:text-base font-outfit text-white leading-snug">{unit.name}</span>
                </div>
              </FadeInSection>
            ))}
          </div>
        </Container>
      </div>

      <div className="relative py-20 sm:py-28 md:py-32 bg-bg-secondary border-t border-white/[0.035]">
        <Container>
          <div className="grid lg:grid-cols-[0.9fr_1.1fr] gap-12 lg:gap-16 items-center">
            <FadeInSection direction="left">
              <div>
                <Badge variant="accent" className="mb-6">{copy.officesBadge}</Badge>
                <h2 className="font-outfit font-semibold text-3xl sm:text-4xl md:text-5xl tracking-[-0.035em] leading-[1.05] mb-6">
                  <span className="text-white">{copy.officesTitle}</span>{' '}
                  <span className="text-accent">{copy.officesHighlight}</span>
                </h2>
                <p className="text-sm sm:text-base text-text-muted leading-relaxed mb-8">{copy.officesText}</p>
                <div className="grid sm:grid-cols-2 gap-4">
                  {offices.map((office) => (
                    <div key={office.city} className="rounded-2xl border border-white/[0.06] bg-black/20 p-5">
                      <div className="flex items-center gap-2 mb-3 text-accent">
                        <MapPin size={16} strokeWidth={1.5} />
                        <span className="text-[11px] uppercase tracking-[0.14em]">{office === HQ ? copy.hqLabel : copy.officeLabel}</span>
                      </div>
                      <div className="font-outfit text-xl text-white">{office.city}</div>
                      <div className="text-xs text-text-dim mt-1">{office.department}</div>
                      <div className="text-xs text-text-muted mt-3 leading-relaxed">{office.address}</div>
                    </div>
                  ))}
                </div>
              </div>
            </FadeInSection>
            <FadeInSection direction="right" delay={0.12}>
              <OfficesLink count={offices.length} cities={[offices[0].city, offices[1].city]} ariaLabel={`${copy.officesMapLabel}: ${offices.map((o) => `${o.city}, ${o.department}`).join('; ')}`} className="w-full max-h-[640px] rounded-3xl border border-white/[0.05] bg-gradient-to-br from-accent/[0.05] to-transparent" />
            </FadeInSection>
          </div>
        </Container>
      </div>

      <div className="relative py-20 sm:py-28 md:py-32 border-t border-white/[0.035]">
        <Container>
          <div className="grid lg:grid-cols-[0.9fr_1.1fr] gap-12 lg:gap-20 items-start">
            <FadeInSection direction="left">
              <div>
                <Badge variant="accent" className="mb-6">{copy.stackBadge}</Badge>
                <h2 className="font-outfit font-semibold text-3xl sm:text-4xl md:text-[2.8rem] tracking-[-0.035em] leading-[1.07] text-white mb-6">{copy.stackTitle}</h2>
                <p className="text-sm sm:text-base text-text-muted leading-relaxed mb-8">{copy.stackText}</p>
                <ArchitectureStack
                  className="w-full max-w-[340px] mb-4"
                  layers={architecture}
                  activeIndex={activeLayer}
                  onActivate={setActiveLayer}
                  baseLabel={es ? 'Base común' : 'Common base'}
                  title={es ? 'Capas de la arquitectura compartida, numeradas desde la base' : 'Shared architecture layers, numbered from the base'}
                />
                <ul className="mb-6 space-y-2 text-xs text-text-muted" aria-label={es ? 'Leyenda de madurez' : 'Maturity legend'}>
                  <li className="flex items-start gap-2"><span className="mt-0.5 h-3 w-5 shrink-0 skew-x-[-30deg] border border-accent bg-accent/25" aria-hidden="true" /><span><strong className="text-accent font-medium">LIVE</strong> · {copy.legendLive}</span></li>
                  <li className="flex items-start gap-2"><span className="mt-0.5 h-3 w-5 shrink-0 skew-x-[-30deg] border border-dashed border-white/40 bg-white/[0.04]" aria-hidden="true" /><span><strong className="text-text-secondary font-medium">PARTIAL</strong> · {copy.legendPartial}</span></li>
                </ul>
                <Link href="/services" className="inline-flex min-h-11 items-center gap-2 text-xs uppercase tracking-[0.12em] text-accent hover:text-white transition-colors">
                  {copy.explore}
                  <ArrowUpRight size={14} />
                </Link>
              </div>
            </FadeInSection>

            <ol className="flex flex-col-reverse gap-px rounded-xl overflow-hidden border border-white/[0.045] bg-white/[0.04]">
              {architecture.map(({ icon: Icon, label, status }, index) => {
                const live = status === 'LIVE';
                const active = activeLayer === index;
                return (
                  <li key={label}>
                    <FadeInSection delay={0.05 + (architecture.length - 1 - index) * 0.05}>
                      <div
                        onMouseEnter={() => setActiveLayer(index)}
                        onMouseLeave={() => setActiveLayer(null)}
                        className={`group flex items-center gap-4 p-4 sm:p-5 min-h-[84px] border-l-2 transition-colors duration-500 ${live ? 'border-accent' : 'border-white/20 border-dashed'} ${active ? 'bg-accent/[0.06]' : 'bg-bg-primary hover:bg-accent/[0.025]'}`}
                      >
                        <span className={`w-8 h-8 shrink-0 rounded-full border flex items-center justify-center text-xs font-outfit ${live ? 'border-accent/60 text-accent bg-accent/10' : 'border-white/25 text-text-secondary'}`} aria-label={`${copy.layerNote} ${index + 1}`}>{index + 1}</span>
                        <span className="w-10 h-10 shrink-0 rounded-xl border border-accent/25 bg-gradient-to-br from-accent/[0.14] to-transparent flex items-center justify-center shadow-[0_0_22px_rgba(212,162,89,0.1)]">
                          <Icon size={20} className="text-accent" strokeWidth={1.4} />
                        </span>
                        <span className="flex-1 text-sm text-white font-outfit">{label}</span>
                        <span className={`text-[11px] uppercase tracking-[0.1em] px-2 py-1 rounded-full border ${statusClass[status]}`}>{status}</span>
                      </div>
                    </FadeInSection>
                  </li>
                );
              })}
            </ol>
          </div>

          <FadeInSection delay={0.22}>
            <div className="mt-20 sm:mt-24 border-l border-accent/40 pl-6 sm:pl-8 max-w-4xl">
              <p className="font-outfit text-xl sm:text-2xl md:text-3xl leading-relaxed tracking-[-0.02em] text-white/90">{copy.principle}</p>
            </div>
          </FadeInSection>
        </Container>
      </div>
    </section>
  );
};