import type { Character, MapLayer, MapShape, TableMarker, Wall } from '../types';
import type { TableState } from './campaign';
import { applyCharOps, type Op } from './sync';

/**
 * Ctrl+Z / Ctrl+Y da mesa. Cada mudança que ESTE navegador manda ao servidor (lib/sync.ts) vira uma
 * entrada com o valor de ANTES e o de DEPOIS de cada item que mudou (token, parede, área, mapas,
 * marcadores). Desfazer devolve ao "antes" só o que ainda está como este navegador deixou (o
 * "depois"): se outra pessoa mexeu no mesmo item (ou campo do token) depois, a mudança dela fica.
 *
 * Fica de fora de propósito: chat e rolagens (já foram vistos por todos; desfazer um dado seria
 * trapaça), combate/iniciativa, as configurações da mesa e o que se edita DENTRO da ficha (com a
 * ficha fechada, desfazer um campo dela passaria despercebido; lá dentro vale o Ctrl+Z do campo).
 * Também fica de fora tirar da mesa um token de ficha da biblioteca: a saída desfaz o vínculo no
 * servidor (rota DELETE), e um token recriado só pelo tempo real sumiria ao recarregar.
 */

/** Um item antes e depois (null = não existia / foi apagado). */
export interface Change<T> { before: T | null; after: T | null }

/**
 * Token: inteiro (criado: before null; apagado: after null) ou só os campos que mudaram (o resto
 * do token, como a ficha, fica como estiver). Nos campos, `undefined` = o campo não existia.
 */
export type CharSnap =
  | { whole: Character | null; after: Character | null }
  | { fields: Record<string, unknown>; after: Record<string, unknown> };

export interface HistoryEntry {
  chars: Map<string, CharSnap>;
  walls: Map<string, Change<Wall>>;
  shapes: Map<string, Change<MapShape>>;
  markers: Map<string, Change<TableMarker>>;
  maps?: { before: MapLayer[]; after: MapLayer[] };
  /** Gesto (clique/arraste) em que a mudança aconteceu e a última vez que a entrada cresceu. */
  gesture: number;
  lastAt: number;
}

export const MAX_HISTORY = 100;

type Obj = Record<string, unknown>;

/** Igualdade profunda, sem ligar para a ordem das chaves nem para chaves undefined (como em lib/sync.ts). */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === (b as unknown[]).length && a.every((x, i) => same(x, (b as unknown[])[i]));
  const ka = Object.keys(a).filter(k => (a as Obj)[k] !== undefined);
  const kb = Object.keys(b).filter(k => (b as Obj)[k] !== undefined);
  return ka.length === kb.length && ka.every(k => same((a as Obj)[k], (b as Obj)[k]));
}

const emptyEntry = (gesture: number, at: number): HistoryEntry =>
  ({ chars: new Map(), walls: new Map(), shapes: new Map(), markers: new Map(), gesture, lastAt: at });

/** Campos com valor diferente entre dois objetos. */
const changedKeys = (a: Obj, b: Obj) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => !same(a[k], b[k]));

/** Guarda antes/depois de um item de lista (o primeiro "antes" vale; o "depois" é sempre o último). */
function track<T extends { id: string }>(map: Map<string, Change<T>>, id: string, before: T | null, after: T | null, skip: boolean): boolean {
  const had = map.get(id);
  if (had) { had.after = after; return true; }
  if (skip) return false;
  map.set(id, { before, after });
  return true;
}

/**
 * Acrescenta a uma entrada o antes/depois dos itens que as ops mudaram (o primeiro "antes" de cada
 * item vale: num arraste, é de onde o token saiu). Devolve false se nada ali é desfazível.
 * `outside(id, campo)`: campo mexido fora do histórico (ficha, limpeza de grupo por mudança alheia).
 */
