import { z } from 'zod';
import { clampSheet, MAX_NAME } from './limits';
import { db } from './db';
import { HttpError } from './http';
import type { TableState } from './state';
import { looksLikeUpload } from './uploads';

/**
 * Biblioteca de personagens: a ficha mora na conta do jogador (tabela "characters") e é A MESMA
 * dentro e fora das mesas. Na mesa, o estado guarda só o "token" daquela ficha (onde está, se está
 * no mapa...) com um libraryId; os dados da ficha (HP, XP, itens, foto...) vêm sempre da biblioteca.
 */

/** Campos que são da mesa (o token), não da ficha. */
export const TOKEN_FIELDS = ['id', 'x', 'y', 'isOnBoard', 'hidden', 'ownerId', 'libraryId', 'conditions', 'dead', 'visionRange', 'groupId'] as const;

type Obj = Record<string, unknown>;

/** Só os dados da ficha (sem os campos do token), com a foto conferida. */
export function sheetData(raw: Obj): Obj {
  const out: Obj = {};
  for (const [k, v] of Object.entries(raw)) if (!(TOKEN_FIELDS as readonly string[]).includes(k)) out[k] = v;
  if (typeof out.avatar !== 'string' || (out.avatar && !looksLikeUpload(out.avatar))) out.avatar = '';
  return clampSheet(out);
}

/** Só os campos do token. */
export function tokenData(raw: Obj): Obj {
  const out: Obj = {};
  for (const k of TOKEN_FIELDS) if (k in raw) out[k] = raw[k];
  return out;
}

export const sheetSchema = z.looseObject({ name: z.string().trim().max(120).optional() });

export const characterName = (data: Obj) =>
  (typeof data.name === 'string' && data.name.trim() ? data.name.trim() : 'Sem nome').slice(0, MAX_NAME);

/** Id do token na mesa para uma ficha da biblioteca. */
export const tokenIdFor = (characterId: string) => `lib-${characterId}`;

/**
 * Estado da mesa como os clientes recebem: tokens da biblioteca com a ficha atual da biblioteca.
 * Fichas que saíram da mesa (ou foram apagadas) somem; fichas trazidas e ainda sem token ganham um.
 */
/** Contas de mestre da mesa: a ficha de um mestre na mesa é token do mestre (sem dono, pode ficar oculta). */
export async function gmIds(tableId: string): Promise<Set<string>> {
  const gms = await db.tableMember.findMany({ where: { tableId, role: 'GM' }, select: { userId: true } });
  return new Set(gms.map((g) => g.userId));
}

/** Campos do token de uma ficha da biblioteca, conforme o dono seja jogador ou o mestre. */
function linkedToken(c: Obj, characterId: string, ownerId: string, gms: Set<string>): Obj {
  const t: Obj = { ...tokenData(c), id: tokenIdFor(characterId), libraryId: characterId };
  if (gms.has(ownerId)) { delete t.ownerId; t.hidden = !!c.hidden; return t; }
  return { ...t, ownerId, hidden: false };
}

export async function withLibrary(tableId: string, state: TableState): Promise<TableState> {
  const links = await db.tableCharacter.findMany({ where: { tableId }, include: { character: true } });
  const gms = await gmIds(tableId);
  const byId = new Map(links.map((l) => [l.characterId, l.character]));
  const chars = (state.characters as Obj[]).filter((c) => typeof c.libraryId !== 'string' || byId.has(c.libraryId));
  const present = new Set(chars.map((c) => c.libraryId).filter(Boolean));
  for (const l of links) if (!present.has(l.characterId)) chars.push(newToken(l.character.id, l.character.ownerId, state, gms.has(l.character.ownerId)));
  return {
    ...state,
    // clampSheet também conserta fichas gravadas antes dos limites existirem.
    characters: chars.map((c) => {
      if (typeof c.libraryId !== 'string') return clampSheet({ ...c });
      const ch = byId.get(c.libraryId)!;
      const t = linkedToken(c, ch.id, ch.ownerId, gms);
      // Token antigo, gravado antes de o alcance ser do token: herda o que estava na ficha (ou 9 m).
      if (t.visionRange === undefined) { const old = (ch.data as Obj).visionRange; t.visionRange = typeof old === 'number' ? old : 9; }
      return clampSheet({ ...(ch.data as Obj), ...t });
    }) as TableState['characters'],
  };
}

/**
 * Antes de gravar o estado que o mestre mandou: tokens da biblioteca guardam só os campos do token
 * (a ficha é salva na biblioteca); fichas trazidas por jogadores que o cliente do mestre ainda não
 * tinha (ele estava com a mesa aberta) não se perdem.
 */
export async function forStorage(tableId: string, incoming: TableState, previous: TableState): Promise<TableState> {
  const links = await db.tableCharacter.findMany({ where: { tableId }, select: { characterId: true, character: { select: { ownerId: true } } } });
  const owner = new Map(links.map((l) => [l.characterId, l.character.ownerId]));
  const gms = await gmIds(tableId);
  // Um cliente com a mesa aberta desde antes pode mandar a versão antiga de uma ficha que já virou
  // ficha da biblioteca: essa versão antiga é descartada (senão a ficha apareceria duas vezes).
  const adopted = previous.adopted ?? {};
  const chars = (incoming.characters as Obj[])
    .filter((c) => typeof c.libraryId === 'string' || !(typeof c.id === 'string' && adopted[c.id]))
    .filter((c) => typeof c.libraryId !== 'string' || owner.has(c.libraryId))
    .map((c) => (typeof c.libraryId === 'string'
      ? linkedToken(c, c.libraryId, owner.get(c.libraryId)!, gms)
      : c));
  const present = new Set(chars.map((c) => c.libraryId).filter(Boolean));
  for (const prev of previous.characters as Obj[]) {
    if (typeof prev.libraryId === 'string' && owner.has(prev.libraryId) && !present.has(prev.libraryId)) {
      chars.push(tokenData(prev));
      present.add(prev.libraryId);
    }
  }
  return { ...incoming, characters: chars as TableState['characters'], adopted: previous.adopted };
}

/** Token novo de uma ficha que acabou de entrar na mesa: no mapa, perto do grupo. */
export function newToken(characterId: string, ownerId: string, state: TableState, ownerIsGM = false): Obj {
  // Personagem do mestre entra como os outros tokens dele: oculto e na bancada.
  if (ownerIsGM) return { id: tokenIdFor(characterId), libraryId: characterId, x: 2, y: 2, isOnBoard: false, hidden: true, visionRange: 9 };
  const party = (state.characters as Obj[]).find((c) => c.ownerId && c.isOnBoard !== false && typeof c.x === 'number' && typeof c.y === 'number');
  const x = party ? (party.x as number) + 1 : 2;
  const y = party ? (party.y as number) : 2;
  return { id: tokenIdFor(characterId), libraryId: characterId, ownerId, x, y, isOnBoard: true, hidden: false, visionRange: 9 };
}

/** Quem pode ler/editar uma ficha: o dono, ou o mestre de uma mesa onde ela está. */
export async function characterAccess(userId: string, characterId: string) {
  const ch = await db.character.findUnique({ where: { id: characterId } });
  if (!ch) throw new HttpError(404, 'Personagem não encontrado.');
  if (ch.ownerId === userId) return { character: ch, isOwner: true };
  const gmLink = await db.tableCharacter.findFirst({
    where: { characterId, table: { members: { some: { userId, role: 'GM' } } } },
    select: { tableId: true },
  });
  if (!gmLink) throw new HttpError(404, 'Personagem não encontrado.');
  return { character: ch, isOwner: false };
}
