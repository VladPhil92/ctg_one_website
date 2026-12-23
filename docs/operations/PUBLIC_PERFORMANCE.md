# Rendimiento de las páginas públicas (diciembre 2026)

Medición reproducible del JavaScript y la velocidad del inicio, `/about` y `/products`. No es un registro de estado vivo: vuelve a medir antes de citar estos números.

## Cómo medir

```bash
npm run build && PORT=3100 npm start
npx lighthouse@12 http://localhost:3100/<ruta> --only-categories=performance \
  --chrome-path=<chromium> --chrome-flags="--headless --no-sandbox" [--preset=desktop]
```

Corrida local sobre build de producción, throttling simulado por defecto de Lighthouse. Hay varianza entre corridas (±5 puntos en móvil): compara JS sin usar y peso transferido, que son estables.

## Cambios

1. **Supabase fuera del bundle crítico.** `AuthContext` importaba el SDK completo (~57 KiB) en todas las páginas públicas aunque no hubiera sesión. Ahora el cliente se importa dinámicamente tras la hidratación (`src/lib/supabase/configured.ts` conserva el flag sin arrastrar el SDK). Las reglas de autenticación (`getUser()`, `SIGNED_OUT`, cierre entre pestañas) no cambian.
2. **framer-motion con `LazyMotion`.** `FadeInSection` y `HomeProductShowcases` usan `m` y cargan `domAnimation` bajo demanda (`LazyMotionProvider`). Mismas animaciones y mismo respeto de `prefers-reduced-motion`.
3. **Secciones bajo el pliegue del inicio con `next/dynamic`.** Siguen en el HTML renderizado en servidor (SEO y sin JS intactos), pero su JavaScript va en chunks aparte.
4. **Imagen del centro de la red del hero.** El SVG cargaba `ctg-one-coin-icon.png` (1.6 MB) para dibujarlo a 82 px. Ahora usa `ctg-one-coin-icon-192.webp` (18 KB), derivado de la misma moneda aprobada. El PNG original sigue para `next/image` y demás usos.

## Resultados (local, antes → después)

| Ruta | Perfil | Puntaje | JS sin usar | Peso transferido |
|---|---|---|---|---|
| Inicio | móvil | 75 → 78 | 133* → 109 KiB | 2552 → 985 KiB |
| Inicio | escritorio | 99 → 99 | 133 → 109 KiB | 2605 → 1045 KiB |
| /about | móvil | 87 → 88 | 161 → 27 KiB | 552 → 412 KiB |
| /about | escritorio | 100 → 100 | 190 → 113 KiB | 633 → 564 KiB |
| /products | móvil | 73 → 80 | 161 → 27 KiB | 564 → 423 KiB |
| /products | escritorio | 99 → 99 | 191 → 113 KiB | 672 → 604 KiB |

\* El inicio móvil de la línea base falló una vez (NO_NAVSTART) y se repitió; el JS sin usar móvil se tomó de la corrida de escritorio equivalente.

CLS se mantiene en 0 (móvil) y ≤ 0.012 (escritorio). TBT móvil del inicio: 380 → 250 ms; /products: 510 → 350 ms.

## Pendiente

- LCP móvil del inicio (~4.7 s simulado) está dominado por el trabajo de estilo/layout de las animaciones SVG del hero; reducirlo exige tocar animaciones aprobadas y no se hizo.
- `content-visibility: auto` en secciones bajo el pliegue requiere validar CLS con capturas.
