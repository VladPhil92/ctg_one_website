/**
 * Formato colombiano de cifras en pesos: 100 · 1.000 · 10.000 · 100.000 · 1'000.000.
 * Solo presentación: el valor numérico autoritativo nunca se deriva del texto formateado
 * salvo mediante parseAmountDigits (solo dígitos).
 */
export function groupCopDigits(digits: string): string {
  const clean = digits.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  let out = '';
  for (let i = 0; i < clean.length; i += 1) {
    const fromRight = clean.length - i;
    if (i > 0 && fromRight % 3 === 0) out += fromRight === 6 ? "'" : '.';
    out += clean[i];
  }
  return out;
}

/** Texto del campo → solo dígitos (acepta puntos, apóstrofes y espacios pegados). */
export function parseAmountDigits(text: string): string {
  return text.replace(/\D/g, '');
}

// Sin cambios a propósito: el contrato (texto legal con hash) usa este formateador.
export const formatCOP = (amount: number) => `COP ${amount.toLocaleString('es-CO')}`;