export function recordOps(entry: HistoryEntry, base: TableState, ops: Op[], outside: (id: string, key: string) => boolean = () => false): boolean {
  let any = false;
  for (const op of ops) {
    switch (op.t) {
      case 'char': case 'charDel': {
        const id = op.id;
        const prev = base.characters.find(c => c.id === id);
        const had = entry.chars.get(id);
        // Token de ficha da biblioteca tirado da mesa: não dá para desfazer só pelo tempo real.
        if (op.t === 'charDel' && prev?.libraryId) { entry.chars.delete(id); break; }
        const after = op.t === 'charDel' ? null : (applyCharOps(prev ? [prev] : [], [op]).find(c => c.id === id) ?? null);
        if (had && 'whole' in had) { had.after = after; any = true; break; }
        const snap = had as Extract<CharSnap, { fields: unknown }> | undefined;
        if (op.t === 'charDel' || !prev) {
          // Mexido e apagado na mesma entrada: o "antes" é o token com os campos de antes.
          let before: Character | null = prev ?? null;
          if (prev && snap) {
            const merged = { ...prev } as unknown as Obj;
            for (const [k, v] of Object.entries(snap.fields)) { if (v === undefined) delete merged[k]; else merged[k] = v; }
            before = merged as unknown as Character;
          }
          entry.chars.set(id, { whole: before, after });
          any = true; break;
        }
        // Só os campos mexidos fora da ficha (mapa, botões do token, menu do botão direito).
        const unset = op.unset ?? [];
        const keys = [...Object.keys(op.set), ...unset].filter(k => !outside(id, k));
        if (!keys.length) break;
        const fields = snap ? snap.fields : {};
        const afterFields = snap ? snap.after : {};
        for (const k of keys) {
          if (!(k in fields)) fields[k] = (prev as unknown as Obj)[k];
          afterFields[k] = unset.includes(k) ? undefined : op.set[k];
        }
        entry.chars.set(id, { fields, after: afterFields });
        any = true; break;
      }
      case 'wall': case 'wallDel': {
        const id = op.t === 'wall' ? op.item.id : op.id;
        any = track(entry.walls, id, base.walls.find(w => w.id === id) ?? null, op.t === 'wall' ? op.item : null, false) || any;
        break;
      }
      case 'shape': case 'shapeDel': {
        const id = op.t === 'shape' ? op.item.id : op.id;
        const prev = base.shapes.find(s => s.id === id) ?? null;
        const after = op.t === 'shape' ? op.item : null;
        // Só mudou campo de fora do histórico (ex.: grupo desfeito por mudança de outra pessoa).
        const skip = !!prev && !!after && changedKeys(prev as unknown as Obj, after as unknown as Obj).every(k => outside(id, k));
        any = track(entry.shapes, id, prev, after, skip) || any;
        break;
      }
      case 'maps':
        if (!entry.maps) entry.maps = { before: base.maps, after: op.value };
        else entry.maps.after = op.value;
        any = true; break;
      case 'markers': {
        // O servidor só aceita a lista inteira, mas o histórico guarda cada marcador pelo id.
        const was = new Map(base.markers.map(m => [m.id, m]));
        const now = new Map(op.value.map(m => [m.id, m]));
        for (const id of new Set([...was.keys(), ...now.keys()])) {
          const b = was.get(id) ?? null, a = now.get(id) ?? null;
          if (!same(b, a)) any = track(entry.markers, id, b, a, false) || any;
        }
        break;
      }
      default: break; // chat, combate, configurações: não entram
    }
  }
  return any;
}

/** Nova entrada ou continuação da última (mesmo arraste, ou mudanças coladas no tempo). */
export function entryFor(stack: HistoryEntry[], gesture: number, pointerDown: boolean, now: number): HistoryEntry {
  const last = stack[stack.length - 1];
  const sameGesture = last && last.gesture === gesture && (pointerDown || now - last.lastAt < 3000);
  if (last && (sameGesture || now - last.lastAt < 500)) { last.lastAt = now; return last; }
  const e = emptyEntry(gesture, now);
  stack.push(e);
  if (stack.length > MAX_HISTORY) stack.shift();
  return e;
}

/** O item ainda está como este navegador deixou? (apagado: continua apagado). */
const listMatch = <T>(cur: T | undefined, after: T | null) => (after === null ? !cur : !!cur && same(cur, after));
/**
 * Token inteiro: basta continuar existindo (ou apagado). Desfazer a criação apaga o token mesmo
 * que a ficha dele tenha mudado depois (a ficha fica fora do histórico, e mudaria sempre).
 */
const charMatch = (cur: Character | undefined, after: Character | null) => (after === null ? !cur : !!cur);

