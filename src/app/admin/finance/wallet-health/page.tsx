import { redirect } from 'next/navigation';
import { identityRecoveryReviewer } from '@/lib/auth/identity-recovery';
import WalletHealthPanel from './wallet-health-panel';

export const dynamic = 'force-dynamic';

export default async function WalletHealthPage() {
  if (!await identityRecoveryReviewer()) redirect('/dashboard');
  return <main className="mx-auto max-w-5xl space-y-6 p-6">
    <a href="/admin" className="text-sm text-amber-400">Volver a administración</a>
    <h1 className="text-3xl font-bold">Estado operativo de Wallet</h1>
    <p className="text-slate-400">Seguimiento de envíos criptográficos en Polygon. Vista de solo lectura.</p>
    <WalletHealthPanel />
  </main>;
}
