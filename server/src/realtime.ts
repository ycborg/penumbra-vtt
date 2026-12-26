import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, WebSocket, type RawData } from 'ws';
import { z } from 'zod';
import type { Prisma, TableRole } from '@prisma/client';
import { devActAs, SESSION_COOKIE, userFromSessionToken } from './auth';
import { db } from './db';
import { env } from './env';
import { forStorage, withLibrary } from './library';
import { clampSheet } from './limits';
import { computeMapFocus, primaryMapImage, type StoredMap } from './mapFocus';
import { tableStateSchema, type TableState } from './state';
import { looksLikeUpload } from './uploads';

/**
 * TEMPO REAL. Cada mesa aberta vira uma "sala" na memória do servidor:
 * - o servidor guarda o estado da mesa e é o dono dele (o banco é atualizado a cada ~1,5 s);
 * - cada navegador manda pequenas mudanças ("ops": mover token, mensagem no chat, parede nova...);
 * - o servidor confere se quem mandou PODE fazer aquilo (jogador só mexe no que é dele), aplica e
 *   repassa para os outros. Mudança recusada: quem mandou recebe o estado certo de volta.
 *
 * Segurança da conexão: só aceita vinda do próprio site (Origin), com sessão válida (o mesmo
 * cookie do login) e de quem é membro da mesa.
 */

type Obj = Record<string, unknown>;

/** Mudanças que viajam entre navegador e servidor (mesmo formato de lib/sync.ts). */
export type Op =
  | { t: 'char'; id: string; set: Obj; unset?: string[] }
  | { t: 'charDel'; id: string }
  | { t: 'wall'; item: Obj }
  | { t: 'wallDel'; id: string }
  | { t: 'shape'; item: Obj }
  | { t: 'shapeDel'; id: string }
  | { t: 'log'; item: Obj }
  | { t: 'maps'; value: Obj[] }
  | { t: 'markers'; value: Obj[] }
  | { t: 'combat'; value: TableState['combat'] }
  | { t: 'settings'; fogEnabled?: boolean; gridSize?: number };

// --- Validação ---

const id = z.string().min(1).max(100);
/** Tamanho em bytes de um valor em JSON (para barrar objetos gigantes). */
const jsonSize = (v: unknown) => JSON.stringify(v)?.length ?? 0;
const maxJson = (n: number) => (v: unknown) => jsonSize(v) <= n;

/** Campos que o token guarda e que o jogador NÃO pode trocar (nem no próprio token). */
const PLAYER_LOCKED = new Set(['id', 'ownerId', 'libraryId', 'hidden', 'visionRange']);

/** Imagem que o navegador de todos vai carregar: só as enviadas ao próprio site (link de fora entregaria o IP de cada um). */
const ownImage = (v: unknown) => v === undefined || v === null || v === '' || (typeof v === 'string' && looksLikeUpload(v));

/** Limites da ficha inteira depois de juntar as mudanças (cada op é pequena, mas elas se acumulam). */
const MAX_CHAR_BYTES = 64_000;
const MAX_CHAR_KEYS = 150;

const charSet = z.record(z.string().max(60), z.unknown())
  .refine((o) => Object.keys(o).length <= 80, 'Ficha com campos demais.')
  .refine(maxJson(64_000), 'Ficha grande demais.')
  .refine((o) => !('name' in o) || (typeof o.name === 'string' && o.name.length <= 120), 'Nome inválido.')
  .refine((o) => ownImage(o.avatar) && ownImage(o.image), 'Imagem de fora do site.')
  .refine((o) => ['x', 'y'].every((k) => !(k in o) || (typeof o[k] === 'number' && Number.isFinite(o[k] as number) && Math.abs(o[k] as number) <= 100_000)), 'Posição inválida.');

const item = (max: number) => z.looseObject({ id }).refine(maxJson(max), 'Item grande demais.');
const logItem = z.looseObject({
  id,
  sender: z.string().max(120),
  text: z.string().max(4_000),
  type: z.enum(['chat', 'roll', 'system']),
  timestamp: z.number(),
}).refine(maxJson(8_000));

