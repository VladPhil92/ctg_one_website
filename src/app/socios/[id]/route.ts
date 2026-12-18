import { NextResponse } from 'next/server';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/server';
import { shareOfferings } from '@/lib/investment/share-offerings';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!shareOfferings.some(offer => offer.id === id)) {
    return new NextResponse('Negocio no encontrado', { status: 404 });
  }

  let authenticated = false;
  if (isSupabaseConfigured) {
    const client = await createClient();
    const { data: { user } } = await client.auth.getUser();
    authenticated = Boolean(user);
  }

  const destination = `/dashboard/invertir/acciones#oferta-${id}`;
  const location = authenticated
    ? destination
    : `/registro?next=${encodeURIComponent(`/socios/${id}`)}`;
  return new NextResponse(null, {
    status: 307,
    headers: { Location: location, 'Cache-Control': 'private, no-store' },
  });
}
