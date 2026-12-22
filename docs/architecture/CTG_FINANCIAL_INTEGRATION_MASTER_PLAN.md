# CTG One Financial Integration — Plan Maestro

Status: Phase 01 deployed; Phase 02A safety candidate — no promotion of production capability by this document.
Review date: 2026-12-21.

## Product and authority

One verified CTG identity, one COP spendable balance, multiple interfaces (dashboard, web Wallet, mobile Wallet, cards). Reuse the existing modular monolith, not a third financial backend. Blockchain assets remain distinct. Regulated custody, issuance, settlement and scheme obligations must be assigned explicitly to authorized partners; CTG Ledger V2 remains the canonical CTG read/journal boundary, NOT independently spendable against a second provider balance.

## Phase 01 — current main/master audit and additive read contract

Observed in the source branches before this work:
- Dashboard financial read: `src/app/api/dashboard/financial/route.ts`, `financial-snapshot.ts` and `pisao-portfolio-server.ts` already publish owner-scoped PISÁO committed positions, installments and registered paid interest.
- Wallet: `src/app/api/wallet/overview/route.ts`, `wallet_balance_compatibility_v2`, `wallet_ledger_activity_v2` and `ctg-wallet-overview-v2` supply the shared COP balance.
- PISÁO mutuo: `pisao_loans`, `pisao_loan_installments` and `pisao_loan_settings` establish a separate contract lifecycle; bank receipt + operator confirmation, no wallet journal. Do not change that migration or reinterpret historic payments as wallet credits.
- Cards: `wallet_card_waitlist` and `/api/wallet/card-waitlist` are a waitlist, not an issuing provider.
- Mobile `src/services/canonicalWalletOverview.ts` refuses money movement and investment execution. Its local crypto-equivalent displays are not COP balances.

Change: optional extension `financialIntegration` with version `ctg-financial-integration-v1` inside the authenticated existing Wallet Overview V2. Producer is CTG One; consumers are web wallet and CTG-Wallet. Summary uses existing validated portfolio reader (no identifiers, no contract details), owner-bound waitlist lookup, and explicit read-only operation gates. No second balance, no available-money total, no journal posting, no database migration, no partner API call, no broadened KYC or payment capability. Registered paid interest is not proof of credit to the wallet; remaining interest is contractual, not accrued income. Unavailable is not zero. Unsupported/malformed/missing extension is omitted by clients while valid base overview remains usable. Data comes from separate reads, not a single atomic settlement snapshot.

Deploy producer before consumer; both tolerate missing extension for backwards compatibility. CI: `scripts/test-financial-integration-v1.mjs` in each repo, existing CI gates, then independent production SHA and authenticated parity checks without new money movement. Keep the base API's current `moneyMovement` and `investmentPositions` flags unchanged. No claim that the extension is active merely because code is merged.

## Sequenced release gates

| Phase | Work and acceptance |
| --- | --- |
| 01 | Inventory and read-only shared summary, owner validation, missing/invalid data, no expanded capability; paired CI and authenticated parity. |
| 02 | Inventory actual deployed ledger/SQL/RLS; confirm single spendable COP authority and partner legal custody. Design atomic reservations, immutable posting, cancellation, expiry, unique external events, real concurrency tests. No parallel writable balances. |
| 03 | Wallet-funded mutuo only after legal review of eligibility, contract and rate by modality. Durable request, consent, reservation, verified transfer to named borrower, idempotent activation. Payout credit only on verified receipt and allocation, not operator marking alone. Preserve prior bank-funded contracts; reconcile without backfilling fictitious credits. |
| 04 | External financial partner authorization and sandbox; verify custody, accounts, funds availability, settlement, liquidity responsibilities, KYC/AML, consumer protections, reconciliation and outage behavior. |
| 05 | COP transfer/withdrawal sandbox, allowlists, limits, fraud screens, retry/reversal/timeout, verification and controlled pilot only with approval. |
| 06 | Card provider adapter sandbox (candidate Pomelo only); compare delegated vs external authorization. Single funding authority including stand-in/late presentment, partial capture, reversal, dispute and reconciliation. Prohibit fallback approval from stale/cache balance. |
| 07 | Virtual cards under approved program, dynamic capability, provider tokens, PCI scope, 3DS, freeze, telemetry and verified canary. |
| 08 | Physical cards after network design approval, authorized manufacturer and delivery; waitlist is not issuance. |
| 09 | Unified mobile and dashboard operational experience, notifications, accessibility and real-device tests without ledger duplication. |
| 10 | Independent security/financial/legal acceptance, reconciled live evidence, controlled scale-up and public claims only from canonical maturity registry. |

