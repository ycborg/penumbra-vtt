import type { Character, MapShape } from '../types';

/** Centro da área, em casas (círculo: o centro; retângulo: o meio). */
const shapeCenter = (sh: MapShape) => (sh.type === 'circle' ? { x: sh.x1, y: sh.y1 } : { x: (sh.x1 + sh.x2) / 2, y: (sh.y1 + sh.y2) / 2 });

/** Dos tokens, o que tem o centro mais perto do centro da área (o que está "dentro" da aura). */
export function nearestToken<T extends Character>(sh: MapShape, tokens: T[]): T | undefined {
  const c = shapeCenter(sh);
  let best: T | undefined, bestD = Infinity;
  for (const t of tokens) {
    const s = Math.max(1, t.size || 1);
    const d = Math.hypot(t.x + s / 2 - c.x, t.y + s / 2 - c.y);
    if (d < bestD) { best = t; bestD = d; }
  }
  return best;
}

/**
 * Token "dono" de uma área presa a um grupo (a aura): ela anda junto só com ele, some quando ele vai
 * para a bancada e volta com ele. É o token marcado ao agrupar (`anchorId`); em grupos antigos, sem
 * essa marca, vale o token do grupo mais perto do centro da área.
 */
export function anchorOf(sh: MapShape, chars: Character[]): Character | undefined {
  if (!sh.groupId || sh.fog) return undefined;
  const mates = chars.filter(c => c.groupId === sh.groupId);
  if (!mates.length) return undefined;
  return mates.find(c => c.id === sh.anchorId) ?? nearestToken(sh, mates.filter(c => c.isOnBoard !== false)) ?? mates[0];
}
