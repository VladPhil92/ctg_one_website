// Phase 02A executable specification ONLY. No runtime import, DB or provider.
// The authoritative available and held amounts are derived from immutable
// events, not a second writable balance. Amounts use bigint minor units.
const rails = new Set(['card', 'cop_transfer', 'mutuo']);
const states = new Set(['reserved', 'submitted']);
const fail = code => { throw new Error(code); };
const validId = x => typeof x === 'string' && /^[a-zA-Z0-9_.:-]{1,128}$/.test(x);
const validTime = x => Number.isSafeInteger(x) && x >= 0;
const validAmount = x => typeof x === 'bigint' && x > 0n && x <= 9223372036854775807n;

export function createFixture(owner, openingCents) {
  if (!validId(owner) || typeof openingCents !== 'bigint' || openingCents < 0n ||
      openingCents > 9223372036854775807n) fail('INVALID_FIXTURE');
  return Object.freeze({ owner, openingCents, events: Object.freeze([]) });
}

export function project(fixture) {
  let available = fixture.openingCents, held = 0n, settled = 0n;
  const holds = new Map();
  for (const event of fixture.events) {
    const { kind, holdId, amountCents, rail, expiry, now } = event;
    if (kind === 'reserve') {
      available -= amountCents; held += amountCents;
      holds.set(holdId, { amountCents, rail, expiry, state: 'reserved', lastAt: now });
    } else {
      const h = holds.get(holdId);
      h.lastAt = now;
      if (kind === 'submit') h.state = 'submitted';
      if (kind === 'capture') { held -= h.amountCents; settled += h.amountCents; h.state = 'captured'; }
      if (kind === 'cancel' || kind === 'expire') {
        held -= h.amountCents; available += h.amountCents; h.state = kind === 'expire' ? 'expired' : 'cancelled';
      }
    }
  }
  if ([available, held, settled].some(v => v < 0n) ||
      available + held + settled !== fixture.openingCents) fail('UNBALANCED_FIXTURE');
  return { available, held, settled, holds };
}

export function apply(fixture, command) {
  if (!command || command.owner !== fixture.owner) fail('OWNER_MISMATCH');
  const { kind, owner, eventId, holdId, now } = command;
  if (!validId(eventId) || !validId(holdId) || !validTime(now) ||
      !['reserve', 'submit', 'capture', 'cancel', 'expire'].includes(kind)) fail('INVALID_COMMAND');
  // Only validated and explicitly named fields participate in replay identity.
  const event = { kind, owner, eventId, holdId, now };
  if (kind === 'reserve') {
    if (!rails.has(command.rail) || !validAmount(command.amountCents) ||
        !validTime(command.expiry) || command.expiry <= now) fail('INVALID_RESERVATION');
    Object.assign(event, { rail: command.rail, amountCents: command.amountCents, expiry: command.expiry });
  }
  // External evidence is abstract, NOT a provider verification implementation.
  // Namespace by provider/program and enforce one event per external reference.
  if (kind === 'capture' || (kind === 'cancel' && command.evidence !== undefined)) {
    if (!validId(command.evidence)) fail('EVIDENCE_REQUIRED');
    event.evidence = command.evidence;
  }
  const prior = fixture.events.find(x => x.eventId === eventId);
  if (prior) {
    const fields = [...new Set([...Object.keys(prior), ...Object.keys(event)])];
    if (!fields.every(k => prior[k] === event[k])) fail('IDEMPOTENCY_CONFLICT');
    return { fixture, replay: true };
  }
  if (event.evidence && fixture.events.some(e => e.evidence === event.evidence)) fail('EXTERNAL_EVENT_REUSED');
  const { available, holds } = project(fixture);
  const hold = holds.get(holdId);
  if (kind === 'reserve') {
    if (hold) fail('HOLD_EXISTS');
    if (available < event.amountCents) fail('INSUFFICIENT_AVAILABLE');
  } else {
    if (!hold || !states.has(hold.state)) fail('HOLD_NOT_OPEN');
    if (now < hold.lastAt) fail('STALE_EVENT');
    if (kind === 'submit' && (hold.state !== 'reserved' || now >= hold.expiry)) fail('SUBMIT_NOT_ALLOWED');
    if (kind === 'capture' && hold.state !== 'submitted') fail('CAPTURE_NOT_ALLOWED');
    if (kind === 'expire' && (hold.state !== 'reserved' || now < hold.expiry)) fail('EXPIRY_NOT_ALLOWED');
    // Never release after external submission just because time elapsed.
    if (kind === 'cancel' && hold.state === 'submitted' && !event.evidence) fail('CANCELLATION_EVIDENCE_REQUIRED');
  }
  const next = Object.freeze({ ...fixture, events: Object.freeze([...fixture.events, Object.freeze(event)]) });
  project(next);
  return { fixture: next, replay: false };
}