const opSchema = z.discriminatedUnion('t', [
  z.object({ t: z.literal('char'), id, set: charSet, unset: z.array(z.string().max(60)).max(40).optional() }),
  z.object({ t: z.literal('charDel'), id }),
  z.object({ t: z.literal('wall'), item: item(2_000) }),
  z.object({ t: z.literal('wallDel'), id }),
  z.object({ t: z.literal('shape'), item: item(4_000) }),
  z.object({ t: z.literal('shapeDel'), id }),
  z.object({ t: z.literal('log'), item: logItem }),
  z.object({ t: z.literal('maps'), value: tableStateSchema.shape.maps.unwrap().refine((ms) => ms.every((m) => ownImage(m.image)), 'Imagem de fora do site.') }),
  z.object({ t: z.literal('markers'), value: tableStateSchema.shape.markers }),
  z.object({ t: z.literal('combat'), value: tableStateSchema.shape.combat }),
  z.object({ t: z.literal('settings'), fogEnabled: z.boolean().optional(), gridSize: z.number().min(10).max(400).optional() }),
]);

const MAX_OPS_GM = 5_000;
const MAX_OPS_PLAYER = 100;
const clientMessage = z.discriminatedUnion('type', [
  z.object({ type: z.literal('ops'), ops: z.array(z.unknown()).min(1).max(MAX_OPS_GM) }),
  /** Os dados de uma rolagem pararam na tela de quem rolou: hora de mostrar o resultado no chat. */
  z.object({ type: z.literal('rolled'), id: z.string().max(100) }),
  /** Ping: "olhem aqui" num ponto do mapa (em casas). Não fica guardado. `pull` = mestre leva a câmera de todos. */
  z.object({ type: z.literal('ping'), x: z.number().finite().min(-100_000).max(100_000), y: z.number().finite().min(-100_000).max(100_000), pull: z.boolean().optional() }),
]);

/** Pings por pessoa: no máximo 3 a cada 2 s (ninguém metralha a tela dos outros). */
const PING_MAX = 3;
const PING_WINDOW_MS = 2_000;
/** Intervalo mínimo entre dois pings da mesma pessoa (um pouco abaixo do 1 s do navegador, por causa da rede). */
const PING_GAP_MS = 800;

const LIMITS = { characters: 300, walls: 10_000, shapes: 2_000, logs: 500 };
/** Áreas desenhadas por um jogador (o resto do limite fica para o mestre). */
const MAX_SHAPES_PER_PLAYER = 100;
/** Tokens novos que um jogador pode criar na mesa (pet, invocação…), além dos que vêm da biblioteca. */
const MAX_TOKENS_PER_PLAYER = 20;
/** Visão de um token novo de jogador (metros); só o mestre muda depois. */
const PLAYER_NEW_TOKEN_VISION = 9;
/** Mensagem de jogador: bem menor que a do mestre (que manda mapas e paredes em lote). */
const MAX_PLAYER_MESSAGE = 128 * 1024;

// --- Regras de quem pode o quê ---

/** Igualdade profunda, sem ligar para a ordem das chaves (o Postgres reordena as chaves do JSON). */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === (b as unknown[]).length && a.every((x, i) => same(x, (b as unknown[])[i]));
  const ka = Object.keys(a).filter((k) => (a as Obj)[k] !== undefined);
  const kb = Object.keys(b).filter((k) => (b as Obj)[k] !== undefined);
  return ka.length === kb.length && ka.every((k) => same((a as Obj)[k], (b as Obj)[k]));
}

const COORDS = ['x1', 'y1', 'x2', 'y2'];
/** A área nova é a mesma de antes, só em outro lugar (mesmo tamanho; só x1/y1/x2/y2 mudaram). */
function movedOnly(cur: Obj, next: Obj): boolean {
  const keys = new Set([...Object.keys(cur), ...Object.keys(next)]);
  for (const k of keys) if (!COORDS.includes(k) && !same(cur[k], next[k])) return false;
  const num = (o: Obj, k: string) => (typeof o[k] === 'number' && Number.isFinite(o[k] as number) && Math.abs(o[k] as number) <= 100_000 ? (o[k] as number) : NaN);
  const eq = (a: number, b: number) => Math.abs(a - b) < 1e-6;
  const [a, b] = [cur, next].map((o) => COORDS.map((k) => num(o, k)));
  if (b.some(Number.isNaN)) return false;
  return eq(a[2] - a[0], b[2] - b[0]) && eq(a[3] - a[1], b[3] - b[1]);
}

