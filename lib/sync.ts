import type { Character, ChatMessage, MapLayer, MapShape, TableMarker, Wall } from '../types';
import type { Combat, TableState } from './campaign';

/**
 * TEMPO REAL, lado do navegador. A ideia é simples:
 * - `base` é a mesa como o servidor a conhece (até onde este navegador sabe);
 * - a cada mudança na tela, comparamos a mesa atual com a `base` e mandamos só a diferença
 *   ("ops": token X foi para tal casa, mensagem nova no chat, parede apagada...);
 * - o que chega dos outros é aplicado na `base` e na tela do mesmo jeito.
 * Assim o resto do código continua mexendo no estado normalmente, sem saber do servidor.
 * O formato das ops é o mesmo do servidor (server/src/realtime.ts).
 */

type Obj = Record<string, unknown>;

export type Op =
  | { t: 'char'; id: string; set: Obj; unset?: string[] }
  | { t: 'charDel'; id: string }
  | { t: 'wall'; item: Wall }
  | { t: 'wallDel'; id: string }
  | { t: 'shape'; item: MapShape }
  | { t: 'shapeDel'; id: string }
  | { t: 'log'; item: ChatMessage }
  | { t: 'maps'; value: MapLayer[] }
  | { t: 'markers'; value: TableMarker[] }
  | { t: 'combat'; value: Combat }
  | { t: 'settings'; fogEnabled?: boolean; gridSize?: number };

type Obj0 = Record<string, unknown>;
/** Igualdade profunda, sem ligar para a ordem das chaves (o servidor pode devolvê-las em outra ordem). */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === (b as unknown[]).length && a.every((x, i) => same(x, (b as unknown[])[i]));
  const ka = Object.keys(a).filter(k => (a as Obj0)[k] !== undefined);
  const kb = Object.keys(b).filter(k => (b as Obj0)[k] !== undefined);
  return ka.length === kb.length && ka.every(k => same((a as Obj0)[k], (b as Obj0)[k]));
}

/** Diferença entre duas listas de itens com id (paredes, áreas). */
function diffList<T extends { id: string }>(base: T[], cur: T[], put: (item: T) => Op, del: (id: string) => Op): Op[] {
  if (base === cur) return [];
  const ops: Op[] = [];
  const before = new Map(base.map(x => [x.id, x]));
  const ids = new Set<string>();
  for (const x of cur) {
    ids.add(x.id);
    const b = before.get(x.id);
    if (b !== x && !same(b, x)) ops.push(put(x));
  }
  for (const x of base) if (!ids.has(x.id)) ops.push(del(x.id));
  return ops;
}

/** O que mudou de `base` para `cur`, em ops. */
export function diffState(base: TableState, cur: TableState): Op[] {
  const ops: Op[] = [];

  if (base.characters !== cur.characters) {
    const before = new Map(base.characters.map(c => [c.id, c]));
    const ids = new Set<string>();
    for (const c of cur.characters) {
      ids.add(c.id);
      const b = before.get(c.id) as unknown as Obj | undefined;
      if (b === (c as unknown)) continue;
      if (!b) { ops.push({ t: 'char', id: c.id, set: { ...c } }); continue; }
      const set: Obj = {};
      const unset: string[] = [];
      for (const [k, v] of Object.entries(c)) {
        if (v === undefined) { if (b[k] !== undefined) unset.push(k); continue; }
        if (!same(b[k], v)) set[k] = v;
      }
      for (const k of Object.keys(b)) if (b[k] !== undefined && !(k in c)) unset.push(k);
      if (Object.keys(set).length || unset.length) ops.push({ t: 'char', id: c.id, set, ...(unset.length ? { unset } : {}) });
    }
    for (const c of base.characters) if (!ids.has(c.id)) ops.push({ t: 'charDel', id: c.id });
  }

  ops.push(...diffList(base.walls, cur.walls, item => ({ t: 'wall', item }), id => ({ t: 'wallDel', id })));
  ops.push(...diffList(base.shapes, cur.shapes, item => ({ t: 'shape', item }), id => ({ t: 'shapeDel', id })));

  if (base.logs !== cur.logs) {
    // O chat só cresce: manda as mensagens novas (as que são só deste navegador ficam aqui).
    const known = new Set(base.logs.map(l => l.id));
    for (const l of cur.logs) if (!known.has(l.id) && !l.local) ops.push({ t: 'log', item: l });
  }

  if (base.maps !== cur.maps && !same(base.maps, cur.maps)) ops.push({ t: 'maps', value: cur.maps });
  if (base.markers !== cur.markers && !same(base.markers, cur.markers)) ops.push({ t: 'markers', value: cur.markers });
  if (base.combat !== cur.combat && !same(base.combat, cur.combat)) ops.push({ t: 'combat', value: cur.combat });
  if (base.fogEnabled !== cur.fogEnabled || base.map.gridSize !== cur.map.gridSize) {
    ops.push({
      t: 'settings',
      ...(base.fogEnabled !== cur.fogEnabled ? { fogEnabled: cur.fogEnabled } : {}),
      ...(base.map.gridSize !== cur.map.gridSize ? { gridSize: cur.map.gridSize } : {}),
    });
  }
  return ops;
}

