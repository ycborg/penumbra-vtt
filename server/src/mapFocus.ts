import type { TableState } from './state';
import { looksLikeUpload } from './uploads';

/** Prévia do mapa no hub: imagem principal e onde está o token de cada jogador. */
/** Posição do token de cada jogador no mapa, em pixels do mapa (guardada a cada salvamento). */
export type FocusToken = { x: number; y: number; size: number; color: string; avatar: string | null; image?: string; scale?: number };
export type MapFocus = { scale: number; grid: number; tokens: Record<string, FocusToken> };
export type StoredMap = { image: string; x: number; y: number; cellPx: number; w: number; h: number; hidden?: boolean };

/** Mapas visíveis aos jogadores (os escondidos o mestre ainda está preparando). */
export const visibleMaps = (state: TableState) => ((state.maps ?? []) as StoredMap[]).filter((m) => !m.hidden);

/** Primeiro mapa visível: é o que aparece na prévia do mestre no hub. */
export function primaryMapImage(state: TableState): string | null {
  if (!state.maps) return state.map.image;
  return visibleMaps(state)[0]?.image ?? (state.maps[0] as StoredMap | undefined)?.image ?? null;
}

export function computeMapFocus(state: TableState): MapFocus {
  const grid = state.map.gridSize;
  const maps = visibleMaps(state);
  const tokens: MapFocus['tokens'] = {};
  for (const c of state.characters as Record<string, unknown>[]) {
    const owner = c.ownerId, x = c.x, y = c.y;
    if (typeof owner !== 'string' || tokens[owner] || c.hidden === true || c.isOnBoard === false) continue;
    if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) continue;
    const size = typeof c.size === 'number' && c.size > 0 && c.size <= 10 ? c.size : 1;
    const color = typeof c.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(c.color) ? c.color : '#71717a';
    // Avatar só se for um upload nosso (nada de URL externa no hub dos outros).
    const avatar = typeof c.avatar === 'string' && looksLikeUpload(c.avatar) ? c.avatar : null;
    const wx = x * grid + grid / 2, wy = y * grid + grid / 2;
    if (!state.maps) { tokens[owner] = { x: wx, y: wy, size, color, avatar }; continue; }
    // Vários mapas: a prévia usa o mapa (visível) onde o token está, de cima para baixo.
    const on = [...maps].reverse().find((m) => {
      const k = grid / m.cellPx;
      return m.w > 0 && m.h > 0 && wx >= m.x * grid && wx <= m.x * grid + m.w * k && wy >= m.y * grid && wy <= m.y * grid + m.h * k;
    });
    if (!on) continue;
    tokens[owner] = { x: wx - on.x * grid, y: wy - on.y * grid, size, color, avatar, image: on.image, scale: grid / on.cellPx };
  }
  return { scale: state.map.scale, grid, tokens };
}