/**
 * A entrada "ao contrário", só com o que o desfazer de `e` vai mesmo mudar agora (para refazer).
 * Vazia (entryIsEmpty) = nada de `e` dá mais para desfazer (outros mexeram nos mesmos itens).
 */
export function invertEntry(e: HistoryEntry, cur: TableState): HistoryEntry {
  const inv = emptyEntry(-1, 0);
  const invList = <T extends { id: string }>(saved: Map<string, Change<T>>, list: T[], out: Map<string, Change<T>>) => {
    for (const [id, ch] of saved) {
      const now = list.find(x => x.id === id);
      if (listMatch(now, ch.after) && !same(now ?? null, ch.before)) out.set(id, { before: now ?? null, after: ch.before });
    }
  };
  for (const [id, snap] of e.chars) {
    const now = cur.characters.find(c => c.id === id);
    if ('whole' in snap) {
      if (charMatch(now, snap.after) && !(now === undefined && snap.whole === null)) inv.chars.set(id, { whole: now ?? null, after: snap.whole });
      continue;
    }
    if (!now) continue;
    const n = now as unknown as Obj;
    const fields: Obj = {}, after: Obj = {};
    for (const [k, v] of Object.entries(snap.fields)) {
      if (same(n[k], snap.after[k]) && !same(n[k], v)) { fields[k] = n[k]; after[k] = v; }
    }
    if (Object.keys(fields).length) inv.chars.set(id, { fields, after });
  }
  invList(e.walls, cur.walls, inv.walls);
  invList(e.shapes, cur.shapes, inv.shapes);
  invList(e.markers, cur.markers, inv.markers);
  if (e.maps && same(cur.maps, e.maps.after) && !same(cur.maps, e.maps.before)) inv.maps = { before: cur.maps, after: e.maps.before };
  return inv;
}

/**
 * Põe de volta o "antes" dos itens que ainda estão como o "depois" (null = apaga; item que não
 * existe mais volta ao fim). O que outra pessoa mudou depois fica como está.
 */
export function restoreList<T extends { id: string }>(list: T[], saved: Map<string, Change<T>>, match: (cur: T | undefined, after: T | null) => boolean = listMatch): T[] {
  if (!saved.size) return list;
  const byId = new Map(list.map(x => [x.id, x]));
  const drop = new Set<string>();
  const put = new Map<string, T>();
  const add: T[] = [];
  for (const [id, ch] of saved) {
    const now = byId.get(id);
    if (!match(now, ch.after)) continue;
    if (ch.before === null) { if (now) drop.add(id); } else if (now) put.set(id, ch.before); else add.push(ch.before);
  }
  if (!drop.size && !put.size && !add.length) return list;
  return [...list.filter(x => !drop.has(x.id)).map(x => put.get(x.id) ?? x), ...add];
}

/** Põe de volta os tokens: inteiros, ou só os campos que ainda estão como este navegador deixou. */
export function restoreChars(list: Character[], saved: Map<string, CharSnap>): Character[] {
  if (!saved.size) return list;
  const whole = new Map<string, Change<Character>>();
  for (const [id, snap] of saved) if ('whole' in snap) whole.set(id, { before: snap.whole, after: snap.after });
  return restoreList(list, whole, charMatch).map(c => {
    const snap = saved.get(c.id);
    if (!snap || !('fields' in snap)) return c;
    const cur = c as unknown as Obj;
    const next = { ...cur };
    let changed = false;
    for (const [k, v] of Object.entries(snap.fields)) {
      if (!same(cur[k], snap.after[k])) continue; // outra pessoa mexeu nesse campo depois
      if (v === undefined) delete next[k]; else next[k] = v;
      changed = true;
    }
    return changed ? next as unknown as Character : c;
  });
}

/** Mapas: voltam inteiros, só se ainda estão como este navegador deixou. */
export const restoreMaps = (maps: MapLayer[], saved: HistoryEntry['maps']): MapLayer[] =>
  (saved && same(maps, saved.after) ? saved.before : maps);

export const entryIsEmpty = (e: HistoryEntry) => !e.chars.size && !e.walls.size && !e.shapes.size && !e.markers.size && !e.maps;
