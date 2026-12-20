export type ProofStatus = 'LIVE' | 'PARTIAL' | 'IN DEVELOPMENT' | 'ROADMAP';
export type PublicProofStatus = ProofStatus | 'BETA';

export const PUBLIC_PROOF_STATUSES: PublicProofStatus[] = ['LIVE', 'BETA', 'PARTIAL', 'IN DEVELOPMENT', 'ROADMAP'];

export type ProofItem = {
  id: string;
  area: string;
  capability: string;
  status: ProofStatus;
  publicStatus?: PublicProofStatus;
  evidence: string[];
  publicPath?: string;
};

export const TECHNOLOGY_PROOF: ProofItem[] = [
  {
    id: 'identity-auth',
    area: 'Identity',
    capability: 'Authentication, sessions and protected account flows',
    status: 'LIVE',
    evidence: ['Supabase Auth integration', 'Protected dashboard routes', 'Server-side session handling'],
    publicPath: '/registro',
  },
  {
    id: 'data-security',
    area: 'Data & Security',
    capability: 'PostgreSQL transactional data with Row Level Security',
    status: 'LIVE',
    evidence: ['Supabase/PostgreSQL', 'RLS policies', 'Server-side authorization', 'Input validation'],
    publicPath: '/services',
  },
  {
    id: 'investment-platform',
    area: 'Products',
    capability: 'CTG Craft Beer Investment operating model',
    status: 'PARTIAL',
    publicStatus: 'BETA',
    evidence: [
      'Closed-beta participant and admin surfaces implemented',
      'Order, allocation, inventory, ledger and settlement schema/RPCs implemented',
      'Production batch state machine and serialization implemented',
      'Participant withdrawal and server-priced reinvestment request loop implemented with shared spend and target-lot capacity reservations',
      'Finance reinvestment queue exposes bounded review evidence and canonical approve/reject actions without allowing quantity or capital overrides',
      'Operational Golden Journey reconstructs funding, payment, production, inventory, sale/return, settlement and post-settlement liquidity evidence per lot',
      'A clean-database transactional journey certifies sale return, settlement credit, reinvestment and confirmed payout as one conserved economic loop',
      'Post-deploy Production readiness canary verifies exact Render identity, runtime schema compatibility and the canonical Investment surface without production mutations; real operating evidence remains required for LIVE promotion',
      'Versioned production-readiness canary evidence is archived per deployed SHA and validated by the same fail-closed contract consumed by release governance; generated artifacts are never auto-accepted for LIVE review',
      'Private redacted operating-evidence capture, validation, human-review and finalization tooling is implemented with PII/identifier rejection, source hashing and synthetic-evidence separation; no real production operating capture has been approved yet',
      'SUPER_ADMIN release gate matrix consolidates technical, runtime, operating-evidence, pending-business-decision and fail-closed exposure state without enabling automatic LIVE promotion',
      'New external funding is server-gated by authenticated identity, VERIFIED investment KYC, explicit per-lot FUNDING_OPEN state and remaining PostgreSQL capacity; no separate global funding feature flag is claimed',
      'Clean-database migration and Golden Path contracts run in CI',
    ],
    publicPath: '/inversion',
  },
  {
    id: 'delivery-platform',
    area: 'Infrastructure',
    capability: 'Versioned delivery pipeline',
    status: 'LIVE',
    evidence: ['GitHub', 'Pull requests', 'GitHub Actions', 'Critical safety tests', 'Typecheck', 'Next.js production build', 'Render deployment'],
    publicPath: '/technology/status',
  },
  {
    id: 'observability-baseline',
    area: 'Reliability',
    capability: 'Correlated health, structured telemetry and safe error intelligence',
    status: 'PARTIAL',
    evidence: [
      '/api/health and runtime schema compatibility probe',
      'Versioned structured JSON telemetry schema with recursive sensitive-field redaction',
      'Validated request IDs plus W3C traceparent trace/span propagation on critical health and knowledge paths',
      'Safe error classification, retryability metadata and opaque fingerprints without raw exception-message logging on adopted paths',
      'Centralized metrics, alert routing and broad distributed tracing remain incomplete',
    ],
    publicPath: '/technology/status',
  },
  {
    id: 'ai-layer',
    area: 'Artificial Intelligence',
    capability: 'Governed AI architecture, model gateway, RAG design, agent runtime and evaluation model',
    status: 'IN DEVELOPMENT',
    evidence: [
      'Public AI architecture surface',
      'AI governance and human-in-the-loop requirements',
      'Citation-First RAG architecture defined',
      'Shared server-only model gateway foundation with provider allowlist and versioned runtime configuration',
      'Bounded provider timeout/retry policy and token/latency/request-ID telemetry implemented for the current OpenAI adapter',
      'Agent runtime contract defined',
      'AI evaluation and security models documented',
      'No general-purpose production agent runtime or automatic provider failover claimed',
    ],
    publicPath: '/ai',
  },
  {
    id: 'ctg-knowledge-v01',
    area: 'Artificial Intelligence',
    capability: 'CTG Knowledge authenticated source-grounded RAG pilot',
    status: 'PARTIAL',
    publicStatus: 'BETA',
    evidence: [
      'pgvector migration and RLS policies implemented',
      'Admin-only curated text ingestion endpoint',
      'Authenticated semantic retrieval endpoint',
      'Server-side model gateway routes embeddings and grounded responses through an allowlisted provider boundary',
      'Current OpenAI adapter enforces bounded timeout/retry behavior and provider storage disabled for generated responses',
      'Provider/model/config version, latency, attempts, request ID and token usage are emitted as structured telemetry without logging prompt/source/answer content',
      'Knowledge query and ingestion carry correlated W3C trace context and safe error fingerprints',
      'Citation metadata returned independently of generated text',
      'Deterministic post-generation citation integrity gate fails closed on missing or fabricated source references',
      'Reproducible evaluation harness implemented; authorized semantic and operating evidence still required for LIVE promotion',
      'Versioned first-party public evaluation corpus and dataset are Git-blob pinned with fail-closed provenance and drift validation',
      'Controlled isolated-environment seeding, run capture, human-review, and finalization tooling implemented; first authorized human-reviewed run still pending',
    ],
    publicPath: '/ai',
  },
  {
    id: 'vertice-federation',
    area: 'Ecosystem Federation',
    capability: 'CTG One ⇄ VÉRTICE OS identity federation ("Entrar con CTG One")',
    status: 'PARTIAL',
    publicStatus: 'BETA',
    evidence: [
      'Authorization-code + PKCE (S256) federation flow with timing-safe shared-secret verification (src/lib/federation/vertice.ts)',
      'GET /api/federation/vertice/authorize issues a one-time code only for an authenticated, email-verified CTG One session',
      'POST /api/federation/vertice/exchange is a service-secret-authenticated, rate-limited (federation.vertice.exchange scope) server-to-server code exchange',
      'Optional minimal KYC assurance claim sourced strictly from verified profiles.kyc_status/kyc_submissions, never inferred from login, email, wallet or reputation',
      'Authority grants lookup via identity_federation_authorities for VÉRTICE-issued roles',
      '"Entrar con CTG One" is a live production entry point in the dashboard service hub, not a placeholder',
      'VÉRTICE OS mobile reuses this same server-to-server exchange through its own backend BFF, which generates and custodies its own PKCE transaction; no separate CTG One-side mobile provider, scheme or migration exists or is required',
      'No end-to-end production operating evidence (confirmed session/citizen_id parity across ctgone.com and vertice.ctgone.com) has been captured or reviewed yet; LIVE promotion is not claimed',
    ],
    publicPath: '/products',
  },
  {
    id: 'wallet-account',
    area: 'Products',
    capability: 'CTG One Wallet authenticated read surfaces',
    status: 'PARTIAL',
    evidence: [
      'Authenticated Wallet overview reads COP ledger balance, activity and verified account links',
      'Polygon positions are read independently when a verified link and chain data are available',
      'Recargas use the existing reconciled COP flow; the overview does not authorize money movement',
      'No claim of unrestricted sending, swap or automatic withdrawals from this dashboard',
    ],
    publicPath: '/wallet',
  },
  {
    id: 'rewards-foundation',
    area: 'Products',
    capability: 'CTG Rewards authenticated foundation and audit history',
    status: 'IN DEVELOPMENT',
    evidence: [
      'Foundation v1 stores one non-monetary points account per CTG One identity under RLS',
      'Authenticated account and ledger history are read-only',
      'Commercial earning, referrals, redemption, transfers and CTGO conversion are not active',
    ],
    publicPath: '/rewards',
  },
  {
    id: 'web3',
    area: 'Web3',
    capability: 'CTGO on-chain production utility',
    status: 'PARTIAL',
    evidence: [
      'Canonical CTG token deployed on Polygon PoS (chain ID 137)',
      'Canonical proxy: 0xe4200d6beD0DB8E720Cbb840c572182676515132',
      'Production implementation/source equivalence is verified in the CTG-TOKEN deployment registry',
      'Wallet registry points to the canonical production contract',
      'Liquidity, independent price indexing, governance convergence and broader market evidence remain under consolidation',
      'No fixed or guaranteed fiat price is claimed',
    ],
    publicPath: '/ctgotoken',
  },
];