## Invariants

- Every new COP spend rail serializes against the same authoritative available funds. Holds and settled debits cannot double-count; any offline/stand-in policy must have tightly bounded funding or be disabled.
- No payment from a contractual position, expected or marked-paid interest, screenshots, client cache, or blockchain balance.
- No real-money gate is enabled by phase 01. Legal work must review Colombian deposit/captación rules, transaction rails, proper mutuo modality and usury rate before launch; 3% monthly is a contractual setting, not a perpetual legal entitlement.
- Keep provider secrets server-side, card PAN/CVV/PIN outside CTG app stores/logs, least privilege, audit, redaction and secure reconciliation.
- No direct changes to production until required CI, approvals and runtime evidence are obtained. Never disable branch protection to force release.


## Phase 02A — ledger safety preparation (2026-12-21)

**Source inventory** (main 56f35bcc8242c4229de4aede8120dcbd2c33b61f, schema chain expected 0178): migration 0078 defines owner-bound accounts, intents, balanced journal headers/postings, transaction reference uniqueness and authenticated read-only RLS; 0080 is historical shadow evidence; 0086 promotes the journal, serializes existing ecosystem consumption on the legacy wallet row, reconciles the compatibility cache and restricts posting RPC execution to service_role; 0087 excludes non-authoritative posted history. The existing consumption RPC is not authorization to debit for cards, transfers or mutuo. Runtime health reported the migration chain, not a direct production inspection of SQL grants or provider custody.

**New executable evidence**:
- `scripts/lib/financial-reservation-model.mjs` is a test-only, immutable event specification, not a runtime balance or financial service. It models exact integer minor units, reserve/submit/capture/cancel/expire, full capture only, owner binding, request replay/conflict, and one external evidence ID per fixture. A submitted hold is never expired on time alone; a cancellation after submission needs definitive evidence. The model deliberately does not verify provider evidence, global event identity across owners, partial capture, disputes, or the correctness of the real database.
- `scripts/test-financial-reservation-model.mjs` covers competing rails, conservation, terminal and stale transitions, replay, conflicting amounts, insufficient funds, expiry, and evidence requirements.
- `scripts/test-financial-ledger-concurrency.mjs` uses an independently migrated ephemeral local Supabase DB and two real psql connections: first service-role consumption holds the wallet lock, second must actually wait, and then fail the overdraft; retry after commit returns the original posting; journal/reference/cache counts and reconciliation are checked. A committed synthetic fixture is left only inside a disposable CI runner, never in production.

**Phase 02B (pending)**: design a reviewed migration with a hold registry referencing existing canonical `user_available` and `user_pending` accounts; serialize every spend and hold on the same wallet row before reading available funds; debit available/credit pending atomically and update the derived compatibility cache; release by inverse postings and capture pending into the approved clearing account, with no second debit to available. Use owner/rail/key uniqueness and an independent globally unique provider/program/event key, strict request fingerprinting and atomic state transition + posting. Recheck idempotency after acquiring the lock (existing 0086 consume checks replay before acquiring its row lock; parallel identical-key retries can encounter uniqueness contention). All rows must balance, no negative available/pending; reject frozen/closed accounts; ensure owner-only visibility, no direct API-role writes and protected server functions. Handle expiry versus submission and settlement uncertainty fail-closed; distinguish reservation events in activity/available versus settled in the UI. Cover concurrent reservation vs other rails, concurrent identical-key execution, capture/release races, provider duplicates across users, partial/late presentment, reversals, reconciliation, and real PostgreSQL role tests. No production DDL, operation gate, card provider, or money movement in 02A. Before real launch, independently verify production schema/RLS, responsible authorized financial partner, custody/liquidity, settlement and legal acceptance; do not represent CTG journal as a regulated deposit by itself.

## Phase 02B.1 — isolated durable SQL reservation candidate (2026-12-21)