/** Posição de cada token antes do lote de ops (para saber quanto o token andou neste lote). */
type StartPos = Map<string, { x: number; y: number }>;

/**
 * A área andou junto com um token do jogador no mesmo grupo: a distância dela até o token é a
 * mesma de antes (com folga de 1 casa, porque o token encaixa na grade e a área não).
 */
function followsToken(cur: Obj, next: Obj, token: Obj, start: StartPos): boolean {
  const was = start.get(token.id as string);
  const tx = Number(token.x), ty = Number(token.y);
  if (!was || !Number.isFinite(tx) || !Number.isFinite(ty)) return false;
  const offX = Number(cur.x1) - was.x, offY = Number(cur.y1) - was.y;
  return Math.abs(Number(next.x1) - tx - offX) <= 1 && Math.abs(Number(next.y1) - ty - offY) <= 1;
}

/**
 * O jogador só pode usar um groupId que já é todo dele (ou novo, sem itens): senão entraria no
 * grupo de uma área do mestre e poderia movê-la (regra da "opção C" do case 'shape').
 */
function groupIsFreeFor(state: TableState, groupId: unknown, uid: string): boolean {
  if (groupId === undefined || groupId === null || groupId === '') return true; // tirar o grupo é livre
  if (typeof groupId !== 'string') return false;
  const items = [...(state.characters as Obj[]), ...(state.shapes as Obj[])];
  return items.every((i) => i.groupId !== groupId || i.ownerId === uid);
}

const NARRATOR_NAME = 'Narrador das Sombras';

const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR');

/**
 * Nomes que esta pessoa pode usar no chat ("Falando como"): os dos tokens que ela controla.
 * Jogador: os tokens dele. Mestre: os tokens do mestre (sem dono). O nome da conta vale sempre.
 */
export function speakableNames(state: TableState, userId: string, role: TableRole): string[] {
  const names = (state.characters as Obj[])
    .filter((c) => (role === 'GM' ? !c.ownerId : c.ownerId === userId))
    .map((c) => (typeof c.name === 'string' ? c.name.trim().replace(/\s+/g, ' ') : ''))
    .filter(Boolean);
  return [...new Set(names)];
}

/** Nome que vale no chat: o apelido, se ainda é o nome de um token dela; senão o nome da conta. */
export function speakerName(state: TableState, userId: string, role: TableRole, nickname: string | null | undefined, account: string): string {
  const n = nickname?.trim();
  if (!n || norm(n) === norm(account)) return account;
  return speakableNames(state, userId, role).find((x) => norm(x) === norm(n)) ?? account;
}

/**
 * Confere uma op de jogador contra o estado atual. Devolve a op (talvez enxugada) ou null se
 * não pode. O mestre pode tudo (só a validação de formato vale para ele).
 */
