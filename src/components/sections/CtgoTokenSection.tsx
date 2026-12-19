'use client';

import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import styles from './CtgoTokenSection.module.css';
import {
  ArrowRight,
  Box,
  Check,
  CircleDashed,
  Coins,
  Database,
  FileText,
  Network,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { Container } from '@/components/ui';
import { FadeInSection } from '@/components/ui/FadeInSection';
import { useLanguage } from '@/contexts/LanguageContext';

const GOLD = '#d4a259';

type ArtworkName = 'network' | 'utility' | 'valuation' | 'security' | 'infrastructure' | 'documents';

function CardArtwork({ name }: { name: ArtworkName }) {
  return (
    <div className={styles.artwork} aria-hidden="true">
      <Image
        src={'/images/token/cards/' + name + '.webp'}
        alt=""
        fill
        unoptimized
        sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
        className={styles.artImage}
      />
      <span className={styles.artScan} />
    </div>
  );
}

export const CtgoTokenSection: React.FC = () => {
  const { locale } = useLanguage();
  const es = locale === 'es';

  const copy = es
    ? {
        eyebrow: 'CTGO · EN CONSOLIDACIÓN',
        title: 'CTGO',
        subtitle: 'Un token real, todavía en consolidación.',
        intro:
          'CTGO es la capa de utilidad cripto del ecosistema CTG One. El contrato productivo ya está desplegado y verificado en Polygon PoS; la fase actual fortalece liquidez, gobierno, datos de mercado e indexación externa.',
        explore: 'Explorar el ecosistema',
        docs: 'Ver transparencia',
        noticeTitle: 'Este token está en consolidación.',
        noticeText:
          'El contrato y su implementación están verificados. La liquidez, la indexación de precio, la revisión de seguridad y la documentación de mercado siguen en consolidación.',
        glance: 'CTGO EN UN VISTAZO',
        glanceNote: 'Estado real. Sin hype.',
        facts: [
          { label: 'Blockchain', value: 'Polygon PoS', detail: 'Mainnet', icon: Network },
          { label: 'Chain ID', value: '137', detail: 'Polygon', icon: Box },
          { label: 'Símbolo', value: 'CTG', detail: 'CTGO', icon: Coins },
          { label: 'Decimales', value: '18', detail: 'ERC-20', icon: Database },
          { label: 'Oferta total', value: '15.98 B CTG', detail: 'On-chain', icon: Wallet },
        ],
        networkEyebrow: 'DÓNDE VIVE CTGO',
        networkTitle: 'En Polygon. Construido para escalar.',
        networkText:
          'CTGO está desplegado sobre Polygon PoS. Contrato canónico: 0xe4200d6beD0DB8E720Cbb840c572182676515132. La valoración fiat no se fija en el código: debe provenir de una fuente de mercado verificable.',
        utilityEyebrow: 'POR QUÉ EXISTE CTGO',
        utilityTitle: 'Utilidad en el centro del ecosistema.',
        utilityText:
          'CTGO está diseñado para habilitar casos de uso reales dentro de CTG One. Las integraciones se activan por fases y no todas están disponibles hoy.',
        utilityNodes: ['Pagos', 'CTG Rewards', 'Trazabilidad', 'Reservas y experiencias'],
        live: 'ACTIVO / PARCIAL',
        roadmapLegend: 'ROADMAP',
        future: 'FUTURO',
        valueEyebrow: 'BALANCE DEL TOKEN ≠ VALOR FIAT',
        valueTitle: 'Por qué puedes no ver todavía un valor en USD.',
        valueText:
          'El balance que muestra tu wallet puede ser real aunque la valoración fiat no aparezca. Son capas distintas.',
        walletOwns: 'Tu wallet posee',
        tokenBalance: 'BALANCE CTG',
        onChain: 'On-chain',
        fiatValue: 'VALOR FIAT',
        external: 'Factores externos',
        factors: ['Liquidez', 'Mercado DEX', 'Metadata del token', 'Indexadores', 'Proveedores de precio'],
        roadmapEyebrow: 'ROADMAP DE CONSOLIDACIÓN',
        roadmapIntro: 'El camino hacia transparencia completa y una eventual disponibilidad pública responsable.',
        phases: [
          {
            label: 'Despliegue del contrato',
            status: 'Completada',
            description: 'El contrato de CTGO está desplegado en Polygon PoS.',
            done: true,
            inProgress: false,
          },
          {
            label: 'Verificación del contrato',
            status: 'Completada',
            description: 'Proxy canónico e implementación productiva verificados en Polygon PoS.',
            done: true,
            inProgress: false,
          },
          {
            label: 'Liquidez + datos de mercado',
            status: 'En curso',
            description: 'Consolidación de liquidez, fuente de precio verificable y metadata/indexación externa.',
            done: false,
            inProgress: true,
          },
          {
            label: 'Exposición pública ampliada',
            status: 'Condicionada',
            description: 'Solo después de controles de gobierno, seguridad, liquidez, cumplimiento e indexación.',
            done: false,
            inProgress: false,
          },
        ],
        trustTitle: 'No aceleramos la confianza.',
        trustText: 'Cada fase se ejecuta con precisión, seguridad y transparencia.',
        transparencyEyebrow: 'TRANSPARENCIA ANTES QUE PROMOCIÓN',
        transparencyTitle: 'Seguridad y transparencia primero.',
        transparencyText:
          'La confianza se construye con información abierta, código verificable, documentación técnica y revisiones independientes.',
        infrastructureEyebrow: 'INFRAESTRUCTURA DE MERCADO',
        infrastructureTitle: 'Construyendo la capa de mercado.',
        infrastructureText:
          'Liquidez, metadata, indexación y proveedores de datos deben alinearse antes de una experiencia consistente en wallets y exploradores.',
        resourcesEyebrow: 'DOCUMENTACIÓN Y RECURSOS',
        resourcesTitle: 'El contrato canónico ya es público y verificable.',
        resourcesText:
          'La dirección canónica y el estado productivo ya son públicos. Auditorías, política de mercado, liquidez e indexación se ampliarán con evidencia verificable.',
        approach: 'Nuestro enfoque',
        pipeline: 'Ver el pipeline',
        resources: 'Ver fases',
        ctaTitle: 'Sé parte de una economía de utilidad real.',
        ctaText: 'CTG One está construyendo infraestructura tecnológica para casos de uso reales. CTGO forma parte de esa arquitectura.',
        ctaButton: 'Explorar CTG One',
      }
    : {
        eyebrow: 'CTGO · UNDER CONSOLIDATION',
        title: 'CTGO',
        subtitle: 'A real token, still under consolidation.',
        intro:
          'CTGO is the crypto utility layer of the CTG One ecosystem. The production contract is already deployed and verified on Polygon PoS; the current phase strengthens liquidity, governance, market data, and external indexing.',
        explore: 'Explore the ecosystem',
        docs: 'View transparency',
        noticeTitle: 'This token is under consolidation.',
        noticeText:
          'The contract and production implementation are verified. Liquidity, price indexing, security review, and market documentation remain under consolidation.',
        glance: 'CTGO AT A GLANCE',
        glanceNote: 'Real status. No hype.',
        facts: [
          { label: 'Blockchain', value: 'Polygon PoS', detail: 'Mainnet', icon: Network },
          { label: 'Chain ID', value: '137', detail: 'Polygon', icon: Box },
          { label: 'Symbol', value: 'CTG', detail: 'CTGO', icon: Coins },
          { label: 'Decimals', value: '18', detail: 'ERC-20', icon: Database },
          { label: 'Total supply', value: '15.98 B CTG', detail: 'On-chain', icon: Wallet },
        ],
        networkEyebrow: 'WHERE CTGO LIVES',
        networkTitle: 'On Polygon. Built for scale.',
        networkText:
          'CTGO is deployed on Polygon PoS. Canonical contract: 0xe4200d6beD0DB8E720Cbb840c572182676515132. Fiat valuation is not fixed in code and must come from a verifiable market source.',
        utilityEyebrow: 'WHY CTGO EXISTS',
        utilityTitle: 'Utility at the core of the ecosystem.',
        utilityText:
          'CTGO is designed to enable real use cases across CTG One. Integrations are activated in phases and are not all available today.',
        utilityNodes: ['Payments', 'CTG Rewards', 'Traceability', 'Booking & experiences'],
        live: 'LIVE / PARTIAL',
        roadmapLegend: 'ROADMAP',
        future: 'FUTURE',
        valueEyebrow: 'TOKEN BALANCE ≠ FIAT VALUATION',
        valueTitle: 'Why you may not see a USD value yet.',
        valueText:
          'The token balance shown by your wallet can be real even when fiat valuation is unavailable. They are separate layers.',
        walletOwns: 'Your wallet owns',
        tokenBalance: 'CTG BALANCE',
        onChain: 'On-chain',
        fiatValue: 'FIAT VALUE',
        external: 'External factors',
        factors: ['Liquidity', 'DEX market', 'Token metadata', 'Indexers', 'Price providers'],
        roadmapEyebrow: 'CONSOLIDATION ROADMAP',
        roadmapIntro: 'The path toward full transparency and a responsible eventual public availability.',
        phases: [
          {
            label: 'Contract deployment',
            status: 'Completed',
            description: 'The CTGO contract is deployed on Polygon PoS.',
            done: true,
            inProgress: false,
          },
          {
            label: 'Contract verification',
            status: 'Completed',
            description: 'Canonical proxy and production implementation verified on Polygon PoS.',
            done: true,
            inProgress: false,
          },
          {
            label: 'Liquidity + market data',
            status: 'In progress',
            description: 'Consolidating liquidity, a verifiable price source, and external metadata/indexing.',
            done: false,
            inProgress: true,
          },
          {
            label: 'Broader public exposure',
            status: 'Conditional',
            description: 'Only after governance, security, liquidity, compliance, and indexing controls are completed.',
            done: false,
            inProgress: false,
          },
        ],
        trustTitle: "We don't rush trust.",
        trustText: 'Every phase is executed with precision, security, and transparency.',
        transparencyEyebrow: 'TRANSPARENCY BEFORE PROMOTION',
        transparencyTitle: 'Security & transparency come first.',
        transparencyText:
          'Trust is built through open information, verifiable code, technical documentation, and independent review.',
        infrastructureEyebrow: 'MARKET INFRASTRUCTURE',
        infrastructureTitle: 'Building the market layer.',
        infrastructureText:
          'Liquidity, metadata, indexing, and data providers must align before wallets and explorers can offer a consistent experience.',
        resourcesEyebrow: 'DOCUMENTATION & RESOURCES',
        resourcesTitle: 'The canonical contract is already public and verifiable.',
        resourcesText:
          'The canonical address and production status are already public. Audits, market policy, liquidity, and indexing evidence will expand as consolidation progresses.',
        approach: 'Our approach',
        pipeline: 'See the pipeline',
        resources: 'View phases',
        ctaTitle: 'Be part of the real utility economy.',
        ctaText: 'CTG One is building technology infrastructure for real use cases. CTGO is part of that architecture.',
        ctaButton: 'Explore CTG One',
      };

  return (
    <section id="ctgotoken" className="relative overflow-hidden bg-[#020406] pb-20 sm:pb-28 lg:pb-32">
      <div
        className="pointer-events-none absolute inset-0 opacity-45"
        aria-hidden="true"
        style={{
          backgroundImage:
            'linear-gradient(rgba(212,162,89,0.035) 1px, transparent 1px), linear-gradient(90deg, rgba(212,162,89,0.035) 1px, transparent 1px)',
          backgroundSize: '44px 44px',
          maskImage: 'linear-gradient(to bottom, black 0%, transparent 62%)',
        }}
      />
      <div className="pointer-events-none absolute left-[-18rem] top-[-12rem] h-[42rem] w-[42rem] rounded-full bg-[#d4a259]/[0.045] blur-3xl" aria-hidden="true" />
      <div className="pointer-events-none absolute right-[-14rem] top-[6rem] h-[36rem] w-[36rem] rounded-full bg-[#8247e5]/[0.06] blur-3xl" aria-hidden="true" />

      <Container className="relative z-10">
        <div className="grid min-h-[680px] items-center gap-12 py-10 sm:py-14 lg:grid-cols-[0.92fr_1.08fr] lg:gap-8 lg:py-16">
          <FadeInSection direction="left">
            <div className="max-w-[620px]">
              <span className="mb-6 inline-flex items-center rounded-full border border-[#d4a259]/25 bg-[#d4a259]/[0.055] px-4 py-2 text-[9px] font-medium uppercase tracking-[0.18em] text-[#efc875] sm:text-[10px]">
                {copy.eyebrow}
              </span>

              <h1 className="font-outfit text-[4.8rem] font-semibold leading-[0.88] tracking-[-0.065em] text-transparent sm:text-[6.4rem] lg:text-[7.2rem] bg-gradient-to-br from-[#f8df9f] via-[#d4a259] to-[#8d6125] bg-clip-text">
                {copy.title}
              </h1>
              <h2 className="mt-5 max-w-xl font-outfit text-3xl font-medium leading-[1.04] tracking-[-0.035em] text-white sm:text-4xl lg:text-[2.7rem]">
                {copy.subtitle}
              </h2>
              <p className="mt-6 max-w-xl text-sm leading-7 text-white/58 sm:text-[15px]">{copy.intro}</p>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Link
                  href="/ecosystem"
                  className="inline-flex min-h-12 items-center justify-center gap-3 rounded-lg bg-gradient-to-r from-[#e6b75e] to-[#c99035] px-5 text-xs font-semibold text-[#080604] shadow-[0_12px_32px_rgba(212,162,89,0.12)] transition-transform duration-300 hover:-translate-y-0.5"
                >
                  {copy.explore}
                  <ArrowRight size={15} />
                </Link>
                <a
                  href="#transparency"
                  className="inline-flex min-h-12 items-center justify-center gap-3 rounded-lg border border-white/10 bg-white/[0.018] px-5 text-xs font-medium text-white/78 transition-colors hover:border-[#d4a259]/30 hover:text-white"
                >
                  {copy.docs}
                  <FileText size={14} />
                </a>
              </div>

              <div className="mt-6 flex max-w-xl items-start gap-4 rounded-xl border border-[#d4a259]/20 bg-black/30 p-4 sm:p-5">
                <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#d4a259]/25 text-[#e8b85b]">
                  <ShieldCheck size={17} strokeWidth={1.5} />
                </div>
                <div>
                  <p className="text-xs font-medium text-white/88">{copy.noticeTitle}</p>
                  <p className="mt-1 text-[11px] leading-5 text-white/45">{copy.noticeText}</p>
                </div>
              </div>
            </div>
          </FadeInSection>

          <FadeInSection direction="right" delay={0.08}>
            <div className="relative mx-auto flex w-full max-w-[650px] items-center justify-center py-8 lg:min-h-[590px]">
              <div className="absolute inset-x-[7%] bottom-[8%] top-[18%] rounded-[50%] bg-[#d4a259]/[0.045] blur-3xl" aria-hidden="true" />
              <div
                className="absolute inset-x-[2%] bottom-[5%] h-[56%] opacity-60"
                aria-hidden="true"
                style={{
                  backgroundImage:
                    'linear-gradient(rgba(212,162,89,0.14) 1px, transparent 1px), linear-gradient(90deg, rgba(212,162,89,0.14) 1px, transparent 1px)',
                  backgroundSize: '34px 34px',
                  transform: 'perspective(500px) rotateX(64deg)',
                  transformOrigin: 'center bottom',
                  maskImage: 'radial-gradient(ellipse at center, black 20%, transparent 72%)',
                }}
              />

              <div className="absolute left-[5%] top-[16%] hidden text-[10px] leading-5 tracking-[0.12em] text-[#d4a259]/35 sm:block" aria-hidden="true">
                10.3910° N<br />75.4794° W
              </div>

              <div className="relative aspect-square w-full max-w-[650px]">
                <Image
                  src="/images/token/ctgo-original-hd.webp"
                  alt="Moneda CTG One con la mariamulata y la inscripción Polygon Ecosystem"
                  fill
                  priority
                  unoptimized
                  sizes="(min-width: 1024px) 50vw, 100vw"
                  className="object-contain"
                />
              </div>
            </div>
          </FadeInSection>
        </div>


        <section className={styles.overview} aria-label={copy.glance}>
          <div className={styles.sectionHeading}>
            <div>
              <p className={styles.eyebrow}>{copy.glance}</p>
              <p className={styles.subtle}>{copy.glanceNote}</p>
            </div>
          </div>
          <div className={styles.facts}>
            {copy.facts.map(({ label, value, detail, icon: Icon }, index) => (
              <article key={label} className={styles.fact}>
                <div className={styles.factTop}>
                  <span className={styles.icon}><Icon size={20} strokeWidth={1.6} aria-hidden="true" /></span>
                  <span className={styles.index} aria-hidden="true">0{index + 1}</span>
                </div>
                <p className={styles.label}>{label}</p>
                <p className={styles.factValue}>{value}</p>
                <p className={styles.detail}>{detail}</p>
              </article>
            ))}
          </div>
        </section>

        <section id="utility" className={styles.section} aria-label={es ? 'Red y utilidad' : 'Network and utility'}>
          <div className={styles.featureGrid}>
            <article className={styles.feature}>
              <CardArtwork name="network" />
              <div className={styles.featureBody}>
                <p className={styles.eyebrow}>{copy.networkEyebrow}</p>
                <h3 className={styles.title}>{copy.networkTitle}</h3>
                <p className={styles.body}>{copy.networkText}</p>
                <a className={styles.action} href="https://polygonscan.com/address/0xe4200d6beD0DB8E720Cbb840c572182676515132" target="_blank" rel="noreferrer" aria-label={es ? "Consultar contrato en PolygonScan (abre en otra pestaña)" : "View contract on PolygonScan (opens in a new tab)"}>
                  {es ? 'Consultar contrato en PolygonScan' : 'View contract on PolygonScan'} <ArrowRight size={16} aria-hidden="true" />
                </a>
              </div>
            </article>
            <article className={styles.feature}>
              <CardArtwork name="utility" />
              <div className={styles.featureBody}>
                <p className={styles.eyebrow}>{copy.utilityEyebrow}</p>
                <h3 className={styles.title}>{copy.utilityTitle}</h3>
                <p className={styles.body}>{copy.utilityText}</p>
                <div className={styles.utilityNodes}>
                  {copy.utilityNodes.map((node, index) => {
                    const Icon = [Wallet, Coins, Network, Box][index];
                    return <div className={styles.node} key={node}><Icon size={19} strokeWidth={1.5} aria-hidden="true" /><span>{node}</span></div>;
                  })}
                </div>
                <div className={styles.legend}>
                  <span><i className={styles.legendLive} />{copy.live}</span>
                  <span><i className={styles.legendRoadmap} />{copy.roadmapLegend}</span>
                  <span><i />{copy.future}</span>
                </div>
              </div>
            </article>
            <article className={styles.feature}>
              <CardArtwork name="valuation" />
              <div className={styles.featureBody}>
                <p className={styles.eyebrow}>{copy.valueEyebrow}</p>
                <h3 className={styles.title}>{copy.valueTitle}</h3>
                <p className={styles.body}>{copy.valueText}</p>
                <div className={styles.balance}>
                  <span className={styles.label}>{copy.walletOwns}</span>
                  <strong>10,000 CTG</strong>
                </div>
                <div className={styles.compare}>
                  <div><Check size={17} aria-hidden="true" /><strong>{copy.tokenBalance}</strong><span>{copy.onChain}</span></div>
                  <div><CircleDashed size={17} aria-hidden="true" /><strong>{copy.fiatValue}</strong><span>{copy.external}</span></div>
                </div>
                <ul className={styles.chips}>
                  {copy.factors.map(factor => <li key={factor}>{factor}</li>)}
                </ul>
              </div>
            </article>
          </div>
        </section>

        <section id="consolidation" className={styles.section}>
          <div className={styles.sectionHeading}>
            <div><p className={styles.eyebrow}>{copy.roadmapEyebrow}</p><h2 className={styles.title}>{es ? 'Ruta de consolidación' : 'Consolidation roadmap'}</h2>
            <p className={styles.subtle}>{copy.roadmapIntro}</p></div>
          </div>
          <div className={styles.timeline}>
            {copy.phases.map((phase, index) => (
              <article key={phase.label} className={[styles.phase, phase.done ? styles.done : phase.inProgress ? styles.current : ''].join(' ')}>
                <div className={styles.factTop}>
                  <span className={styles.phaseNumber}>0{index + 1}</span>
                  {phase.done ? <Check size={18} aria-hidden="true" /> : <CircleDashed size={18} aria-hidden="true" />}
                </div>
                <h3>{phase.label}</h3>
                <span className={styles.status}>{phase.status}</span>
                <p className={styles.body}>{phase.description}</p>
              </article>
            ))}
          </div>
          <aside className={styles.trust}><ShieldCheck size={24} aria-hidden="true" /><div><strong>{copy.trustTitle}</strong><p>{copy.trustText}</p></div></aside>
        </section>

        <section id="transparency" className={styles.section}>
          <div className={styles.sectionHeading}>
            <div><p className={styles.eyebrow}>{es ? 'RECURSOS CTGO' : 'CTGO RESOURCES'}</p>
              <h2 className={styles.title}>{es ? 'Transparencia y documentación' : 'Transparency and documentation'}</h2></div>
          </div>
          <div className={styles.resourceGrid}>
            {[
              { art: 'security' as const, icon: ShieldCheck, eyebrow: copy.transparencyEyebrow, title: copy.transparencyTitle, body: copy.transparencyText, link: copy.approach, href: '#consolidation' },
              { art: 'infrastructure' as const, icon: Database, eyebrow: copy.infrastructureEyebrow, title: copy.infrastructureTitle, body: copy.infrastructureText, link: copy.pipeline, href: '#utility' },
              { art: 'documents' as const, icon: FileText, eyebrow: copy.resourcesEyebrow, title: copy.resourcesTitle, body: copy.resourcesText, link: copy.resources, href: '#consolidation' },
            ].map(({ art, icon: Icon, eyebrow, title, body, link, href }) => (
              <article className={styles.resource} key={eyebrow}>
                <CardArtwork name={art} />
                <div className={styles.resourceBody}>
                <span className={styles.icon}><Icon size={22} strokeWidth={1.5} aria-hidden="true" /></span>
                <p className={styles.eyebrow}>{eyebrow}</p>
                <h3>{title}</h3><p className={styles.body}>{body}</p>
                <a className={styles.action} href={href}>{link}<ArrowRight size={16} aria-hidden="true" /></a>
                </div>
              </article>
            ))}
          </div>
        </section>
        <div className={styles.cta}>
          <div><h3 className={styles.title}>{copy.ctaTitle}</h3><p className={styles.body}>{copy.ctaText}</p></div>
          <Link href="/ecosystem" className={styles.ctaButton}>{copy.ctaButton}<ArrowRight size={17} aria-hidden="true" /></Link>
        </div>
      </Container>
    </section>
  );
};


