/**
 * Limites dos números da ficha. Sem eles, um token de tamanho 1 milhão cobre o mapa de todo mundo.
 * O valor fora da faixa é puxado para o limite (não recusado), para a edição não "travar".
 * Os mesmos valores estão em lib/limits.ts (o site avisa na hora); este é o que vale.
 */
export const SHEET_LIMITS = {
  size: [1 / 1.5, 10],      // casas do grid: de 1 m a 15 m (1,5 m por casa)
  visionRange: [0, 100],    // metros
  initiative: [-20, 20],    // bônus
  armor: [0, 50],           // classe de armadura
  hpMax: [0, 9_999],
  hpCurrent: [-9_999, 9_999],
  hpTemp: [0, 9_999],
} as const satisfies Record<string, readonly [number, number]>;

const ATTR_RANGE = [1, 30] as const;
/** Nome do personagem: mais que isso polui o token, a party e o chat. */
export const MAX_NAME = 20;

type Obj = Record<string, unknown>;

const clamp = (v: number, [min, max]: readonly [number, number]) => Math.min(max, Math.max(min, v));

/** Corrige os números da ficha no próprio objeto (e devolve ele). Valor que não é número fica de fora. */
export function clampSheet<T extends Obj>(o: T): T {
  const rec = o as Obj;
  if (typeof rec.name === 'string' && rec.name.length > MAX_NAME) rec.name = rec.name.slice(0, MAX_NAME);
  for (const [k, range] of Object.entries(SHEET_LIMITS)) {
    if (!(k in rec)) continue;
    const v = rec[k];
    if (typeof v === 'number' && Number.isFinite(v)) rec[k] = clamp(v, range);
    else delete rec[k]; // texto, null, Infinity: volta ao padrão do site
  }
  const attrs = rec.attrs;
  if (attrs && typeof attrs === 'object' && !Array.isArray(attrs)) {
    const fixed: Obj = {};
    for (const [k, v] of Object.entries(attrs as Obj)) {
      if (typeof v === 'number' && Number.isFinite(v)) fixed[k] = clamp(Math.round(v), ATTR_RANGE);
    }
    rec.attrs = fixed;
  } else if ('attrs' in rec) delete rec.attrs;
  return o;
}