function allowForPlayer(state: TableState, op: Op, uid: string, name: string, start: StartPos = new Map()): Op | null {
  const chars = state.characters as Obj[];
  switch (op.t) {
    case 'char': {
      const cur = chars.find((c) => c.id === op.id);
      if (!cur) {
        // Token novo do jogador (pet, invocação): sempre dele, visível, sem biblioteca, visão padrão.
        if (op.set.ownerId !== uid || op.set.libraryId || op.set.hidden) return null;
        if (chars.filter((c) => c.ownerId === uid && !c.libraryId).length >= MAX_TOKENS_PER_PLAYER) return null;
        if ('groupId' in op.set && !groupIsFreeFor(state, op.set.groupId, uid)) return null;
        return { ...op, set: { ...op.set, ownerId: uid, visionRange: PLAYER_NEW_TOKEN_VISION }, unset: [] };
      }
      if (cur.ownerId !== uid) return null; // só os próprios tokens
      const set: Obj = {};
      for (const [k, v] of Object.entries(op.set)) if (!same(cur[k], v)) set[k] = v;
      const unset = (op.unset ?? []).filter((k) => k in cur);
      if ([...Object.keys(set), ...unset].some((k) => PLAYER_LOCKED.has(k))) return null;
      if ('groupId' in set && !groupIsFreeFor(state, set.groupId, uid)) return null;
      return { ...op, set, unset };
    }
    case 'shape': {
      const cur = (state.shapes as Obj[]).find((s) => s.id === op.item.id);
      // Área do mestre presa num token do jogador (mesmo grupo, ex.: aura): o jogador pode só
      // levá-la junto com o token, na mesma distância dele. Cor, tamanho, dono e o resto continuam travados.
      if (cur && !cur.fog && cur.ownerId !== uid && typeof cur.groupId === 'string' && cur.groupId !== ''
        && movedOnly(cur, op.item)
        // Só a aura que segue o token deste jogador (anchorId; em grupo antigo, qualquer token dele no grupo).
        && chars.some((c) => c.ownerId === uid && c.groupId === cur.groupId && (!cur.anchorId || cur.anchorId === c.id) && followsToken(cur, op.item as Obj, c, start))) return op;
      // Névoa (fog) é só do mestre: jogador não cria, não muda e não apaga.
      if (op.item.fog || cur?.fog || op.item.ownerId !== uid || (cur && cur.ownerId !== uid)) return null;
      if (op.item.groupId !== cur?.groupId && !groupIsFreeFor(state, op.item.groupId, uid)) return null;
      if (!cur && (state.shapes as Obj[]).filter((s) => s.ownerId === uid).length >= MAX_SHAPES_PER_PLAYER) return null;
      return op;
    }
    case 'shapeDel': {
      const cur = (state.shapes as Obj[]).find((s) => s.id === op.id);
      return !cur || (cur.ownerId === uid && !cur.fog) ? op : null;
    }
    case 'charDel': {
      // Só os tokens que o jogador criou na mesa (pet, invocação). Ficha da biblioteca sai pela API.
      const cur = chars.find((c) => c.id === op.id);
      return cur && cur.ownerId === uid && !cur.libraryId ? op : null;
    }
    case 'log':
      // Rolagem só o servidor escreve (ele sorteou os dados). Rolagem oculta e o aviso "o mestre
      // rola nas sombras" são coisas do mestre. No chat, o nome é sempre o de quem mandou.
      if (op.item.type === 'roll' || op.item.gmOnly || op.item.playersOnly) return null;
      // O id "roll-..." é o das rolagens do servidor: jogador não pode ocupá-lo (apagaria a real).
      if (typeof op.item.id === 'string' && op.item.id.startsWith('roll-')) return null;
      if (op.item.type === 'chat') return { ...op, item: { ...op.item, sender: name } };
      if (op.item.type === 'system') {
        // Avisos do cliente saem como "Narrador"; qualquer outro remetente vira o nome do jogador.
        if (op.item.sender !== NARRATOR_NAME) return { ...op, item: { ...op.item, sender: name } };
      }
      return op;
    case 'markers': {
      // Jogador cria marcadores, mas não apaga nem muda os que já existem.
      const now = new Map(op.value.map((m) => [m.id, m]));
      const kept = state.markers.every((m) => same(now.get(m.id), m));
      return kept && op.value.length - state.markers.length <= 5 ? op : null;
    }
    default:
      // Paredes, mapas, apagar token, configurações e combate: só o mestre. (A iniciativa do
      // jogador entra pelo servidor, junto com a rolagem: ver queueRoll.)
      return null;
  }
}