This is a staged implementation of 02B, not its production acceptance. The candidate
`scripts/financial-reservation-candidate.sql` is deliberately **outside** Supabase
migrations: it runs only in the existing disposable CI ledger job after F02A.
The candidate schema denies usage/execution to anon, authenticated and service_role.
It uses the real canonical tables, existing balance helper and legacy wallet row
lock, a dedicated test pending account and test clearing account; no runtime
integration, operation flag, migration number or provider credentials change.

The candidate records owner/rail/request identity and replay amount/expiry;
it serializes before replay, balances each posting, updates the compatibility
cache, and checks globally unique provider/program/event identities. Capturing
moves pending to test clearing; cancellation/expiry releases to available.
Submission cannot expire automatically; cancellation after submission and
full capture require explicitly synthetic evidence. The existing CI script
now exercises reservation vs existing debit concurrency, simultaneous replay,
cross-owner event collisions, release, capture, expiry and conservation.

Remaining before production migration or pilot: real deployment schema/RLS
inspection, review of every existing debit and same-key replay, explicit
authorized partner and legal/custody/settlement boundaries, provider-verified
evidence, partial/late capture and reversals/disputes, concurrent capture/release
and complete security-definer/RLS tests, activity presentation and migration
discipline. Synthetic event strings are not real settlement evidence.

## Phase 02B.2 — amount-aware card settlement (2026-12-21)

Continues the isolated candidate only; no production migration, service/API
grant, read-model change, provider connection or real operations. The same
canonical wallet lock serializes the complete lifecycle.

- A submitted card hold can be captured in multiple positive integer amounts
  up to its uncaptured, unreleased amount; pending decreases and synthetic
  clearing increases without debiting available again. Each posting has its
  own journal and globally unique provider/program/event identity.
- The remainder can be released only by an explicit synthetic final event
  matching its exact outstanding amount. Closure rejects subsequent capture.
  A submitted hold that still has reserved funds may be captured after local
  expiry; expiry alone never releases an externally submitted authorization.
- A refund is a new balanced posting from synthetic clearing to available,
  tied to the original capture event, not a mutation/reversal of historical
  journal rows. Aggregate refunds per capture cannot exceed that capture.
  Refunds require the hold to be closed; real refund evidence remains gated.
- The first advanced event binds the synthetic program; replay compares owner,
  operation, amount, evidence and original capture before returning the same
  event ID. Original full-capture API is disabled for advanced holds after
  the first event to prevent consumption of other holds' pending balance.
- The candidate checks owner-level pending against all open holds and
  authoritative cache reconciliation; real DB tests exercise replay, competing
  refund execution, capture/release races in both directions, funded
  late-presentment vs. late-after-closure, per-capture refund bounds,
  global collisions across accounts and legacy events, and role isolation.

Intentional limits: only the card rail uses advanced settlement; COP transfer
and mutuo stay at the old sandbox full-capture model. No partial refund while
authorization remains open, no real provider or disputes, no stand-in or
offline approval. Late-after-closure is rejected for manual reconciliation,
not silently charged again. A provider may impose different capture and
settlement requirements; a verified program contract, trusted event ingestion,
production RLS, reviewed migration and reconciled canary must precede launch.

## Phase 02B.3 — synthetic signed provider inbox (2026-12-21)

The F02B.2 candidate merged in #661 with full required CI. This increment
remains entirely outside production migrations and application routes. The
synthetic issuer protocol is not Pomelo or any other actual provider contract.

- `scripts/lib/financial-provider-envelope.mjs` validates HMAC-SHA256 over
  timestamp plus exact raw JSON bytes, timing-safe comparison, short clock
  window, canonical UTF-8 format, strict fixed sandbox identity, COP and
  positive safe integer minor units. No user/account identifiers, PAN,
  secrets, raw bodies or unsupported event fields are persisted.
- `scripts/financial-provider-inbox-candidate.sql` adds owner-independent
  receipt identity, body digest and durable pending/applied/review status,
  with trusted internal authorization-to-hold binding. Only the database
  owner in the isolated test harness can invoke acceptance/processing.
  SQL itself does not validate a signature: only the verified harness
  supplies its output, never an untrusted API request.
