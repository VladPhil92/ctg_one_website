/**
 * Next.js replaces (does not merge) the root `openGraph` object when a route
 * defines its own, so every route-level `openGraph` must re-declare its image
 * or link previews (WhatsApp, LinkedIn, Facebook) lose the picture.
 */
export const DEFAULT_OG_IMAGES = [
  {
    url: '/images/og-image.png',
    width: 1200,
    height: 630,
    alt: 'CTG One Technology - Technology for Real Businesses',
  },
];
