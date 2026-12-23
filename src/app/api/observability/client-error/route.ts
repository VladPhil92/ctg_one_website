import { NextRequest, NextResponse } from 'next/server';
import { logger } from '@/lib/observability/logger';
import { CLIENT_ERROR_REPORT_MAX_BYTES, parseClientErrorReport } from '@/lib/observability/client-error-report';

export const dynamic = 'force-dynamic';

const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 10;
const MAX_TRACKED = 2_000;
const hits = new Map<string, { count: number; resetAt: number }>();

function clientKey(request: NextRequest) {
  return (request.headers.get('x-forwarded-for')?.split(',')[0] ?? 'unknown').trim().slice(0, 64);
}

function limited(key: string, now: number) {
  if (hits.size > MAX_TRACKED) hits.clear();
  const entry = hits.get(key);
  if (!entry || entry.resetAt <= now) {
    hits.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return false;
  }
  entry.count += 1;
  return entry.count > MAX_PER_WINDOW;
}

// Off by default. Reports are written only to this service's own structured
// logs: no database, no third party, no personal or financial data.
export async function POST(request: NextRequest) {
  const headers = { 'Cache-Control': 'no-store' };
  if (process.env.CLIENT_ERROR_REPORTING_ENABLED !== '1') {
    return NextResponse.json({ accepted: false }, { status: 202, headers });
  }
  const length = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(length) && length > CLIENT_ERROR_REPORT_MAX_BYTES) {
    return NextResponse.json({ accepted: false }, { status: 413, headers });
  }
  if (limited(clientKey(request), Date.now())) {
    return NextResponse.json({ accepted: false }, { status: 429, headers });
  }
  let body: unknown;
  try {
    const text = await request.text();
    if (text.length > CLIENT_ERROR_REPORT_MAX_BYTES) {
      return NextResponse.json({ accepted: false }, { status: 413, headers });
    }
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ accepted: false }, { status: 400, headers });
  }
  const report = parseClientErrorReport(body);
  if (!report) return NextResponse.json({ accepted: false }, { status: 400, headers });
  logger.error('client.render_error', {
    surface: report.surface,
    error_name: report.errorName,
    error_digest: report.digest,
    route: report.route,
  });
  return NextResponse.json({ accepted: true }, { status: 202, headers });
}