/** Aplica uma op (já permitida) no estado. Devolve false se estourar algum limite. */
function apply(state: TableState, op: Op): boolean {
  const chars = state.characters as Obj[];
  switch (op.t) {
    case 'char': {
      const i = chars.findIndex((c) => c.id === op.id);
      if (i < 0) {
        if (chars.length >= LIMITS.characters || typeof op.set.name !== 'string') return false;
        state.characters = [...chars, clampSheet({ ...op.set, id: op.id })] as unknown as TableState['characters'];
        return true;
      }
      const next: Obj = { ...chars[i], ...op.set, id: op.id };
      for (const k of op.unset ?? []) if (k !== 'id') delete next[k];
      clampSheet(next);
      if (typeof next.name !== 'string') return false;
      if (Object.keys(next).length > MAX_CHAR_KEYS || jsonSize(next) > MAX_CHAR_BYTES) return false;
      state.characters = chars.map((c, j) => (j === i ? next : c)) as unknown as TableState['characters'];
      return true;
    }
    case 'charDel':
      state.characters = chars.filter((c) => c.id !== op.id) as TableState['characters'];
      return true;
    case 'wall': case 'shape': {
      const key = op.t === 'wall' ? 'walls' : 'shapes';
      const list = state[key] as Obj[];
      const i = list.findIndex((x) => x.id === op.item.id);
      if (i < 0 && list.length >= LIMITS[key]) return false;
      state[key] = (i < 0 ? [...list, op.item] : list.map((x, j) => (j === i ? op.item : x))) as never;
      return true;
    }
    case 'wallDel': case 'shapeDel': {
      const key = op.t === 'wallDel' ? 'walls' : 'shapes';
      state[key] = (state[key] as Obj[]).filter((x) => x.id !== op.id) as never;
      return true;
    }
    case 'log':
      if ((state.logs as Obj[]).some((l) => l.id === op.item.id)) return true;
      state.logs = [...state.logs, op.item].slice(-LIMITS.logs) as TableState['logs'];
      return true;
    case 'maps':
      state.maps = op.value as TableState['maps'];
      syncPrimaryMap(state);
      return true;
    case 'markers':
      state.markers = op.value as TableState['markers'];
      return true;
    case 'combat':
      state.combat = op.value;
      return true;
    case 'settings':
      if (op.fogEnabled !== undefined) state.fogEnabled = op.fogEnabled;
      if (op.gridSize !== undefined) state.map = { ...state.map, gridSize: op.gridSize };
      syncPrimaryMap(state);
      return true;
  }
}

/** `map.image/scale` repetem o primeiro mapa visível (prévia do hub e arquivos antigos). */
function syncPrimaryMap(state: TableState) {
  if (!state.maps) return;
  const maps = state.maps as StoredMap[];
  const m = maps.find((x) => !x.hidden) ?? maps[0];
  state.map = { ...state.map, image: m?.image ?? null, scale: m ? state.map.gridSize / m.cellPx : 1 };
}

/** O estado como cada um pode ver: jogador não recebe mapas escondidos nem rolagens ocultas. */
export function viewFor(state: TableState, role: TableRole): TableState {
  if (role === 'GM') return state;
  const view = { ...state, logs: state.logs.filter((l) => !(l as Obj).gmOnly) };
  if (state.maps) {
    view.maps = state.maps.filter((m) => !(m as StoredMap).hidden);
    view.map = { ...state.map, image: (view.maps[0] as StoredMap | undefined)?.image ?? null };
  }
  return view;
}

/** Uma op como cada um pode ver (null = esse não recebe). */
function opFor(op: Op, role: TableRole): Op | null {
  if (role === 'GM') return op;
  if (op.t === 'log' && op.item.gmOnly) return null;
  if (op.t === 'maps') return { ...op, value: op.value.filter((m) => !m.hidden) };
  return op;
}

// --- Salas ---

interface Client {
  ws: WebSocket; userId: string; role: TableRole;
  /** Apelido escolhido nesta mesa (nome de um token dela) e nome da conta. No chat vale speakerName. */
  name: string; account: string;
  alive: boolean; tokens: number; last: number;
  /** Última vez que recebeu a mesa inteira por ter mandado algo recusado (e se há outra na fila). */
  lastReject: number; rejectTimer: NodeJS.Timeout | null;
  /** Horário dos últimos pings (limite de frequência). */
  pings: number[];
}

/** Mesa inteira por recusa: no máximo uma a cada 2 s por conexão (pedido pequeno, resposta grande). */
const REJECT_EVERY_MS = 2_000;

const PERSIST_DELAY_MS = 1_500;

class Room {
  clients = new Set<Client>();
  private timer: NodeJS.Timeout | null = null;
  private dirty = false;

  constructor(readonly tableId: string, public state: TableState, private stored: TableState) {}

  send(c: Client, msg: unknown) {
    if (c.ws.readyState === WebSocket.OPEN) c.ws.send(JSON.stringify(msg));
  }

  sendState(c: Client, reason: 'join' | 'reject' | 'replace') {
    this.send(c, { type: 'state', reason, state: viewFor(this.state, c.role) });
  }

  /** Avisa uma recusa (manda a mesa certa), sem deixar virar enxurrada. */
  reject(c: Client) {
    if (c.rejectTimer) return;
    const wait = c.lastReject + REJECT_EVERY_MS - Date.now();
    const go = () => { c.rejectTimer = null; c.lastReject = Date.now(); this.sendState(c, 'reject'); };
    if (wait <= 0) go();
    else c.rejectTimer = setTimeout(go, wait);
  }