- The processor locks the receipt, resolves owner via the trusted binding,
  then calls F02B.2 under its canonical wallet lock; journal and applied
  receipt commit atomically. Exact receipt and processing replays cannot
  double-post. Unknown authorization and out-of-order original capture
  stay pending; proven conflicting event scope or unsuitable amounts go
  to review, and unexpected invariant faults propagate without marking
  success. A dispute/chargeback notice is review-only, never a balance
  credit or debit.
- The synthetic reconciliation view proves matched event, owner, currency,
  amount, original capture link, balanced journal and correct posting
  accounts, and explicitly separates pending/review/drift.
- Pure envelope tests cover tampering, stale/future signatures, wrong
  program/currency, malformed IDs and duplicate-key payloads. The mandatory
  isolated PostgreSQL job exercises concurrent workers, replay conflict,
  authorization binding, out-of-order refund, review-only disputes, cross
  account isolation and reconciliation.

Remaining: no HTTP webhook, real signing scheme, partner credential or
provider statement feed yet. Actual provider identity and keys, trusted
service boundary, independently signed settlement statement reconciliation,
dispute resolution/chargeback policy, operational alerting/recovery,
production RLS/grants, reviewed migration and controlled acceptance must
be completed before any activation. Keep all new real-money gates disabled.

## Phase 02B.4 — independently signed settlement statements and recovery (2026-12-21)

F02B.3 merged through #665 with full CI. This stage extends only the disposable
database and synthetic protocol; it does not activate payments, provider API,
production DDL, scheduler, operational UI or API grants.

- A separate Ed25519 key and domain validates a bounded, canonical synthetic
  statement containing its issuer/program, batch ID, currency, authorization
  cohort, capture/refund lines, and exact independently aggregated gross
  capture and refund totals. Duplicate event IDs, unknown fields, scope
  violations, tampering and mismatched totals are rejected. Integer minor
  units and BigInt totals avoid rounding or netting away discrepancies.
- The statement candidate persists normalized scope and lines, not a raw
  provider file or secret. A batch ID is immutable through the intake
  routine: same scope, body digest, lines and totals replays; changes
  conflict. An imported statement never creates a receipt, hold or journal.
- Live bidirectional reconciliation identifies line matches, missing
  receipts, ledger-only lines, orphan journal events, mismatched details,
  pending/review receipts and ledger drift. Separately expose open and
  unbound authorization cohorts. Releases and dispute notices are not cash
  settlement lines. This is a cumulative synthetic snapshot comparison,
  NOT a date-period close; later events can legitimately create exceptions
  requiring a new statement. Real provider cutoffs, fees, FX and settlement
  dates must be defined by its approved contract before live reconciliation.
- Recovery selects one pending receipt per transaction with SKIP LOCKED,
  a three-attempt cap and increasing delay (60/120/240s). Already applied
  and manual-review receipts never retry. The attempt and journal commit
  atomically; unexpected invariant faults propagate/rollback and require
  separate operational monitoring. No automatic balance adjustment from
  statements or dispute evidence. Attention view includes review cases,
  overdue/exhausted pending and ledger drift. CI exercises replay, concurrent
  workers, recovery after binding, cap/backoff, orphan and missing evidence,
  statement mismatch, immutable totals and API-role isolation.

Remaining production acceptance: agreed provider settlement format and
  independent trust keys/rotation, time-window/sequence completeness,
  fee/FX/dispute handling, reconciliation checkpoints and operational review,
  monitoring/retry scheduling and durable fault evidence, verified deployed
  grants/RLS and reviewed immutable migration, approved partner/custody and
  isolated-to-live canary. No real settlement is represented by this candidate.

## Phase 02B.5 — live catalog preflight and cache privilege candidate (2026-12-21)

F02B.4 merged in #666 after all required CI passed. Unlike the prior
synthetic-only stages, this increment includes an actual **read-only**
catalog and aggregate reconciliation inspection of the CTG One Web
Supabase project. No user rows, amounts, project credentials or production
DDL are included in the repository.

Observed evidence from the live catalog, point-in-time on the review date:
- PostgreSQL 17.6, latest migration 0179 (timestamp 20261221150000), matching
  the repository expected schema version; synthetic test schema absent.
- Nine canonical ledger tables/views meet the scoped catalog contract:
  owner-read tables have RLS and no write policy, restricted grants; views
  use security-invoker; the aggregate health view is server-only.