// --- Aplicar ops (as mesmas funções servem para a base e para a tela) ---

export function applyCharOps(chars: Character[], ops: Op[]): Character[] {
  let out = chars;
  for (const op of ops) {
    if (op.t === 'charDel') { out = out.filter(c => c.id !== op.id); continue; }
    if (op.t !== 'char') continue;
    const i = out.findIndex(c => c.id === op.id);
    if (i < 0) { out = [...out, { ...op.set, id: op.id } as unknown as Character]; continue; }
    const next = { ...out[i], ...op.set } as Obj;
    for (const k of op.unset ?? []) delete next[k];
    out = out.map((c, j) => (j === i ? next as unknown as Character : c));
  }
  return out;
}

function applyListOps<T extends { id: string }>(list: T[], ops: Op[], put: Op['t'], del: Op['t']): T[] {
  let out = list;
  for (const op of ops) {
    if (op.t === put) {
      const item = (op as unknown as { item: T }).item;
      const i = out.findIndex(x => x.id === item.id);
      out = i < 0 ? [...out, item] : out.map((x, j) => (j === i ? item : x));
    } else if (op.t === del) {
      const id = (op as unknown as { id: string }).id;
      out = out.filter(x => x.id !== id);
    }
  }
  return out;
}

export const applyWallOps = (walls: Wall[], ops: Op[]) => applyListOps(walls, ops, 'wall', 'wallDel');
export const applyShapeOps = (shapes: MapShape[], ops: Op[]) => applyListOps(shapes, ops, 'shape', 'shapeDel');

export function applyLogOps(logs: ChatMessage[], ops: Op[], max: number): ChatMessage[] {
  const fresh = ops.filter((o): o is Extract<Op, { t: 'log' }> => o.t === 'log').map(o => o.item);
  if (!fresh.length) return logs;
  const known = new Set(logs.map(l => l.id));
  const add = fresh.filter(l => !known.has(l.id));
  return add.length ? [...logs, ...add].slice(-max) : logs;
}

type WholeValues = { maps: MapLayer[]; markers: TableMarker[]; combat: Combat };

/** Último valor de uma op "inteira" (mapas, marcadores, combate) no lote, se houver. */
export function lastValue<K extends keyof WholeValues>(ops: Op[], t: K): WholeValues[K] | undefined {
  let v: WholeValues[K] | undefined;
  for (const op of ops) if (op.t === t) v = (op as unknown as { value: WholeValues[K] }).value;
  return v;
}

export function lastSettings(ops: Op[]): { fogEnabled?: boolean; gridSize?: number } {
  const out: { fogEnabled?: boolean; gridSize?: number } = {};
  for (const op of ops) if (op.t === 'settings') {
    if (op.fogEnabled !== undefined) out.fogEnabled = op.fogEnabled;
    if (op.gridSize !== undefined) out.gridSize = op.gridSize;
  }
  return out;
}

export function applyOps(state: TableState, ops: Op[], maxLogs: number): TableState {
  const s = lastSettings(ops);
  return {
    ...state,
    map: s.gridSize !== undefined ? { ...state.map, gridSize: s.gridSize } : state.map,
    fogEnabled: s.fogEnabled ?? state.fogEnabled,
    characters: applyCharOps(state.characters, ops),
    walls: applyWallOps(state.walls, ops),
    shapes: applyShapeOps(state.shapes, ops),
    logs: applyLogOps(state.logs, ops, maxLogs),
    maps: lastValue(ops, 'maps') ?? state.maps,
    markers: lastValue(ops, 'markers') ?? state.markers,
    combat: lastValue(ops, 'combat') ?? state.combat,
  };
}

// --- Conexão ---

export type ServerMessage =
  | { type: 'state'; reason: 'join' | 'reject' | 'replace'; state: unknown }
  | { type: 'ops'; ops: Op[] }
  | { type: 'members' }
  | { type: 'dice'; dice: { sides: number; value: number }[]; userId?: string }
  /** Ping de alguém (em casas). `pull`: o mestre leva a câmera de todos até o ponto. */
  | { type: 'ping'; x: number; y: number; userId: string; gm: boolean; pull: boolean };

/** Endereço do tempo real da mesa (no modo de teste "ver como", conecta como o jogador). */
export function syncUrl(tableId: string, actAs: string | null): string {
  const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
  const as = actAs ? `?as=${encodeURIComponent(actAs)}` : '';
  return `${proto}://${window.location.host}/api/tables/${tableId}/ws${as}`;
}
