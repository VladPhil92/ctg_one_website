import type { Metadata } from 'next';
import { Poppins } from 'next/font/google';
import { NvetCookieConsent } from '@/components/nvet/NvetCookieConsent';
import './nvetcareapp.css';

const poppins = Poppins({
  subsets: ['latin'],
  display: 'swap',
  preload: true,
  variable: '--font-poppins-nvet',
  fallback: ['system-ui', 'Arial', 'sans-serif'],
  weight: ['400', '500', '600', '700', '800'],
});

const title = 'New Vet Care App | Atención veterinaria conectada en Cartagena';
const description = 'New Vet Care App está en desarrollo en Cartagena y construye una experiencia para conectar familias y profesionales veterinarios, coordinar atención a domicilio y mantener el contexto de cada mascota.';

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: 'https://ctgone.com/nvetcareapp' },
  openGraph: {
    title,
    description,
    url: 'https://ctgone.com/nvetcareapp',
    type: 'website',
    images: [
      {
        url: '/images/nvetcareapp/mission-banner.jpg',
        alt: 'New Vet Care App',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'New Vet Care App',
    description: 'Atención veterinaria conectada para familias y profesionales. En desarrollo en Cartagena.',
    images: ['/images/nvetcareapp/mission-banner.jpg'],
  },
};

export default function NvetCareAppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${poppins.variable} nvet-care-page`}>
      {children}
      <NvetCookieConsent />
    </div>
  );
}