- Internal ledger helpers cannot be executed by anon/authenticated/service_role;
  the existing consumption RPC is service-role-only and uses an empty search
  path. The aggregate ledger/cache check reports in-sync with zero drift.
- **Least-privilege gap:** legacy `public.wallets` has anon SELECT and
  authenticated INSERT/UPDATE/DELETE grants; anon/authenticated also have
  MAINTAIN. RLS only exposes a SELECT policy (owner or admin), so this is
  unnecessary permission surface, not evidence of successful direct writes.
  Service-role table privileges are broader and require a separate source
  inventory before narrowing; existing workflows must not break.

`scripts/financial-ledger-security-preflight.sql` is the reproducible
catalog/aggregate report, with independent object and protected-RPC checks,
compatibility-cache least privilege, canonical reconciliation and sandbox
absence. The result expressly never authorizes financial activation.
A missing or failed check is a block, not an authorization. Catalog checks
are structural; they do not prove every policy predicate, underlying view
definition, role inheritance or external partner behavior. Validate actual
RLS with representative roles and identities in disposable CI.

`scripts/financial-wallet-cache-hardening-candidate.sql` tests the targeted
REVOKE for anon and authenticated while preserving authenticated SELECT,
all existing policies and server privileges. It is guarded and outside the
migration folder; it must not be run against production. CI checks the
report on a clean database, then confirms no balances change, own-device
read remains available, cross-owner reads and browser-role writes fail,
anon reads fail, and the existing trusted debit still posts and reconciles.
The actual grant change has NOT been applied to production.

### Migration preparation and activation controls

1. Inventory all consumers of the compatibility table and existing server
   mutations; review the scoped candidate and full CI, including authenticated
   browser journeys. Generate the next immutable migration using the pinned
   Supabase CLI workflow, update schema-version and migration evidence only
   with that reviewed migration. Preserve previous applied SQL.
2. Verify current deployed SHA, DB version, effective privileges (including
   column/default ACLs and inherited roles), role-bound integration tests
   and canonical reconciliation before approved application. Re-run the same
   preflight after application; any drift or uncleared privilege gap blocks
   promotion. Restore only reviewed grants in an additive corrective
   migration if genuine application regression is observed.
3. Design the eventual live reserved-funds/event/statement tables and
   restricted server functions with explicit trust boundaries, authenticated
   provider evidence, append-only audit and operator review. Do not copy
   synthetic schema/grants or synthetic keys into production.
4. Define approved partner custody, settlement, legal and security acceptance,
   production secrets and key rotation, independent statements, operational
   alerts and controlled canary. Existing financialIntegration operation
   gates stay explicitly false; catalog health alone never enables cards,
   transfers, wallet-funded mutuo or payouts.

## Phase 02B.6 — tracked compatibility-cache migration and ACL portability (2026-12-21)

F02B.5's first CI run failed only at the cache read contract: the clean
Supabase bootstrap did not supply authenticated SELECT, unlike the hosted
project. All previous ledger, reservation, settlement and statement checks
passed. The F02B.5 candidate now explicitly grants SELECT to authenticated,
under the existing RLS policy; its correction still requires green CI.

The pinned CLI 2.111.0 generated `supabase/migrations/20261221193912_0180_wallet_cache_least_privilege.sql`.
It converges the hosted and clean-stack ACLs: remove browser-role writes
and maintenance plus anon reads; keep authenticated SELECT under the
existing single wallets_select RLS policy from 0071. A precondition checks
the expected table, RLS and policy structure and rejects test schemas.
A postcondition detects residual effective table/column ACLs and changes
to effective service table privileges, aborting atomically. It makes no
balance, policy, service-role or operation-flag changes.

Targeted source review examined 118 wallet/finance/investment/auth-related
API, library and hook files. The literal wallets table call found was
src/hooks/useWallet.ts:24 (authenticated browser SELECT of the owner);
canonical wallet_balance_compatibility_v2 and wallet_ledger_reconciliation_v2
are security-invoker views that also need the underlying read privilege.
Migration 0086 contains trusted canonical server cache mutation routines.
The CI inventory script prints matching file/line locations across tracked
application, functions, scripts and historical SQL. It is a review aid,
not a complete classification of dynamic/external users or historical SQL.
Inspect its output, including external CTG Wallet integration, before
approving application; confirm deployed wallets_select predicate matches
0071 and effective role/column ACLs.

