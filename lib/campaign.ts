import { Character, ChatMessage, MapLayer, MapShape, TableMarker, Wall } from '../types';
import { uploadDataUrl } from './images';
import { clampSheet } from './limits';

/**
 * Estado de uma mesa: o que o mapa precisa para abrir. Fica no servidor (server/src/state.ts
 * confere o mesmo formato) e também é o conteúdo do arquivo .json de Exportar/Importar.
 */
export interface TableState {
  /**
   * Grade da mesa. `image` e `scale` repetem o primeiro mapa visível (a prévia do hub e arquivos
   * antigos usam); quem manda são os `maps`.
   */
  map: { image: string | null; scale: number; gridSize: number };
  /** Os mapas da mesa, de baixo para cima. */
  maps: MapLayer[];
  fogEnabled: boolean;
  characters: Character[];
  walls: Wall[];
  shapes: MapShape[];
  logs: ChatMessage[];
  combat: Combat;
  /** Marcadores criados pela mesa (aparecem junto das condições). */
  markers: TableMarker[];
}

/** Combate: quem rolou iniciativa (e quanto), de quem é a vez e em que rodada. */
export interface Combat {
  active: boolean;
  currentTurnId: string | null;
  round: number;
  order: { id: string; value: number }[];
}

export const MAX_LOGS = 500;

const isObj = (v: unknown): v is Record<string, any> => typeof v === 'object' && v !== null;
const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

/** Valida e completa um estado vindo de fora (servidor ou arquivo). Null se não parecer uma mesa. */
export function normalizeTableState(raw: unknown): TableState | null {
  if (!isObj(raw) || !Array.isArray(raw.characters)) return null;
  const map = isObj(raw.map) ? raw.map : {};
  const combat = isObj(raw.combat) ? raw.combat : {};
  const logs = Array.isArray(raw.logs) ? raw.logs : [];
  const gridSize = Math.max(20, num(map.gridSize, 50));
  const image = typeof map.image === 'string' ? map.image : null;
  const scale = num(map.scale, 1) > 0 ? num(map.scale, 1) : 1;
  const maps: MapLayer[] = Array.isArray(raw.maps)
    ? raw.maps.filter((m: unknown) => isObj(m) && typeof m.id === 'string' && typeof m.image === 'string').map((m: Record<string, any>) => ({
        id: m.id,
        name: typeof m.name === 'string' && m.name.trim() ? m.name : 'Mapa',
        image: m.image,
        x: num(m.x, 0),
        y: num(m.y, 0),
        cellPx: num(m.cellPx, gridSize) > 0 ? num(m.cellPx, gridSize) : gridSize,
        w: Math.max(0, num(m.w, 0)),
        h: Math.max(0, num(m.h, 0)),
        hidden: m.hidden === true,
        aboveWalls: m.aboveWalls === true,
      }))
    // Mesas de antes dos vários mapas: o mapa único vira o primeiro, no mesmo lugar e tamanho.
    : image ? [{ id: 'mapa-1', name: 'Mapa principal', image, x: 0, y: 0, cellPx: gridSize / scale, w: 0, h: 0 }] : [];
  return {
    map: { image, scale, gridSize },
    maps,
    // Saves antigos (antes do servidor) não tinham esse campo: névoa ligada por padrão.
    fogEnabled: raw.fogEnabled !== false,
    characters: raw.characters.filter((c: unknown) => isObj(c) && typeof c.id === 'string').map((c: Character) => clampSheet(c)),
    walls: Array.isArray(raw.walls) ? raw.walls : [],
    shapes: Array.isArray(raw.shapes) ? raw.shapes : [],
    // Mensagens antigas do "Sistema" passam a ser do Narrador das Sombras.
    logs: logs.slice(-MAX_LOGS).map((l: any) => (isObj(l) && l.sender === 'Sistema' ? { ...l, sender: 'Narrador das Sombras' } : l)),
    combat: {
      active: combat.active === true,
      currentTurnId: typeof combat.currentTurnId === 'string' ? combat.currentTurnId : null,
      round: Math.max(0, Math.round(num(combat.round, 0))),
      order: Array.isArray(combat.order)
        ? combat.order.filter((o: unknown) => isObj(o) && typeof o.id === 'string' && typeof o.value === 'number').map((o: Record<string, any>) => ({ id: o.id, value: Math.round(o.value) }))
        : [],
    },
    markers: Array.isArray(raw.markers)
      ? raw.markers.filter((m: unknown) => isObj(m) && typeof m.id === 'string' && typeof m.name === 'string' && typeof m.icon === 'string' && typeof m.color === 'string')
          .map((m: Record<string, any>) => ({ id: m.id, name: m.name, icon: m.icon, color: m.color }))
      : [],
  };
}

/**
 * Arquivos exportados antes do servidor traziam o mapa e os avatares embutidos (base64).
 * Antes de gravar na mesa, essas imagens viram arquivos no servidor.
 */
export async function uploadEmbeddedImages(state: TableState): Promise<TableState> {
  const up = (v: string | null) => (v && v.startsWith('data:') ? uploadDataUrl(v) : Promise.resolve(v));
  const image = await up(state.map.image);
  const characters = await Promise.all(state.characters.map(async c => ({ ...c, avatar: (await up(c.avatar)) ?? '' })));
  const maps = await Promise.all(state.maps.map(async m => (m.image === state.map.image ? { ...m, image: image ?? m.image } : { ...m, image: (await up(m.image)) ?? m.image })));
  return { ...state, map: { ...state.map, image }, maps, characters };
}

/** O que repetir em `map.image`/`map.scale`: o primeiro mapa visível (ou o primeiro de todos). */
export function primaryMap(maps: MapLayer[], gridSize: number): { image: string | null; scale: number } {
  const m = maps.find(x => !x.hidden) ?? maps[0];
  return m ? { image: m.image, scale: gridSize / m.cellPx } : { image: null, scale: 1 };
}
