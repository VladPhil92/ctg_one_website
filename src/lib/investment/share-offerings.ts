// Commercial offer ceilings supplied by the owner. These are not live remaining inventory.
export const shareOfferings = [
  { id: 'pisao-mall-plaza', name: 'PISÁO Gastrobar', location: 'Mall Plaza, Cartagena', maxPercent: 30, pricePerPercentCOP: 4_600_000 },
  { id: 'pisao-bocagrande', name: 'PISÁO Gastrobar', location: 'Bocagrande, Cartagena', maxPercent: 50, pricePerPercentCOP: 4_850_000 },
  { id: 'ctg-pub-sincelejo', name: 'CTG Craft Beer PUB', location: 'Sincelejo', maxPercent: 50, pricePerPercentCOP: 3_500_000 },
  { id: 'ctg-suites-floridablanca', name: 'CTG Suites', location: 'Cañaveral, Floridablanca', maxPercent: 30, pricePerPercentCOP: 4_600_000 },
  { id: 'worldmakers', name: 'WorldMakers', location: 'CTG One Technology S.A.S.', maxPercent: 20, pricePerPercentCOP: 10_800_000 },
  { id: 'worldmakers', name: 'World Makers', location: 'Empresa digital', issuer: 'CTG One Technology S.A.S.', description: 'Proyecto de videojuego educativo 3D de mundo abierto que combina exploración, construcción y experimentación científica.', maxPercent: 20, pricePerPercentCOP: 10_800_000 },
  { id: 'big-day-tota', name: 'Hotel Big Day', location: 'Lago de Tota, Cuítiva, Boyacá', issuer: 'CTG Suites S.A.S.', maxPercent: 50, pricePerPercentCOP: 5_300_000 },
] as const;

export const MIN_SHARE_TENTHS = 1;

// Percentages are represented in tenths to avoid floating point rounding.
export function parseShareTenths(value: string, maxPercent: number): number | null {
  const normalized = value.trim().replace(',', '.');
  if (!/^\d+(?:\.\d)?$/.test(normalized)) return null;
  const [whole, decimal = '0'] = normalized.split('.');
  const tenths = Number(whole) * 10 + Number(decimal);
  return Number.isSafeInteger(tenths) && tenths >= MIN_SHARE_TENTHS && tenths <= maxPercent * 10 ? tenths : null;
}

export function sharePriceCOP(pricePerPercentCOP: number, tenths: number): number {
  return pricePerPercentCOP * tenths / 10;
}

export function formatSharePercent(tenths: number): string {
  return (tenths / 10).toLocaleString('es-CO', { maximumFractionDigits: 1 });
}
