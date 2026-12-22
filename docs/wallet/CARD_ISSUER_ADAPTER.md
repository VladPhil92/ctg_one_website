# Card issuer adapter (financial plan phase 06, sandbox only)

Status: **simulator only, off by default, no provider selected, no money movement.** Code: `src/lib/wallet/card-issuer/`.
This is not issuance of cards and does not change the public capability maturity in `src/data/technology-proof.ts`.

## Shape

- `CardIssuerAdapter` (types.ts): create card, freeze/unfreeze, verify signed event, respond to authorization, refund.
  Choosing an issuer later means writing one new implementation of this interface; nothing else imports a provider.
- `CardAuthorizationService`: delegated-authorization flow. `authorization.requested` -> reserve a hold in the canonical
  ledger (migration 0188 `reserve_wallet_funds_server`) -> submit -> approve. Any failure, including a disabled gate, drift
  or timeout, declines. There is no stand-in, cache or "approve now, settle later" path.
- `FundsPort`: the only door to funds. A production implementation must call the service-role functions of 0188 and read
  `wallet_fund_holds_v2` for lookups; it must never read the wallet cache to approve. Not implemented here on purpose.
- `signing.ts`: HMAC-SHA256, domain-separated, constant-time compare, 300 s replay window. A real issuer's scheme replaces it
  inside its own adapter.
- `SimulatedCardIssuer` / `InMemoryFundsPort`: in-memory test doubles with the same state machine and error codes as 0188.
- Gate: `CARD_ISSUER_ADAPTER_ENABLED=true` (server env, default off) AND database `wallet_fund_hold_gate_v2.enabled`.

## Idempotency and replays

One authorization id = one hold (`card.auth:<program>:<authorizationId>`). Provider event ids are stored as hold evidence
(`provider/program/evidence`, globally unique), so capture/reversal replays are no-ops and cross-owner reuse is blocked.

## Known gaps (fail closed, routed to manual review)

- Partial capture, multiple captures, incremental authorizations, refunds and chargebacks: 0188 captures a whole hold only.
  They need a reviewed future migration (design started in phase 02B.2); the service never forces them through.
- Hold expiry job, reconciliation against issuer settlement files, dispute workflow, stand-in/late presentment policy.
- No route, webhook endpoint or UI calls this code yet. No migration in this change.

## Points for legal counsel (do not treat as legal advice)

1. **Who is the issuer and program manager?** CTG One S.A.S. is still in registration; issuing or managing a card program
   likely requires a licensed financial institution or an authorized partner. Confirm BIN sponsor, program ownership and
   what CTG may call "its" card.
2. **Custody of funds.** Saldo CTG held in CTG's ledger must not be presented as a regulated deposit (plan phase 04). Define
   the legal custodian before real settlement and who bears settlement/liquidity risk.
3. **PCI DSS.** Keep PAN/CVV/PIN out of CTG stores and logs; use issuer-hosted display/tokenization to stay at the lowest
   SAQ scope. Confirm with a QSA before any virtual card (phase 07).
4. **Consumer protection (Colombia).** Disclosure, terms, dispute/chargeback handling and timelines, unauthorized-use
   liability, data protection (Ley 1581) and habeas data for card data shared with the issuer.
5. **KYC/AML/SARLAFT.** Which party performs KYC and monitoring, limits per risk tier, sanctions screening, record
   retention, and reporting duties; align with the existing identity elevation rules.
6. **Cross-border and FX.** Foreign-currency authorizations are declined today (COP only); decide whether and how to support.
7. **Referral/rewards on card spend** (CTG Rewards uses CTGO): confirm it is not an interchange-sharing arrangement needing approval.
