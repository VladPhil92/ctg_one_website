// ============================================
// CTG ONE TECHNOLOGY - CONTENT DATA
// ============================================

import config from '@/config/config.json';

// Canonical shared public-content registry. Capability claims in this file must
// remain consistent with the LIVE / PARTIAL / IN DEVELOPMENT / ROADMAP maturity
// model used by Technology Status.

export const ECOSYSTEM_UNITS = [
  { id: 'education', name: 'Valderrama International School', description: 'Private tutoring and educational services.', icon: 'valderrama', color: '#d4a259', url: 'valderramainternationalschool.com' },
  { id: 'hospitality', name: 'CTG Suites', description: 'Hospitality and lodging operations.', icon: 'hotel', color: '#6b8cae' },
  { id: 'realestate', name: 'Bechara Real Estate', description: 'Property sales, rentals and real-estate advisory.', icon: 'bechara', color: '#7da87d' },
  { id: 'tech', name: 'CTG One Technology', description: 'Core software, data, infrastructure and product-engineering layer for the ecosystem.', icon: 'ctgone', color: '#ae8c9a' },
  { id: 'veterinary', name: 'New Vets Care App', description: 'Veterinary service and marketplace concept with technology capabilities tracked by maturity status.', icon: 'nvetcare', color: '#8c9aae' },
  { id: 'dental', name: 'Oralgreen', description: 'Comprehensive dental care based in Sincelejo.', icon: 'oralgreen', color: '#7dae9a' },
  { id: 'legal', name: 'Legalyst Consultores', description: 'Conciliation, legal advice and trademark services.', icon: 'scale', color: '#c4956a', url: 'legalystconsultores.com' },
  { id: 'credits', name: 'Vantage Libranza Plus', description: 'Payroll-credit business unit; digital capabilities are tracked separately by maturity status.', icon: 'wallet', color: '#8cae9a' },
  { id: 'gastrobar', name: 'PISÁO Gastrobar', description: 'Caribbean casual-dining gastrobar in Cartagena.', icon: 'pisao', color: '#7a9a5c', url: 'pisaogastrobar.com' },
  { id: 'craftbeer', name: 'CTG Craft Beer', description: 'Craft-beer production and commercialization operation in Cartagena.', icon: 'craftbeer', color: '#c9a962' },
  { id: 'guestlogistics', name: 'Guest Logistics Concierge', description: 'Guest-logistics and concierge product context within the hospitality ecosystem.', icon: 'guestlogistics', color: '#3b5169' },
] as const;

export const OPERATING_BUSINESS_UNITS = ECOSYSTEM_UNITS.filter((unit) => unit.id !== 'tech');
export const OPERATING_BUSINESS_UNIT_COUNT = OPERATING_BUSINESS_UNITS.length;

export const HERO = {
  title: 'Technology built for',
  titleHighlight: 'real businesses.',
  subtitle: 'Built and tested inside our own companies.',
  ctaPrimary: 'Meet our businesses',
  ctaSecondary: 'Talk to us',
  metrics: [
    { value: String(OPERATING_BUSINESS_UNIT_COUNT), label: 'Operating Businesses', icon: 'building' },
    { value: 'One', label: 'Shared Technology', icon: 'layers' },
    { value: '2024', label: 'Founded', icon: 'calendar' },
    { value: String(config.contact.offices.length), label: 'Offices', icon: 'location', caption: config.contact.offices.map(office => `${office.city}, ${office.department}`).join('\n') },
  ],
};

export const ABOUT = {
  badge: 'About CTG One',
  title: 'Technology Built for',
  titleHighlight: 'Our Own Businesses',
  description:
    'Founded in 2024 in Cartagena, Colombia, CTG One Technology builds and runs the software behind its own companies. Each business gives us a real place to design, test, launch and keep improving what we build.',
  features: [
    {
      title: 'Proprietary Software',
      description: 'Applications, platforms and digital products designed around verified operational needs inside the ecosystem.',
      icon: 'eye',
    },
    {
      title: 'AI & Automation',
      description: 'Automation exists in selected workflows; agent, RAG and broader AI runtime capabilities remain explicitly in development or roadmap until production evidence exists.',
      icon: 'network',
    },
    {
      title: 'Shared Digital Infrastructure',
      description: 'Identity, data, transactional models, authorization, security and reusable technology services form the evolving shared layer.',
      icon: 'shield',
    },
    {
      title: 'Business-Embedded Development',
      description: 'Technology is built alongside real operations, creating a direct feedback loop between engineering and business execution.',
      icon: 'trending',
    },
    {
      title: 'Continuous Improvement',
      description: 'Capabilities are promoted publicly only when implementation, testing, deployment and operational evidence support the claim.',
      icon: 'check',
    },
  ],
  differentiator:
    'Our differentiator is vertical integration: CTG One develops technology inside the same ecosystem where it is deployed, connecting software engineering, infrastructure, data and real business operations.',
};

