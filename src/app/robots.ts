import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: [
        '/admin/',
        '/dashboard/',
        '/inversion/app/',
        '/inversion/admin/',
        '/api/',
        '/iniciar-sesion',
        '/registro',
        '/recuperar-contrasena',
        '/restablecer-contrasena',
        '/verificar-correo',
        '/reset-password',
        '/nvetcareapp/iniciar-sesion',
        '/nvetcareapp/recuperar-contrasena',
        '/nvetcareapp/reset-password',
        '/nvetcareapp/dashboard/',
        '/beer/',
        '/learn/',
        '/jpvalderrama/campus/checkout/',
        '/jpvalderrama/campus/pago/',
      ],
    },
    sitemap: 'https://ctgone.com/sitemap.xml',
    host: 'https://ctgone.com',
  };
}
