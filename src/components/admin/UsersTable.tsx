import React from 'react';
import { formatCents } from '@/lib/format';
import type { KycStatus, UserRole } from '@/types/domain';
import { Avatar, EmptyState, StatusChip, areaForHref, type Tone } from './AdminPageUi';
import styles from './AdminVisual.module.css';

interface WalletEmbed {
  balance_cents: number;
  currency: string;
}

interface UserRow {
  id: string;
  email: string;
  full_name: string | null;
  role: UserRole;
  kyc_status: KycStatus;
  created_at: string;
  // PostgREST returns a single object for a to-one embed (wallets.user_id
  // is unique), but this defends against an array shape too.
  wallets: WalletEmbed | WalletEmbed[] | null;
}

const KYC_LABELS: Record<KycStatus, string> = {
  not_submitted: 'Sin enviar',
  pending: 'En revisión',
  verified: 'Verificado',
  rejected: 'Rechazado',
};

const KYC_TONES: Record<KycStatus, Tone> = {
  not_submitted: 'neutral',
  pending: 'pending',
  verified: 'success',
  rejected: 'danger',
};

function walletOf(row: UserRow): WalletEmbed | null {
  if (Array.isArray(row.wallets)) return row.wallets[0] ?? null;
  return row.wallets;
}

export const UsersTable: React.FC<{ users: UserRow[] }> = ({ users }) => {
  const { visual } = areaForHref('/admin/usuarios');
  if (users.length === 0) {
    return <EmptyState href="/admin/usuarios" title="Todavía no hay usuarios registrados" text="Cuando alguien cree su cuenta aparecerá aquí." />;
  }

  return (
    <div className={styles.tableWrap} style={{ '--area': visual.color } as React.CSSProperties}>
      <table className={styles.table}>
        <thead>
          <tr>
            {['Usuario', 'Rol', 'KYC', 'Saldo', 'Registrado'].map((h) => (
              <th key={h} scope="col">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {users.map((u) => {
            const wallet = walletOf(u);
            const isAdmin = u.role === 'admin';
            return (
              <tr key={u.id}>
                <td>
                  <div className="flex items-center gap-3">
                    <Avatar name={u.full_name ?? u.email} color={visual.color} />
                    <div className="min-w-0">
                      <p className="truncate font-medium text-white">{u.full_name ?? '—'}</p>
                      <p className="truncate text-xs" style={{ color: 'var(--text-muted)' }}>{u.email}</p>
                    </div>
                  </div>
                </td>
                <td>
                  <StatusChip tone={isAdmin ? 'info' : 'neutral'}>{isAdmin ? 'Admin' : 'Usuario'}</StatusChip>
                </td>
                <td><StatusChip tone={KYC_TONES[u.kyc_status]}>{KYC_LABELS[u.kyc_status]}</StatusChip></td>
                <td className="whitespace-nowrap font-medium text-white">{formatCents(wallet?.balance_cents ?? 0, wallet?.currency ?? 'COP')}</td>
                <td className="whitespace-nowrap" style={{ color: 'var(--text-dim)' }}>
                  {new Date(u.created_at).toLocaleDateString('es-CO')}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