  /** Dados 3D de uma rolagem: vão para todos menos quem rolou (não ficam guardados). */
  dice(fromUserId: string, dice: { sides: number; value: number }[]) {
    for (const c of this.clients) if (c.userId !== fromUserId) this.send(c, { type: 'dice', dice, userId: fromUserId });
  }

  /** Ping de alguém: vai para todos os outros na hora. Só o mestre puxa a câmera. */
  ping(from: Client, x: number, y: number, pull: boolean) {
    const now = Date.now();
    from.pings = from.pings.filter((t) => now - t < PING_WINDOW_MS);
    if (from.pings.length >= PING_MAX || now - (from.pings[from.pings.length - 1] ?? 0) < PING_GAP_MS) return;
    from.pings.push(now);
    const msg = { type: 'ping', x, y, userId: from.userId, gm: from.role === 'GM', pull: pull && from.role === 'GM' };
    for (const c of this.clients) if (c !== from) this.send(c, msg);
  }

  /** Repassa ops a todos (menos `except`), cada um com o que pode ver. */
  broadcast(ops: Op[], except?: Client) {
    for (const c of this.clients) {
      if (c === except) continue;
      const mine = ops.map((op) => opFor(op, c.role)).filter((x): x is Op => !!x);
      if (mine.length) this.send(c, { type: 'ops', ops: mine });
    }
  }

  /** Ops vindas de um navegador: confere, aplica, repassa. */
  receive(c: Client, raw: unknown[]) {
    const max = c.role === 'GM' ? MAX_OPS_GM : MAX_OPS_PLAYER;
    let rejected = raw.length > max;
    const applied: Op[] = [];
    const start: StartPos = new Map();
    if (c.role !== 'GM') for (const ch of this.state.characters as Obj[]) start.set(ch.id as string, { x: Number(ch.x), y: Number(ch.y) });
    for (const r of raw.slice(0, max)) {
      const parsed = opSchema.safeParse(r);
      if (!parsed.success) { rejected = true; continue; }
      const op = c.role === 'GM' ? (parsed.data as Op) : allowForPlayer(this.state, parsed.data as Op, c.userId, speakerName(this.state, c.userId, c.role, c.name, c.account), start);
      if (!op) { rejected = true; continue; }
      if (op.t === 'char' && !Object.keys(op.set).length && !op.unset?.length) continue; // nada mudou de fato
      if (!apply(this.state, op)) { rejected = true; continue; }
      applied.push(op);
    }
    if (applied.length) {
      this.broadcast(applied, c);
      this.touch();
    }
    if (rejected) this.reject(c);
  }

  /** Mudança feita pelo próprio servidor (rotas da API): aplica e avisa todo mundo. */
  serverOps(ops: Op[]) {
    for (const op of ops) apply(this.state, op);
    this.broadcast(ops);
    this.touch();
  }

  /** Estado trocado de uma vez (o mestre importou um arquivo): todos recebem o novo. */
  replace(state: TableState, stored: TableState) {
    this.state = state;
    this.stored = stored;
    for (const c of this.clients) this.sendState(c, 'replace');
  }

  private touch() {
    this.dirty = true;
    if (!this.timer) this.timer = setTimeout(() => void this.persist(), PERSIST_DELAY_MS);
  }

  /** Grava no banco (tokens de fichas da biblioteca guardam só os campos do token). */
  async persist() {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    if (!this.dirty) return;
    this.dirty = false;
    try {
      const stored = await forStorage(this.tableId, this.state, this.stored);
      await db.gameTable.update({
        where: { id: this.tableId },
        data: {
          state: stored as Prisma.InputJsonValue,
          mapImage: primaryMapImage(this.state),
          mapFocus: computeMapFocus(this.state) as Prisma.InputJsonValue,
        },
      });
      this.stored = stored;
    } catch (err) {
      console.error(`Falha ao gravar a mesa ${this.tableId}`, err);
      this.touch(); // tenta de novo daqui a pouco
    }
  }

  /** Apaga a sala sem gravar (mesa apagada). */
  dispose() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.dirty = false;
  }
}

