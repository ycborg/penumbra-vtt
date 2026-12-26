import type { Character } from '../types';

/**
 * Limites dos números da ficha (iguais aos de server/src/limits.ts, que é quem decide de verdade).
 * Aqui servem para o campo já mostrar o valor corrigido na hora, sem esperar o servidor.
 */
export const SHEET_LIMITS = {
  size: [1 / 1.5, 10], // casas: de 1 m a 15 m (1,5 m por casa)
  visionRange: [0, 100],
  initiative: [-20, 20],
  armor: [0, 50],
  hpMax: [0, 9_999],
  hpCurrent: [-9_999, 9_999],
  hpTemp: [0, 9_999],
} as const;

/**
 * Tamanho do personagem: a ficha mostra em metros (altura) e guarda em casas. 1,5 m = 1 casa, então o
 * limite de 2/3 a 10 casas é de 1 a 15 m.
 */
export const METERS_PER_CELL = 1.5;

/** Nome do personagem (o servidor corta no mesmo tamanho). */
export const MAX_NAME = 20;

const clamp = (v: number, [min, max]: readonly [number, number]) => Math.min(max, Math.max(min, v));

/** Puxa para dentro dos limites os números de uma edição (ou de uma ficha inteira). */
export function clampSheet<T extends Partial<Character>>(o: T): T {
  const out: Record<string, unknown> = { ...o };
  if (typeof out.name === 'string' && out.name.length > MAX_NAME) out.name = out.name.slice(0, MAX_NAME);
  for (const [k, range] of Object.entries(SHEET_LIMITS)) {
    const v = out[k];
    if (typeof v === 'number') out[k] = Number.isFinite(v) ? clamp(v, range) : range[0];
  }
  if (o.attrs) {
    out.attrs = Object.fromEntries(Object.entries(o.attrs).map(([k, v]) => [k, typeof v === 'number' && Number.isFinite(v) ? clamp(Math.round(v), [1, 30]) : 10]));
  }
  return out as T;
}