Expected schema advances to 0180 (179 migrations). CI must prove the actual
tracked migration establishes least privilege before fixtures, and retain
owner/cross-owner roles, denied anonymous access and writes, the guarded
candidate replay, canonical server debit and reconciliation. Full CI and
consumer review are pending at creation. Keep this as a draft until F02B.5
is merged and all migration/operational checks pass. No production migration,
provider connection, card issuance, transfer, payout, or new payment gate
is authorized by this phase. Run the read-only preflight before and after
approved deployment; production schema gate prevents a runtime ahead of DB.

## Phase 02B.7 — unified authenticated COP account read (2026-12-21)

PRs #667 and #669 merged after required CI passed (including full 0180 clean
migration tests). This phase does not introduce a migration or claim that
0180 has been applied to the live database. Production schema and privileges
still require verified deployment evidence.

Both authenticated GET /api/dashboard/financial and GET /api/wallet/overview
now emit an optional versioned `copAccount` projection from the established
canonical COP balance and posted owner journal activity. Only canonical
COP posted records are selected, with stable descending occurred_at/id
ordering. The parser checks owner, exact source amount, currency, response
timestamp, positive safe integer minor units, duplicate IDs, ordering and
bounded recent activity (five). It refuses unsafe/unknown reserve states or
numeric reserved amounts: `reserved: { state: 'not_enabled' }` reflects
that the reserved-funds ledger is not live. Missing/invalid optional
projection never substitutes a fake zero balance. This is a display-only
snapshot assembled from separate queries; asOf is not a transaction
watermark, and the result must never authorize spending.

The virtual branch and web wallet share a compact accessible disclosure
of confirmed COP movements and reserved-funds status, independent of
contractual investment amounts, crypto, pending proofs or outstanding
intents. Original balance, waitlist, financialIntegration read contract and
disabled money movement flags stay unchanged. Existing external Wallet
clients can ignore the additive optional field; a separate compatible
consumer update may adopt it without changing its PIN/session boundary.
Local pure contract/invariant tests pass; full CI must pass before merge.
No operator or provider signing keys, production DDL, card authorization,
funding, payout or transfer capability added.

Next: verify both clients against the same authenticated production
response after rollout and progress the live reserved-funds design only
after approved issuer program and custody/settlement contract are known.

## Phase 02B.8 — synthetic issuer authorization decisions (2026-12-21)

F02B.7 consumer CTG-Wallet #192 merged with successful CI. The web #673
initial CI failure was the Rewards test's isolated data-URL loader failing
to resolve the new account parser; the loader was corrected to execute
both actual pure dependencies and check account owner isolation. Web CI
remains pending at this phase's creation, so this branch depends on #673.

This increment completes the missing pre-capture authorization step in the
isolated candidate, not a production migration or real provider contract.

- `financial-card-authorization.mjs` verifies the domain-separated
  synthetic HMAC over exact canonical UTF-8 request bytes and a fresh
  timestamp. Reject unrecognized program, currency, card/reference shape,
  duplicate/extra fields, amounts outside positive safe integer minor
  units and invalid expiry. No owner, PAN, CVV, bank data or real issuer key
  enters this protocol. A future business expiry is bounded to five minutes;
  an elapsed business expiry is a separate durable decision.
- `financial-card-authorization-candidate.sql` adds a fixture-only card
  registry with internal owner mapping, enabled/eligibility marker and per
  authorization limit. These are synthetic fixtures, not a live KYC or
  card issuance system. Normalized verified input reaches the database
  owner harness only; PostgreSQL itself does not verify the signature.
- Global authorization reference serialization and immutable request
  fingerprint prevent cross-card/owner reuse and exact replays from
  reserving funds twice. Approved and declined decisions are durable.
  Eligibility, expiry, spending limit, active account and actual canonical
  available balance are checked; the same wallet row lock serializes other
  canonical spend and different cards for one owner. Reserve, submit,
  issuer binding and decision commit atomically. Unexpected drift,
  uniqueness or integrity faults abort, not fabricate a successful response.