export const SERVICES = {
  badge: 'What We Build',
  title: 'Software for',
  titleHighlight: 'real operations',
  description:
    'We build the software and digital tools our businesses run on — connecting operations, organizing information, automating tasks and managing accounts. We only call something available once it actually works.',
  items: [
    {
      title: 'Software Engineering',
      description: 'Web applications, internal platforms, operational systems, APIs and digital products engineered for CTG One business units.',
      icon: 'cpu',
      color: '#d4a259',
    },
    {
      title: 'Automation & AI Development',
      description: 'Existing server-side workflows and triggers are complemented by an AI architecture under development for contextual assistance, agents and governed automation.',
      icon: 'users',
      color: '#6b8cae',
    },
    {
      title: 'Platforms, Data & Infrastructure',
      description: 'Shared architecture for identity, PostgreSQL data, authorization, storage, transactional models, security and cloud deployment.',
      icon: 'palette',
      color: '#7da87d',
    },
    {
      title: 'Embedded Product Development',
      description: 'Operating needs from the ecosystem are translated into technology products and validated inside real business contexts.',
      icon: 'wallet',
      color: '#9a8cae',
    },
  ],
};

export const ECOSYSTEM = {
  badge: 'Our Portfolio',
  title: 'Our',
  titleHighlight: 'businesses',
  description:
    `${OPERATING_BUSINESS_UNIT_COUNT} real businesses, across sectors like hospitality, food and drink, health and real estate. This is where our technology gets used, tested and improved.`,
  units: ECOSYSTEM_UNITS,
};

export const REWARDS = {
  badge: 'CTG Rewards · Foundation v1 · In development',
  title: 'CTG',
  titleHighlight: 'Rewards',
  description:
    'CTG Rewards now has an authenticated off-chain account foundation and auditable ledger infrastructure. The commercial loyalty program is not active yet: there are no published earning, redemption, referral, transfer, cashback, or CTGO-conversion rules.',
  features: [
    { title: 'Rewards Account', description: 'Authenticated non-monetary account infrastructure linked to a CTG One identity.', icon: 'award' },
    { title: 'Auditable Ledger', description: 'Infrastructure for traceable movements without fabricating historical rewards.', icon: 'database' },
    { title: 'Earning & Referrals', description: 'Commercial rules remain inactive until approved and published.', icon: 'shield' },
    { title: 'Cross-Ecosystem Redemption', description: 'A future utility goal; Foundation v1 does not enable redemption or monetary value.', icon: 'gift' },
  ],
  status: 'DEVELOPMENT',
};

// CTGO is a live Polygon production token whose market layer remains under
// consolidation. Public claims must remain evidence-based: do not invent
// holder counts, fiat prices, APY, TVL, distribution figures, or listing status.
export const TOKEN = {
  badge: 'CTGO · Polygon Mainnet',
  title: 'Utility Token',
  titleHighlight: 'Under Consolidation',
  description:
    'CTGO is deployed on Polygon PoS at the canonical contract 0xe4200d6beD0DB8E720Cbb840c572182676515132. The production token is live; liquidity, independent price indexing, governance convergence and broader public-market evidence remain under consolidation. No fixed or guaranteed fiat price is claimed.',
  status: 'PARTIAL',
  stats: [],
  utilities: [
    'Canonical ERC-20 utility token on Polygon PoS.',
    'Progressive integration with CTG One products and rewards infrastructure.',
    'Market and liquidity capabilities that remain evidence-gated before broader promotion.',
  ],
  distribution: [],
};

export const CONTACT = {
  badge: 'Get in Touch',
  title: 'Technology for',
  titleHighlight: 'Real Operations',
  description:
    'See how CTG One builds and runs technology across our businesses, and where our AI work stands today.',
  email: config.contact.email,
  phone: config.contact.phone,
  location: config.contact.location,
  offices: config.contact.offices,
  website: config.contact.website,
  socials: [
    { name: 'Twitter', url: config.social.twitter, icon: 'twitter' },
    { name: 'LinkedIn', url: config.social.linkedin, icon: 'linkedin' },
    { name: 'Telegram', url: config.social.telegram, icon: 'telegram' },
  ],
};

export const FOOTER = {
  brand: 'CTG One Technology',
  tagline: 'Software built for our own businesses.',
  links: {
    company: ['About'],
    solutions: ['Software Engineering', 'Digital Infrastructure', 'Internal Platforms'],
    resources: ['Technology Status', 'Products', 'AI', 'Labs', 'Changelog'],
    legal: ['Privacy Policy'],
  },
  copyright: `© ${new Date().getFullYear()} CTG One Technology. All rights reserved.`,
};