const rooms = new Map<string, Room>();
const loading = new Map<string, Promise<Room>>();

/** Estado como o servidor guarda, completado com os campos que mesas antigas não têm. */
function complete(s: TableState): TableState {
  return {
    ...s,
    characters: s.characters ?? [],
    walls: s.walls ?? [],
    shapes: s.shapes ?? [],
    logs: s.logs ?? [],
    markers: s.markers ?? [],
    combat: { ...{ active: false, currentTurnId: null, round: 0, order: [] }, ...s.combat },
  };
}

async function openRoom(tableId: string): Promise<Room> {
  const open = rooms.get(tableId);
  if (open) return open;
  let p = loading.get(tableId);
  if (!p) {
    p = (async () => {
      const t = await db.gameTable.findUnique({ where: { id: tableId }, select: { state: true } });
      if (!t) throw new Error('Mesa não encontrada.');
      const stored = complete(t.state as TableState);
      const room = new Room(tableId, complete(await withLibrary(tableId, stored)), stored);
      rooms.set(tableId, room);
      return room;
    })().finally(() => loading.delete(tableId));
    loading.set(tableId, p);
  }
  return p;
}

/** Sala aberta da mesa (alguém está com ela aberta agora), se houver. */
export const openRoomFor = (tableId: string) => rooms.get(tableId);

/** Alguém trocou o apelido na mesa: o chat passa a usar o nome novo (`name` = apelido ou nome da conta). */
export function renameMember(tableId: string, userId: string, name: string) {
  const room = rooms.get(tableId);
  if (room) for (const c of room.clients) if (c.userId === userId) c.name = name;
}

// --- Rolagens ---

/**
 * Rolagem sorteada pelo servidor esperando os dados pararem na tela de quem rolou. O resultado
 * (mensagem no chat, iniciativa) é escrito aqui, nunca pelo navegador: ninguém forja dado.
 * Se o aviso "parou" não vier (aba fechada, conexão caiu), publica sozinho depois de um tempo.
 */
interface PendingRoll { tableId: string; userId: string; build: (state: TableState) => Op[]; timer: NodeJS.Timeout }
const pendingRolls = new Map<string, PendingRoll>();
const ROLL_FALLBACK_MS = 8_000;

function publishRoll(id: string) {
  const p = pendingRolls.get(id);
  if (!p) return;
  pendingRolls.delete(id);
  clearTimeout(p.timer);
  const room = rooms.get(p.tableId);
  if (room) room.serverOps(p.build(room.state));
}

/** Guarda a rolagem; `build` recebe a mesa no momento de publicar (para a iniciativa entrar na ordem atual). */
export function queueRoll(id: string, tableId: string, userId: string, build: (state: TableState) => Op[]) {
  pendingRolls.set(id, { tableId, userId, build, timer: setTimeout(() => publishRoll(id), ROLL_FALLBACK_MS) });
}

/** Membros mudaram (entrou alguém, trocou o nome...): os navegadores buscam a lista de novo. */
export function notifyMembers(tableId: string) {
  const room = rooms.get(tableId);
  if (room) for (const c of room.clients) room.send(c, { type: 'members' });
}

/** Tira alguém da sala (foi removido da mesa). Código 4403 = não tente reconectar. */
export function kick(tableId: string, userId: string, message: string) {
  const room = rooms.get(tableId);
  if (!room) return;
  for (const c of room.clients) if (c.userId === userId) c.ws.close(4403, message);
}

/** Tira a pessoa de todas as salas abertas (saiu de todos os aparelhos ou apagou a conta). */
export function kickEverywhere(userId: string, message: string) {
  for (const room of rooms.values()) for (const c of room.clients) if (c.userId === userId) c.ws.close(4403, message);
}

/** Mesa apagada: fecha a sala de todos, sem gravar. */
export function closeRoom(tableId: string) {
  const room = rooms.get(tableId);
  if (!room) return;
  room.dispose();
  rooms.delete(tableId);
  for (const c of room.clients) c.ws.close(4403, 'Esta mesa foi apagada.');
}

/** Grava todas as salas (desligando o servidor). */
export const flushAll = () => Promise.all([...rooms.values()].map((r) => r.persist()));

// --- Conexão ---