export function getCapabilityProof(id: string): ProofItem {
  const item = TECHNOLOGY_PROOF.find((candidate) => candidate.id === id);
  if (!item) throw new Error(`Unknown technology capability: ${id}`);
  return item;
}

export function getPublicProofStatus(item: ProofItem): PublicProofStatus {
  return item.publicStatus ?? item.status;
}

export const TECHNICAL_CHANGELOG = [
  { phase: '01', title: 'Credibility hardening', detail: 'Separated verified capabilities from roadmap claims and corrected outdated deployment/security narratives.' },
  { phase: '02', title: 'CTG One OS', detail: 'Formalized the shared technology layer and maturity model across identity, data, transactions, automation, security and intelligence.' },
  { phase: '03', title: 'Products & case studies', detail: 'Introduced evidence-based product case studies with CTG Craft Beer Investment as CASE-001.' },
  { phase: '04', title: 'AI architecture & governance', detail: 'Defined AI boundaries, human-in-the-loop controls, evaluation requirements and promotion criteria.' },
  { phase: '05', title: 'Security, observability & testing', detail: 'Added health checks, structured redacted logging, critical safety invariants, dependency audit thresholds and stronger headers.' },
  { phase: '06', title: 'Ecosystem technology mapping', detail: 'Mapped each business unit to operating problems, CTG One OS modules and verified maturity states.' },
  { phase: '07', title: 'Public technical proof', detail: 'Introduced public status, Labs framework and technical changelog as verifiable evidence surfaces.' },
  { phase: '08', title: 'Production readiness', detail: 'Defined the Render deployment contract, health checks and production verification runbook.' },
  { phase: '09', title: 'AI platform architecture', detail: 'Expanded CTG One AI with Citation-First RAG, agent runtime, risk tiers, evaluation, security and CTG Knowledge product architecture while retaining IN DEVELOPMENT status.' },
  { phase: '10', title: 'CTG Knowledge v0.1', detail: 'Implemented the first authenticated RAG pilot with curated ingestion, pgvector retrieval, server-side model access, grounded answers and structured source metadata; LIVE promotion remains evidence-gated.' },
  { phase: '11', title: 'Grounding integrity hardening', detail: 'Added deterministic post-generation citation validation so CTG Knowledge fails closed when model output lacks citations or references sources that were not supplied for the request.' },
  { phase: '12', title: 'Reproducible AI evaluation', detail: 'Added a provider-independent evaluation harness, synthetic CI fixtures, regression thresholds and explicit separation between test evidence and authorized semantic/operating evidence.' },
  { phase: '13', title: 'Versioned evaluation corpus', detail: 'Added a representative first-party public evaluation corpus and dataset, pinned to exact Git blob identities with fail-closed provenance and drift validation before controlled run capture.' },
  { phase: '14', title: 'Controlled evaluation capture', detail: 'Added explicit-authorized isolated corpus seeding, real query capture, human semantic review worksheets and fail-closed conversion into authorized evaluation evidence; the first authorized human-reviewed run still pending.' },
  { phase: '15', title: 'Participant liquidity loop', detail: 'Closed the participant settlement-to-reinvestment loop with server-priced case intent, shared balance/capacity reservations, immutable participant quantity, cancellation/rejection paths and a participant reinvestment console while retaining BETA status.' },
  { phase: '16', title: 'Finance reinvestment queue', detail: 'Added a bounded Finance OS review queue for pending reinvestments with current KYC, source-credit, spendable-balance and target-lot context, while approvals remain immutable server-side commands.' },
  { phase: '17', title: 'Operational Golden Journey', detail: 'Added a bounded per-lot lifecycle reconstruction and a clean-database transactional journey proving funding, payment, production, sale/return, settlement, reinvestment and confirmed payout as one conserved operating loop.' },
  { phase: '18', title: 'Investment production readiness canary', detail: 'Added a public-safe read-only readiness endpoint and post-deploy canary that pin exact Render identity, runtime schema compatibility, PARTIAL/BETA truth and the canonical Investment surface while keeping real operating evidence explicitly pending.' },
  { phase: '19', title: 'Investment operating evidence capture', detail: 'Added a private-by-default redacted operating-evidence pipeline with source hashing, PII/identifier rejection, financial conservation checks, explicit human review and synthetic-vs-production evidence separation; real production evidence remains uncaptured until an authorized review is performed.' },
  { phase: '20', title: 'Investment release gate matrix', detail: 'Added a SUPER_ADMIN release-readiness read model that consolidates technical proof, Render/schema state, reviewed operating evidence, pending business decisions and fail-closed exposure controls while prohibiting automatic LIVE promotion.' },
  { phase: '21', title: 'Production readiness evidence capture', detail: 'Extended the existing post-deploy canary with versioned, SHA-bound, public-safe PASS/FAIL artifacts and a shared validation contract reused by release governance; artifact generation never auto-accepts release evidence or changes PARTIAL/BETA maturity.' },
  { phase: '22', title: 'AI model gateway hardening', detail: 'Introduced a shared server-only model gateway for CTG Knowledge with explicit provider allowlisting, versioned runtime configuration, bounded timeout/retry policy, request correlation and structured provider/model/token telemetry while keeping the AI layer IN DEVELOPMENT and CTG Knowledge BETA.' },
  { phase: '23', title: 'Observability trace and error intelligence', detail: 'Added W3C trace-context propagation, a versioned structured telemetry schema and safe classified error fingerprints on critical health and knowledge paths while keeping centralized metrics, alerting and full distributed tracing explicitly PARTIAL.' },
  { phase: '24', title: 'VÉRTICE federation registration', detail: 'Registered the existing "Entrar con CTG One" authorization-code + PKCE federation with VÉRTICE OS in public technology proof and the ecosystem contract registry, documenting the server-to-server exchange, KYC assurance claim boundary and mobile BFF reuse while keeping the entry PARTIAL/BETA pending end-to-end production operating evidence.' },
] as const;