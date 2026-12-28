import type { MetadataRoute } from 'next';
import { ECOSYSTEM_PROCESSES } from '@/data/ecosystem-processes';

const siteUrl = 'https://ctgone.com';

export default function sitemap(): MetadataRoute.Sitemap {
  const routes = [
    { path: '/', changeFrequency: 'weekly' as const, priority: 1 },
    { path: '/about', changeFrequency: 'monthly' as const, priority: 0.9 },
    { path: '/jpvalderrama', changeFrequency: 'monthly' as const, priority: 0.9 },
    { path: '/jpvalderrama/campus', changeFrequency: 'weekly' as const, priority: 0.88 },
    { path: '/jpvalderrama/learningcenter', changeFrequency: 'weekly' as const, priority: 0.88 },
    { path: '/jpvalderrama/talks', changeFrequency: 'weekly' as const, priority: 0.82 },
    { path: '/jpvalderrama/ideas', changeFrequency: 'weekly' as const, priority: 0.78 },
    { path: '/jpvalderrama/books', changeFrequency: 'monthly' as const, priority: 0.75 },
    { path: '/jpvalderrama/projects', changeFrequency: 'monthly' as const, priority: 0.75 },
    { path: '/services', changeFrequency: 'monthly' as const, priority: 0.8 },
    { path: '/ecosystem', changeFrequency: 'monthly' as const, priority: 0.9 },
    ...ECOSYSTEM_PROCESSES.map(({ slug }) => ({
      path: `/ecosystem/process/${slug}`,
      changeFrequency: 'monthly' as const,
      priority: 0.72,
    })),
    { path: '/products', changeFrequency: 'weekly' as const, priority: 0.9 },
    { path: '/wallet', changeFrequency: 'weekly' as const, priority: 0.95 },
    { path: '/craft-beer', changeFrequency: 'weekly' as const, priority: 0.9 },
    { path: '/nvetcareapp', changeFrequency: 'monthly' as const, priority: 0.9 },
    { path: '/technology/status', changeFrequency: 'weekly' as const, priority: 0.7 },
    { path: '/changelog', changeFrequency: 'weekly' as const, priority: 0.6 },
    { path: '/labs', changeFrequency: 'monthly' as const, priority: 0.5 },
    { path: '/ai', changeFrequency: 'monthly' as const, priority: 0.7 },
    { path: '/credito-vantage', changeFrequency: 'monthly' as const, priority: 0.9 },
    { path: '/rewards', changeFrequency: 'monthly' as const, priority: 0.4 },
    { path: '/token', changeFrequency: 'monthly' as const, priority: 0.3 },
    { path: '/ctgotoken', changeFrequency: 'monthly' as const, priority: 0.7 },
    { path: '/contact', changeFrequency: 'yearly' as const, priority: 0.7 },
    { path: '/privacy', changeFrequency: 'yearly' as const, priority: 0.4 },
    { path: '/pqr', changeFrequency: 'yearly' as const, priority: 0.4 },
    { path: '/nvetcareapp/terminos', changeFrequency: 'yearly' as const, priority: 0.3 },
    { path: '/nvetcareapp/privacidad', changeFrequency: 'yearly' as const, priority: 0.3 },
    { path: '/nvetcareapp/cookies', changeFrequency: 'yearly' as const, priority: 0.3 },
    { path: '/nvetcareapp/eliminar-cuenta', changeFrequency: 'yearly' as const, priority: 0.3 },
    { path: '/inversion', changeFrequency: 'weekly' as const, priority: 0.9 },
    { path: '/inversion/lotes', changeFrequency: 'daily' as const, priority: 0.9 },
    { path: '/inversion/como-funciona', changeFrequency: 'monthly' as const, priority: 0.8 },
    { path: '/inversion/simulador', changeFrequency: 'monthly' as const, priority: 0.8 },
    { path: '/inversion/riesgos', changeFrequency: 'monthly' as const, priority: 0.7 },
    { path: '/inversion/legal', changeFrequency: 'monthly' as const, priority: 0.7 },
  ];

  return routes.map(({ path, changeFrequency, priority }) => ({
    url: `${siteUrl}${path}`,
    changeFrequency,
    priority,
  }));
}
