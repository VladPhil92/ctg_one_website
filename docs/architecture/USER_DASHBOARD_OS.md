# CTG One User Dashboard OS

## Purpose

`/dashboard` is the authenticated user's primary hub across CTG One. It is not a wallet screen and it must not imply that roadmap capabilities are already available.

## Current live surfaces

- Identity and profile from `profiles`.
- KYC status and submission flow.
- Operational account balance from `wallets`.
- Account deposits and recent `transactions` under RLS.
- CTG Craft Beer Investment participant dashboard.
- CTG Knowledge pilot for authenticated users.

## Roadmap surfaces

- CTG Rewards.
- Web3 wallet / CTGO functionality.
- Cross-business documents, notifications and permissions.

Roadmap modules can be discoverable from the dashboard but must remain explicitly labeled and must not be represented as productive functionality.

## Design principle

One identity, multiple products.

The dashboard should progressively become the personal surface of CTG One OS, connecting identity, permissions, activity, investments, knowledge and future benefits without collapsing security boundaries between systems.

## Financial separation

The CTG One operational wallet and CTG Craft Beer Investment ledger are separate financial contexts. The dashboard may summarize both, but it must not merge balances or imply that they are interchangeable.

Web3 wallets are also separate from both contexts and remain roadmap-only until there is verifiable on-chain utility.

## Data rules

- All authenticated reads remain scoped by Supabase RLS.
- The dashboard does not receive service-role credentials.
- Investment values are read through existing participant-safe hooks/RPCs.
- Account transactions are read from `transactions` for the authenticated user's own `user_id`.
- No write path for balances, settlements, withdrawals or ledger entries is introduced by this dashboard redesign.

## D-01B — Account activity timeline

The dashboard previews recent wallet transactions and investment records in chronological order. The full history offers category filters and incremental loading. Approved deposits shared by both read models are deduplicated by transaction ID. Statuses remain visible and independent financial contexts are labeled. Read failures are shown with a retry action; no financial writes or balance aggregation are introduced.

## D-01C — Financial read visibility and image framing

The financial summary displays the time of the last successful snapshot request in Colombia time and supports an explicit refresh. This time describes the read, not the posting time of every transaction. Failed or loading reads remain distinct from zero balances.

The public account explorer uses original portrait assets for PISÁO and CTG Suites. Images retain their full aspect ratio inside a responsive safe area; portrait frames adapt on phones. Decorative previews remain separate from the full-size images.

## D-01D — Account security overview

The authenticated dashboard displays identity verification, TOTP enrollment and the current session assurance level separately. A cookie-authenticated, non-cacheable read endpoint returns only status labels and the owner ID. Unknown states remain unknown and can be retried. Security management stays in the existing identity and MFA flows; this overview cannot enroll factors or authorize financial operations.

## D-01E — Account attention panel

The dashboard derives actionable notices from the current identity status, pending education orders and failed financial or education reads. The panel refreshes existing read models and links to existing service routes. It does not claim durable delivery, unread counts or notification acknowledgement. No financial or identity writes are introduced.

The visual treatment uses responsive cards, gold actions, dimensional icons, and short hover and focus transitions. Motion is reduced when requested by the operating system. Interactive effects do not change the underlying financial data or navigation.
## D-01E — Integrated dashboard validation

The isolated Supabase authenticated browser suite checks the mobile account journey, anonymous access rejection, financial read failure and retry, rejection of security data belonging to another account, and navigation to security settings. These checks run in the required CI gate. Production user accounts and financial writes are outside this test.

## D-01F — Production boundary monitoring

The scheduled post-deploy canary checks the anonymous dashboard redirect and verifies that security and financial read endpoints reject unauthenticated requests with non-cacheable responses. Contract tests cover invalid redirects, data exposure and network failures. This canary performs no financial writes. Authenticated device accessibility and real account synchronization still require a separate supervised validation.

## D-01G — Accessible mobile navigation

The mobile account menu uses a native modal dialog with keyboard focus containment, Escape and backdrop dismissal, focus restoration and scroll locking. It closes when switching to desktop layout. Navigation and financial authorization remain unchanged.

## D-01H — Dashboard performance and accessibility