/** Limite de mensagens por conexão: 30 por segundo, com folga para rajadas. */
const BUCKET = 60;
const REFILL_PER_MS = 30 / 1000;
const MAX_PAYLOAD = 2 * 1024 * 1024;
const WS_PATH = /^\/api\/tables\/([0-9a-f-]{36})\/ws$/i;

function cookieValue(header: string | undefined, name: string): string | undefined {
  for (const part of (header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) {
      try { return decodeURIComponent(part.slice(i + 1).trim()); } catch { return undefined; }
    }
  }
  return undefined;
}

function refuse(socket: Duplex, status: number, text: string) {
  socket.write(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  socket.destroy();
}

export function attachRealtime(server: Server) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD });

  server.on('upgrade', async (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    try {
      const url = new URL(req.url ?? '/', 'http://x');
      const match = WS_PATH.exec(url.pathname);
      if (!match) return refuse(socket, 404, 'Not Found');
      // Outro site não pode abrir uma conexão usando o login de quem visita (CSWSH).
      if (req.headers.origin !== env.APP_ORIGIN) return refuse(socket, 403, 'Forbidden');
      const real = await userFromSessionToken(cookieValue(req.headers.cookie, SESSION_COOKIE));
      if (!real) return refuse(socket, 401, 'Unauthorized');
      const user = await devActAs(real, url.searchParams.get('as'));
      const tableId = match[1].toLowerCase();
      const member = await db.tableMember.findUnique({ where: { tableId_userId: { tableId, userId: user.id } } });
      if (!member) return refuse(socket, 404, 'Not Found');
      const room = await openRoom(tableId);
      const name = member.nickname?.trim() || user.displayName;
      wss.handleUpgrade(req, socket, head, (ws) => join(room, ws, user.id, member.role, name, user.displayName));
    } catch (err) {
      console.error('Falha ao abrir o tempo real', err);
      refuse(socket, 500, 'Internal Server Error');
    }
  });

  // Conexão que parou de responder (wi-fi caiu, aba congelada) é encerrada.
  const heartbeat = setInterval(() => {
    for (const room of rooms.values()) {
      for (const c of room.clients) {
        if (!c.alive) { c.ws.terminate(); continue; }
        c.alive = false;
        c.ws.ping();
      }
    }
  }, 30_000);
  server.on('close', () => clearInterval(heartbeat));
}

function join(room: Room, ws: WebSocket, userId: string, role: TableRole, name: string, account: string) {
  const c: Client = { ws, userId, role, name, account, alive: true, tokens: BUCKET, last: Date.now(), lastReject: 0, rejectTimer: null, pings: [] };
  room.clients.add(c);
  room.sendState(c, 'join');

  ws.on('pong', () => { c.alive = true; });
  ws.on('message', (data: RawData, isBinary: boolean) => {
    const now = Date.now();
    c.tokens = Math.min(BUCKET, c.tokens + (now - c.last) * REFILL_PER_MS);
    c.last = now;
    if (c.tokens < 1) return ws.close(4429, 'Mensagens demais. Reconectando…');
    c.tokens -= 1;
    if (isBinary) return;
    const text = data.toString();
    if (c.role !== 'GM' && text.length > MAX_PLAYER_MESSAGE) return room.reject(c);
    let msg: unknown;
    try { msg = JSON.parse(text); } catch { return; }
    const parsed = clientMessage.safeParse(msg);
    if (!parsed.success) return room.reject(c);
    if (parsed.data.type === 'rolled') {
      const p = pendingRolls.get(parsed.data.id);
      if (p && p.userId === c.userId && p.tableId === room.tableId) publishRoll(parsed.data.id);
      return;
    }
    if (parsed.data.type === 'ping') return room.ping(c, parsed.data.x, parsed.data.y, !!parsed.data.pull);
    try {
      room.receive(c, parsed.data.ops);
    } catch (err) {
      console.error('Falha ao aplicar mudanças da mesa', err);
      room.reject(c);
    }
  });
  ws.on('close', () => {
    if (c.rejectTimer) clearTimeout(c.rejectTimer);
    room.clients.delete(c);
    if (room.clients.size) return;
    // Último a sair: grava e libera a memória (se ninguém entrou nesse meio-tempo).
    void room.persist().then(() => {
      if (!room.clients.size && rooms.get(room.tableId) === room) rooms.delete(room.tableId);
    });
  });
}
