import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { createAuthenticatedRequestContext, isSupabaseConfigured } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

// Documentos oficiales de las sociedades que contienen datos de contacto personales (p. ej. el RUT).
// No viven en /public: solo se sirven a usuarios con sesión y solo los nombres de esta lista.
const DOCUMENTS: Record<string, string> = {
  'rut-ctg-suites-2025-11-19': 'private-documents/ctg-suites/rut-2025-11-19.pdf',
};

export async function GET(request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  const file = Object.hasOwn(DOCUMENTS, name) ? DOCUMENTS[name] : null;
  if (!file) return new NextResponse('Not found', { status: 404 });
  if (!isSupabaseConfigured) return new NextResponse('Unavailable', { status: 503 });
  const auth = await createAuthenticatedRequestContext(request);
  if (!auth || auth.transport !== 'cookie') return new NextResponse('Unauthorized', { status: 401, headers: { 'Cache-Control': 'private, no-store' } });
  try {
    const bytes = await readFile(path.join(process.cwd(), file));
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${name}.pdf"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'X-Robots-Tag': 'noindex',
      },
    });
  } catch {
    return new NextResponse('Unavailable', { status: 503 });
  }
}