Investment opportunity cards are split into a separate client chunk with an accessible navigation fallback. Dashboard navigation disables speculative route prefetch to reduce background requests on mobile. A keyboard skip link moves focus to the main content. The authenticated browser suite checks the skip link alongside mobile dialog focus handling. Performance gains require measurement on real devices.

## D-01I — Activity history search

The full history supports accent-insensitive text search and status filtering alongside its existing category filters. Filters apply to loaded records and can be reset together. Loading more records remains available when there are no matches. No financial writes or new data access are introduced.

## D-01K — In-app notification inbox

The inbox projects due, materialized IN_APP investment payment and payout intents for the authenticated recipient. It displays the latest 50 items and a total unread count. Read receipts are idempotent and private to the recipient. The projection does not acknowledge external delivery or expose event variables. Other domains require their own verified event materialization before they appear.
## D-01J — Account document center

The authenticated document center lists investment payment proofs, reconciled payment records and activated contract references for the current participant. Proof access rechecks order ownership and the canonical storage path before issuing a 60-second signed URL. Responses are private and non-cacheable. Contract references do not imply a downloadable contract file. Search and type filters apply to loaded orders, with incremental pagination. No financial writes are introduced.

## D-01L — Consolidated portfolio

The authenticated portfolio groups verified external participant funding allocations by business and lot. The current source covers CTG Craft Beer only. The read model excludes internal allocations and fails closed on invalid or incomplete data. Wallet balances, settlement credits and other offerings are not added to committed capital. Search and ordering operate on the returned lots. No financial writes are introduced.

## D-01M — Account presentation preferences

Authenticated users can save their dashboard language, spacing and notification preview preference. Preferences are validated and stored in the authenticated user's Supabase Auth metadata. They have no role in identity verification, permissions or financial authorization. The notification inbox remains accessible when its preview is collapsed. The device-language option follows the browser language when saved. No financial data is modified.

## D-01N — Responsive dashboard density

Compact density reduces section spacing, card padding and heading sizes on the dashboard. Comfortable density retains the standard presentation. Interactive controls retain their existing touch targets. The authenticated browser test verifies the applied density and financial card padding after saving. No financial data or authorization rules change.

## D-01O — Notification center

The dashboard previews up to three notifications and links to a dedicated authenticated center. The center filters the latest 50 materialized in-app notifications by read status and event type. Read receipts continue to use the existing recipient-scoped endpoint. Filters apply to the loaded window; older records are not included. No financial writes are introduced.

## D-01P — Top-up claim tracking

`/dashboard/depositos` lists the authenticated user's latest COP top-up claims with their state (`submitted`, `verified`, `reconciled`, `rejected`) and the rejection reason when applicable. A read-only, non-cacheable endpoint (`GET /api/dashboard/topups`) reads `wallet_topup_claims` under the caller's session and RLS and never selects proof paths, hashes or reviewer identities.

Claims in `submitted` or `verified` are shown as **En verificación**. That amount is informational: it is never added to the spendable Saldo CTG, which changes only when reconciliation posts to the canonical ledger. Malformed, foreign or unsafe rows make the endpoint fail closed.

## D-01Q — Investment request tracking

The authenticated request center summarizes open and closed requests in the latest 50 returned records, with accent-insensitive search by offering, modality or status and open/closed filtering. Each item shows its last update and user-visible event notes. Refresh and withdrawal expose explicit loading and outcome states; failed reads clear the list rather than presenting it as current. The view is keyed to the authenticated account and uses the existing owner-scoped endpoint. Requests remain non-binding and are never added to wallet balances or invested capital. No migration or new financial operation is introduced.

## D-01R — Investment request overview

The dashboard places the notification inbox and investment request overview together, preserving the notification preview preference and the existing distinct unread counter. The request overview displays open and closed counts and up to three recently updated requests among the latest 50 by creation date. The cookie-authenticated `GET /api/dashboard/investment-interests?view=summary` projects only owner-scoped identifiers, offering labels, statuses and update timestamps; it does not query event history, amounts or notes. Invalid or foreign rows and inconsistent responses fail closed, with an independent retry action. This is a read-only summary, not a notification delivery or read-receipt system; it does not change financial balances, contracts or database schema.

## D-01S — Wallet and Rewards service readiness

