// Server-safe loading skeletons for /dashboard/*. Presentation only: no data,
// no auth and no business logic. Animations respect prefers-reduced-motion.

type SkeletonVariant = 'overview' | 'list' | 'detail';

const BLOCK = 'rounded-[18px] border border-white/[.07] bg-white/[.02]';

function Pulse({ className }: { className: string }) {
  return <div aria-hidden="true" className={`${BLOCK} ${className}`} />;
}

export function DashboardSkeleton({ variant = 'overview', label = 'Cargando CTG One Personal OS' }: {
  variant?: SkeletonVariant;
  label?: string;
}) {
  return (
    <div className="min-h-screen bg-[#030303] px-4 pb-20 pt-24 text-white" role="status" aria-live="polite" aria-busy="true">
      <div className="mx-auto w-full max-w-7xl space-y-5 motion-safe:animate-pulse">
        {variant === 'overview' ? (
          <>
            <Pulse className="h-48 rounded-[26px]" />
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {Array.from({ length: 4 }).map((_, index) => <Pulse key={index} className="h-28" />)}
            </div>
            <div className="grid gap-4 xl:grid-cols-[1.45fr_.55fr]">
              <Pulse className="h-72 rounded-[22px]" />
              <Pulse className="h-72 rounded-[22px]" />
            </div>
          </>
        ) : null}
        {variant === 'list' ? (
          <>
            <Pulse className="h-10 w-48" />
            <Pulse className="h-24" />
            <div className="space-y-3">
              {Array.from({ length: 5 }).map((_, index) => <Pulse key={index} className="h-20" />)}
            </div>
          </>
        ) : null}
        {variant === 'detail' ? (
          <>
            <Pulse className="h-10 w-48" />
            <Pulse className="h-40 rounded-[22px]" />
            <div className="grid gap-4 md:grid-cols-2">
              <Pulse className="h-56" />
              <Pulse className="h-56" />
            </div>
          </>
        ) : null}
        <span className="sr-only">{label}</span>
      </div>
    </div>
  );
}

/** Reserved-height placeholder for below-the-fold panels loaded on demand (prevents layout shift). */
export function DashboardSectionPlaceholder({ label, minHeight = 160 }: { label: string; minHeight?: number }) {
  return (
    <div role="status" aria-busy="true" style={{ minHeight }} className={`${BLOCK} motion-safe:animate-pulse p-5`}>
      <span className="sr-only">{label}</span>
    </div>
  );
}
