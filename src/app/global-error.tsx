'use client';

/**
 * Last-resort error page (replaces the root layout), so it is self-contained
 * and uses inline styles only.
 */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="es" style={{ backgroundColor: '#050505', colorScheme: 'dark' }}>
      <body style={{ margin: 0, minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.5rem', backgroundColor: '#050505', color: '#e5e5e5', fontFamily: 'system-ui, sans-serif' }}>
        <main style={{ maxWidth: '26rem', textAlign: 'center' }}>
          <h1 style={{ color: '#fff', fontSize: '1.6rem' }}>Algo salió mal</h1>
          <p style={{ color: '#b0b0b0', lineHeight: 1.6 }}>Tuvimos un problema al cargar CTG One. Tus datos están seguros. Intenta de nuevo.</p>
          <button
            type="button"
            onClick={reset}
            style={{ minHeight: 44, padding: '0.7rem 1.5rem', border: 0, borderRadius: 8, background: '#c9a962', color: '#050505', fontWeight: 700, fontSize: '1rem', cursor: 'pointer' }}
          >
            Reintentar
          </button>
        </main>
      </body>
    </html>
  );
}
