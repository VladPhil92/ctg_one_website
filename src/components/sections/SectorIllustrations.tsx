import React from 'react';
import styles from './SectorsShowcase.module.css';

const s = styles;

/**
 * Hand-built scene illustrations for each holding sector (viewBox 200x110).
 * Gold line-art with soft gold fills; all motion is CSS (see SectorsShowcase.module.css)
 * and is disabled for users who prefer reduced motion. No external libraries.
 */
export const SECTOR_ILLUSTRATIONS: Record<string, React.ReactNode> = {
  /* Gastronomía: cloche on a table, steam, cutlery, flame */
  food: (
    <>
      <path d="M20 92h160" />
      <path className={s.fill} d="M60 92a40 40 0 0 1 80 0Z" />
      <path d="M52 92h96" />
      <circle cx="100" cy="46" r="4" />
      <path d="M72 76a30 30 0 0 1 14-22" className={s.glint} />
      <path className={s.steam} d="M82 36c-6-6 6-12 0-20" />
      <path className={`${s.steam} ${s.d2}`} d="M100 32c-6-6 6-12 0-20" />
      <path className={`${s.steam} ${s.d3}`} d="M118 36c-6-6 6-12 0-20" />
      {/* fork */}
      <path d="M28 40v16M33 40v16M38 40v16M28 56c0 6 10 6 10 0M33 62v30" />
      {/* knife */}
      <path className={s.fill} d="M166 38c8 6 8 22 0 30Z" />
      <path d="M166 38v54" />
      <circle className={s.twinkle} cx="170" cy="22" r="2" />
      <path className={`${s.twinkle} ${s.d2}`} d="M24 24v6M21 27h6" />
    </>
  ),
  /* Bebidas y licores: beer mug, bottle, spirit glass, rising bubbles */
  drinks: (
    <>
      <path d="M14 94h172" />
      <path className={s.fill} d="M40 36h40v52a4 4 0 0 1-4 4H44a4 4 0 0 1-4-4Z" />
      <path d="M80 46h10a8 8 0 0 1 8 8v12a8 8 0 0 1-8 8H80" />
      <path d="M38 36c0-8 8-10 12-6 3-7 14-7 16 0 5-4 14-2 14 6" className={s.foam} />
      <path d="M40 60h40" opacity=".35" />
      <circle className={s.bubble} cx="52" cy="78" r="2" />
      <circle className={`${s.bubble} ${s.d2}`} cx="62" cy="82" r="1.6" />
      <circle className={`${s.bubble} ${s.d3}`} cx="70" cy="76" r="2" />
      {/* bottle */}
      <path className={s.fill} d="M116 94V58c0-6 4-8 4-16V24h12v18c0 8 4 10 4 16v36Z" />
      <path d="M118 24h16M116 66h20M116 80h20" />
      <path className={s.glint} d="M122 52v34" />
      {/* spirit glass */}
      <path className={s.fill} d="M154 52h28l-3 38a4 4 0 0 1-4 4h-14a4 4 0 0 1-4-4Z" />
      <path d="M156 66h24" />
      <circle className={s.twinkle} cx="168" cy="38" r="2" />
      <path className={`${s.twinkle} ${s.d2}`} d="M184 30v6M181 33h6" />
    </>
  ),
  /* Hospitalidad: hotel, lit windows, moon, bell */
  hospitality: (
    <>
      <path d="M12 94h176" />
      <path className={s.fill} d="M62 94V22h76v72Z" />
      <path d="M54 22h92M92 94V76h16v18M86 12h28v10H86Z" />
      <path d="M96 17h8" />
      {[0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => (
        <rect key={`${r}${c}`} className={`${s.win} ${s[`w${(r * 3 + c) % 5}`]}`} x={74 + c * 20} y={32 + r * 14} width="9" height="8" rx="1" />
      )))}
      {/* moon + stars */}
      <path className={s.float} d="M164 30a14 14 0 1 0 8 22 11 11 0 0 1-8-22Z" />
      <circle className={s.twinkle} cx="26" cy="30" r="2" />
      <path className={`${s.twinkle} ${s.d2}`} d="M38 50v6M35 53h6" />
      <circle className={`${s.twinkle} ${s.d3}`} cx="180" cy="72" r="1.6" />
      {/* service bell */}
      <path className={s.bell} d="M20 92a14 12 0 0 1 28 0Z M34 78v-4" />
    </>
  ),
  /* Experiencias: mountains, sun, route and a bouncing pin */
  experiences: (
    <>
      <path d="M10 94h180" />
      <circle className={s.sun} cx="156" cy="32" r="10" />
      <g className={s.rays}>
        <path d="M156 14v6M156 44v6M138 32h6M168 32h6M143 19l4 4M165 41l4 4M169 19l-4 4M147 41l-4 4" />
      </g>
      <path className={s.fill} d="M10 94 58 36l30 36 20-22 52 44Z" />
      <path d="M44 52l14 6 8-8M96 62l12-4 8 6" opacity=".55" />
      <path className={s.route} d="M30 90c30-6 30-24 56-22s40 14 70 8" />
      <g className={s.pin}>
        <path className={s.fill} d="M100 24c-9 0-14 6-14 13 0 10 14 24 14 24s14-14 14-24c0-7-5-13-14-13Z" />
        <circle cx="100" cy="37" r="4.5" />
      </g>
      <ellipse className={s.shadow} cx="100" cy="66" rx="9" ry="2.5" />
      <path className={s.twinkle} d="M30 24v8M26 28h8" />
      <circle className={`${s.twinkle} ${s.d2}`} cx="70" cy="20" r="1.8" />
    </>
  ),
  /* SST: hard hat + shield with check, protective pulse */
  safety: (
    <>
      <path d="M12 94h176" />
      <circle className={s.ring} cx="100" cy="58" r="30" />
      <circle className={`${s.ring} ${s.d2}`} cx="100" cy="58" r="30" />
      {/* shield */}
      <path className={s.fill} d="M100 22l28 9v22c0 16-12 28-28 35-16-7-28-19-28-35V31Z" />
      <path className={s.check} d="M86 54l10 10 18-20" />
      {/* helmet */}
      <g className={s.float}>
        <path className={s.fill} d="M146 56a24 24 0 0 1 40 0Z" />
        <path d="M142 56h48M160 36v20M168 36v20" />
      </g>
      {/* clipboard */}
      <rect x="14" y="40" width="30" height="42" rx="3" />
      <path d="M24 40v-4h10v4M20 54h18M20 62h18M20 70h10" />
      <circle className={s.twinkle} cx="52" cy="24" r="2" />
      <path className={`${s.twinkle} ${s.d2}`} d="M178 24v6M175 27h6" />
    </>
  ),
  /* Salud y odontología: tooth, heart, ECG */
  health: (
    <>
      <path d="M10 94h180" />
      <path className={s.ecgBase} d="M10 70h40l8-16 12 32 10-24 8 8h102" />
      <path className={s.ecg} d="M10 70h40l8-16 12 32 10-24 8 8h102" />
      {/* tooth */}
      <path className={`${s.fill} ${s.beat}`} d="M62 22c-12-4-22 4-22 16 0 10 6 14 6 26 0 8 3 14 7 14 6 0 5-14 9-14s3 14 9 14c4 0 7-6 7-14 0-12 6-16 6-26 0-12-10-20-22-16Z" />
      <path className={s.glint} d="M48 34c0-4 3-8 8-8" />
      {/* heart */}
      <path className={`${s.fill} ${s.beat} ${s.d2}`} d="M146 86s-24-14-24-32a12 12 0 0 1 24-4 12 12 0 0 1 24 4c0 18-24 32-24 32Z" />
      {/* cross */}
      <path className={s.twinkle} d="M104 22v14M97 29h14" />
      <path className={`${s.twinkle} ${s.d3}`} d="M186 26v8M182 30h8" />
    </>
  ),
  /* Recursos humanos: org chart with flowing links */
  hr: (
    <>
      <path d="M10 98h180" opacity=".4" />
      <path className={s.flow} d="M100 40v14M30 54h140M30 54v12M100 54v12M170 54v12" />
      <g className={s.fill}>
        <circle cx="100" cy="22" r="9" />
        <circle cx="30" cy="76" r="8" />
        <circle cx="100" cy="76" r="8" />
        <circle cx="170" cy="76" r="8" />
      </g>
      <path d="M86 44c2-8 8-11 14-11s12 3 14 11M17 96c2-6 7-9 13-9s11 3 13 9M87 96c2-6 7-9 13-9s11 3 13 9M157 96c2-6 7-9 13-9s11 3 13 9" />
      <circle className={s.node} cx="100" cy="22" r="14" />
      <circle className={`${s.node} ${s.d2}`} cx="30" cy="76" r="12" />
      <circle className={`${s.node} ${s.d3}`} cx="170" cy="76" r="12" />
      <path className={s.twinkle} d="M146 20v8M142 24h8" />
      <path className={`${s.twinkle} ${s.d2}`} d="M54 20v6M51 23h6" />
    </>
  ),
  /* Tecnología e innovación: chip, circuit traces, code, data packets */
  tech: (
    <>
      <path className={s.flow} d="M80 40H40V22h-16M80 56H30M80 70H44v20h-20M120 40h40V22h16M120 56h50M120 70h36v20h20" />
      <circle cx="24" cy="22" r="2.5" /><circle cx="30" cy="56" r="2.5" /><circle cx="24" cy="90" r="2.5" />
      <circle cx="176" cy="22" r="2.5" /><circle cx="170" cy="56" r="2.5" /><circle cx="176" cy="90" r="2.5" />
      <rect className={s.fill} x="80" y="28" width="40" height="54" rx="5" />
      <rect className={s.chipcore} x="92" y="43" width="16" height="24" rx="2" />
      <path d="M86 28v-6M94 28v-6M106 28v-6M114 28v-6M86 82v6M94 82v6M106 82v6M114 82v6" />
      <path className={s.code} d="M96 52l-4 3 4 3M104 52l4 3-4 3" />
      <circle className={s.twinkle} cx="60" cy="22" r="2" />
      <path className={`${s.twinkle} ${s.d2}`} d="M140 78v6M137 81h6" />
    </>
  ),
};