- A declined request has no hold or authorization binding; exact replay
  stays declined even after funds return. A signed settlement event alone
  cannot spend a declined authorization (existing pending/manual recovery
  path). A funded authorization uses the existing signed settlement
  lifecycle for capture or release. The response has no owner ID, internal
  hold ID, card token or balance. The consistency view detects decision
  versus binding/hold/reserve/submit mismatch; it is CI-only evidence.
- Mandatory disposable PostgreSQL CI covers guard, role isolation,
  simultaneous same-reference retry, different-card contention for one
  owner, approval/insufficient-funds decline, altered owner/amount conflict,
  disabled/ineligible/unknown cards, limits, expiry, declined capture
  isolation, signed release, stable replay and canonical ledger reconciliation.
  Pure verifier tests and concurrency-script syntax passed locally; the
  real PostgreSQL job must be green before merge.

No operation flags, reserved-funds UI state, runtime API routes, actual
provider credentials or production DDL changed. The synthetic model is not
an issuer authorization SLA: latency, real KYC/eligibility and program
controls, velocity and fraud limits, amount adjustments, network reversals,
provider-specific semantics, declined-event operational review, custody and
settlement agreement, key rotation and live schema still require acceptance.
The next phase should focus on adapting the control contracts to the
selected issuer and defining an explicit reviewed live migration strategy.

## Phase 02B.9 — same-key replay under concurrency

`consume_wallet_cop_balance_server` (0086) looked up a replay before taking the
wallet row lock, so an identical concurrent retry could fail with insufficient
funds or a unique violation instead of replaying. No double debit was possible.
Migration 0184 takes the lock first; the isolated CI ledger job now exercises an
identical retry while the original is uncommitted. No application caller exists
yet, and no grant, balance or operation gate changes.

Release order: apply the pending 0180–0182 entries first, then 0184, then deploy.

## Phase 02C — wallet fund-hold registry as a production migration (2026-12-22)

Migration 0188 turns the CI-only candidate (`scripts/financial-reservation-candidate.sql`, phases 02B.1) into
production DDL: `wallet_fund_holds_v2` and `wallet_fund_hold_events_v2` (owner-read RLS, no API-role writes,
immutable facts), a dedicated `COP_FUND_HOLD_CLEARING` account and two server-only functions,
`reserve_wallet_funds_server` and `transition_wallet_fund_hold_server` (submit / capture / cancel / expire),
granted to `service_role` only. Each action posts a balanced canonical-ledger entry and keeps the `wallets`
compatibility cache equal to the ledger. The wallet row is locked before any replay lookup (same serialization
point as 0086/0184), so a hold and a spend can never double-count the same funds.

**Off by default.** Reserving is blocked by `wallet_fund_hold_gate_v2.enabled = false`, which no migration turns on;
there is no application caller, route or UI. Not included: card settlement with partial capture, remainder release
and refunds (02B.2), provider inbox, signed statements and issuer authorization (02B.3-02B.8). Those need a chosen
issuer / financial partner and stay in the sandbox candidates. Phase 03 and later remain blocked on legal review
and on the partner, issuer and custody decisions listed in the gates above.

Evidence: `scripts/financial-fund-holds-db-test.sql` and `scripts/financial-fund-holds-concurrency-test.sh` run in
the `financial-ledger-concurrency` CI job; `scripts/test-wallet-fund-holds-invariants.mjs` runs in `npm test`.
Release order: apply pending 0180-0182 first, then 0188, then deploy (the schema health check expects 0188).

## Phase 03 — isolated wallet-funded mutuo candidate (2026-12-22)

`scripts/financial-wallet-mutuo-candidate.sql` is a sandbox design, **not a migration** and not deployed. Flow:
request with consent hash and hold (0188, rail `mutuo`) → `in_transfer` → activation only on evidence that the exact
amount reached the named borrower → borrower receipts allocated to whole installments, which alone credit the Wallet.
Schedule and rounding match the bank-funded mutuo (0176). It runs only on a disposable database; CI applies and
tests it in `financial-ledger-concurrency`.

The phase is **not** closed. Legal review (eligibility, contract, modality, rate) is still required and may change
this design. Not covered: signed partner evidence, custody and real transfers, late payment, early repayment,
reversal of a credited receipt, withholding and taxes, per-user limits, operator UI and notifications.