The contextual account shortcuts include Rewards and show Wallet and Rewards maturity from the canonical technology proof registry: Wallet remains PARTIAL and Rewards IN DEVELOPMENT. The corresponding account pages show the same maturity classification. Rewards access is read-only: points are not money and accrual, redemption, referrals and conversion remain inactive. Wallet retains separate COP ledger and Polygon reads. Both read paths share an abortable, owner- and request-generation-scoped browser boundary; missing, failed, malformed or foreign responses do not display financial or points values. The wallet card on the deposit page uses the same boundary. No permission, migration, balance, points, or commercial rule is changed.


## D-01T — Pending top-up overview

The dashboard balance card separately displays an informational COP subtotal and count of the latest 20 pending top-up claims (submitted or verified). A sentinel row detects truncation and is validated but not aggregated. The authenticated read-only summary endpoint selects only owner, identifier, state and cents, returns aggregate values without claim identifiers, and rejects foreign, duplicate, malformed and overflowing rows. The owner-scoped browser boundary provides independent loading, error, empty and refresh states, and links to deposit history. Pending claims are never included in spendable balance; no ledger, permissions, or database schema changes.


## D-01U — Canonical financial history

The authenticated history page reads the same canonical domains as the dashboard preview: posted Wallet ledger movements, positive investment settlement credits, and external participant allocations. The dedicated cookie-authenticated endpoint queries at most 101 rows per domain, checks ownership and domain state and rejects malformed or duplicate rows, returns the latest 100 across domains, and explicitly signals truncation. Search, category and direction filters operate on that bounded window; the UI progressively reveals 20 items at a time. No amounts are aggregated across domains; participation has neutral direction. Pending claims and investment requests retain their separate tracking pages via direct links. The legacy operational transaction feed is no longer used on this page. No financial write or schema change.

The clean local Supabase CLI stack no longer auto-exposes older investment tables; a real authenticated E2E read returned SQLSTATE 42501 for the investment ledger and allocations, while the canonical Wallet view was readable. Production metadata showed authenticated SELECT already granted to the investment tables, with RLS enabled and owner/admin policies present. The isolated browser test therefore receives a narrowly scoped SELECT-column fixture on localhost only, matching existing production access without changing production permissions. A newly provisioned environment must explicitly establish corresponding read grants before enabling this history; this phase does not migrate the existing production database.


## D-01V — Personal financial report and export

The authenticated canonical history now includes 7-, 30- and 90-calendar-day filters in America/Bogota relative to the server snapshot, alongside the existing category, direction and search filters. Report subtotals group exact integer cents by Wallet credit/debit, investment settlement credit and recorded participation, and currency. No net balance, profit figure or cross-domain aggregation is inferred. The report and UTF-8 semicolon-delimited CSV use the same filtered bounded window (maximum 100 recent confirmed records); CSV includes snapshot time, selected period and truncation context, no owner/internal IDs, and escapes spreadsheet formula-like text. Export is a deliberate client action available only for the current owner's successful read with matching records. No new API, database write, grant or migration.

## D-01W — Investment tracking

The authenticated portfolio separates historical recorded capital assignments from positive settlement ledger credits. The latter may include returned capital and are not profit, net yield, valuation, or spendable balance. The view filters by verified Craft Beer lot or unlinked settlements and displays the last 12 calendar months (America/Bogota) of non-cumulative amounts. Attribution uses the owner's known allocation and lot references; ambiguous references remain unlinked, while conflicting references fail the tracking read. Both sources use exact-count, owner-scoped reads with a shared snapshot cutoff and a maximum 10,000 rows per source; inconsistent or unsafe reads fail closed. If only tracking is unavailable, verified capital remains independently visible. The local-only authenticated E2E grant fixture includes the already production-readable reference and timestamp columns. No new production grants, migration, financial write, or coverage claim for other businesses.

## D-01S — KYC unlock guide

`/dashboard/kyc` shows, while the user can still submit, which capabilities require verified identity (Saldo CTG top-ups, the PISÁO mutuo and CTG Craft Beer orders) and what documents are needed. The copy is factual and gated by an invariant that checks each listed capability is enforced in server or database code. It deliberately makes no review-time or approval promise; that is an operating commitment owned by the business, not a code fact.
