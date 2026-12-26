import { Router, type Request } from 'express';
import express from 'express';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import { randomInt, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { Prisma, type GameTable, type TableRole, type User } from '@prisma/client';
import { currentUser, randomToken, requireUser } from '../auth';
import { db } from '../db';
import { HttpError, parse, uuidParam } from '../http';
import { emptyTableState, tableStateSchema, type TableState } from '../state';
import { isOwnUpload } from '../uploads';
import { computeMapFocus, primaryMapImage, type MapFocus, type StoredMap } from '../mapFocus';
import { forStorage, newToken, sheetData, sheetSchema, characterName, tokenData, tokenIdFor, withLibrary } from '../library';
import { MAX_CHARACTERS } from './characters';
import { MAX_NAME } from '../limits';
import { assignMissingColors, PLAYER_COLORS } from '../colors';
import { closeRoom, kick, notifyMembers, openRoomFor, queueRoll, renameMember, speakableNames, speakerName, viewFor, type Op } from '../realtime';

/**
 * Mesas, membros e convites. Regra de ouro: quem decide o que cada um pode fazer é o servidor.
 * - Só membros enxergam uma mesa. Para quem não é membro, a mesa "não existe" (404), assim
 *   ninguém descobre ids de mesas alheias testando.
 * - Só o mestre (quem criou) edita, troca o convite, remove jogadores, apaga e grava o mapa.
 */
export const tableRoutes = Router();
tableRoutes.use(requireUser);

const MAX_MEMBERS = 30;
const MAX_TABLES_OWNED = 50;
const BCRYPT_COST = 10;

/**
 * Código do convite: 32 caracteres aleatórios (192 bits). Chutar um código válido é tão
 * improvável quanto adivinhar uma chave de criptografia; e com senha, ainda precisa dela.
 */
const newInviteCode = () => randomToken(24);
const PAGE_SIZE = 15;

type TableWithCount = Pick<GameTable, 'id' | 'name' | 'coverImage' | 'mapImage' | 'mapFocus' | 'visionEnabled' | 'passwordHash' | 'updatedAt'> & {
  owner: Pick<User, 'displayName'>;
  _count: { members: number };
};

const includeSummary = {
  owner: { select: { displayName: true } },
  _count: { select: { members: true } },
} satisfies Prisma.GameTableInclude;

/** Só as colunas do card (sem o estado do mapa, que pode ser grande). */
const selectSummary = {
  id: true, name: true, coverImage: true, mapImage: true, mapFocus: true, visionEnabled: true, passwordHash: true, updatedAt: true,
  ...includeSummary,
} satisfies Prisma.GameTableSelect;

/** O que o hub mostra num card. */
/**
 * Prévia do mapa no card. Mestre: o mapa inteiro. Jogador: o mapa centrado no token dele
 * (sem token no mapa, sem prévia).
 */
function preview(t: TableWithCount, role: TableRole, userId?: string) {
  if (role === 'GM') return { mapPreview: t.mapImage, mapFocus: null };
  const focus = t.mapFocus as MapFocus | null;
  const token = userId ? focus?.tokens?.[userId] : undefined;
  const image = token?.image ?? t.mapImage;
  if (!focus || !token || !image) return { mapPreview: null, mapFocus: null };
  const { image: _img, scale, ...pos } = token;
  return { mapPreview: image, mapFocus: { ...pos, scale: scale ?? focus.scale, grid: focus.grid ?? 50 } };
}

function summary(t: TableWithCount, role: TableRole, lastOpenedAt?: Date, userId?: string) {
  return {
    id: t.id,
    name: t.name,
    coverImage: t.coverImage,
    ...preview(t, role, userId),
    role,
    ownerName: t.owner.displayName,
    memberCount: t._count.members,
    hasPassword: !!t.passwordHash,
    visionEnabled: t.visionEnabled,
    updatedAt: t.updatedAt,
    lastOpenedAt: lastOpenedAt ?? null,
  };
}

/** Mesa + papel do usuário nela. Quem não é membro recebe 404. */
async function membership(req: Request, tableId: unknown) {
  const id = uuidParam(tableId);
  const user = currentUser(req);
  const member = await db.tableMember.findUnique({
    where: { tableId_userId: { tableId: id, userId: user.id } },
    include: { table: { include: includeSummary } },
  });
  if (!member) throw new HttpError(404, 'Mesa não encontrada.');
  return member;
}

async function asGM(req: Request, tableId: unknown) {
  const m = await membership(req, tableId);
  if (m.role !== 'GM') throw new HttpError(403, 'Só o mestre da mesa pode fazer isso.');
  return m;
}

// Até 20 letras, como os personagens e os mapas (o que vier maior é cortado).
const nameSchema = z.string().trim().min(1, 'Dê um nome para a mesa.').max(200).transform((s) => s.slice(0, MAX_NAME).trim());
const passwordSchema = z.string().min(4, 'A senha precisa ter pelo menos 4 caracteres.').max(72, 'A senha pode ter no máximo 72 caracteres.');
const coverSchema = z.string().max(500).nullable();

async function checkCover(cover: string | null | undefined) {
  if (cover && !(await isOwnUpload(cover))) throw new HttpError(400, 'Envie a capa pelo botão de imagem.');
}

// --- Hub ---

/**
 * Mesas da pessoa, com busca pelo nome, ordem e páginas de 15.
 * Ordens: "recent" (abertas por último primeiro), "name" (A–Z), "role" (mestre primeiro, depois A–Z).
 */
const listQuery = z.object({
  q: z.string().trim().max(80).default(''),
  sort: z.enum(['recent', 'name', 'role']).default('recent'),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});

tableRoutes.get('/', async (req, res) => {
  const user = currentUser(req);
  const { q, sort, page } = parse(listQuery, req.query);
  const where: Prisma.TableMemberWhereInput = {
    userId: user.id,
    ...(q ? { table: { name: { contains: q, mode: 'insensitive' } } } : {}),
  };
  const byName: Prisma.TableMemberOrderByWithRelationInput = { table: { name: 'asc' } };
  const orderBy: Prisma.TableMemberOrderByWithRelationInput[] =
    sort === 'name' ? [byName]
    : sort === 'role' ? [{ role: 'asc' }, byName] // enum: GM vem antes de PLAYER
    : [{ lastOpenedAt: 'desc' }, byName];

  const [total, rows] = await Promise.all([
    db.tableMember.count({ where }),
    db.tableMember.findMany({
      where,
      orderBy,
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { table: { select: selectSummary } },
    }),
  ]);
  res.json({
    items: rows.map((m) => summary(m.table, m.role, m.lastOpenedAt, user.id)),
    total,
    page,
    pageSize: PAGE_SIZE,
  });
});

tableRoutes.post('/', async (req, res) => {
  const user = currentUser(req);
  const body = parse(z.object({ name: nameSchema, coverImage: coverSchema.optional(), password: passwordSchema.optional() }), req.body);
  await checkCover(body.coverImage);
  if ((await db.gameTable.count({ where: { ownerId: user.id } })) >= MAX_TABLES_OWNED) {
    throw new HttpError(400, `Você já é mestre de ${MAX_TABLES_OWNED} mesas. Apague alguma para criar outra.`);
  }
  const table = await db.gameTable.create({
    data: {
      name: body.name,
      coverImage: body.coverImage ?? null,
      passwordHash: body.password ? await bcrypt.hash(body.password, BCRYPT_COST) : null,
      inviteCode: newInviteCode(),
      ownerId: user.id,
      state: emptyTableState() as Prisma.InputJsonValue,
      members: { create: { userId: user.id, role: 'GM' } },
    },
    include: includeSummary,
  });
  res.status(201).json(summary(table, 'GM'));
});

// --- Uma mesa ---

/** Detalhes para quem está na mesa. Código do convite e lista de membros: só o mestre gerencia. */
tableRoutes.get('/:id', async (req, res) => {
  const m = await membership(req, req.params.id);
  // Quem entrou antes das cores existirem ganha uma agora (sorteada entre as livres).
  if (await assignMissingColors(m.tableId)) notifyMembers(m.tableId);
  const members = await db.tableMember.findMany({
    where: { tableId: m.tableId },
    include: { user: { select: { id: true, displayName: true, avatarUrl: true } } },
    orderBy: { joinedAt: 'asc' },
  });
  res.json({
    ...summary(m.table, m.role, undefined, m.userId),
    inviteCode: m.role === 'GM' ? m.table.inviteCode : null,
    members: members.map((x) => ({ ...x.user, role: x.role, nickname: x.nickname, color: x.color })),
  });
});

// --- Apelido na mesa ---

/** Apelido: até 40 letras; vazio = volta ao nome da conta. */
const nicknameSchema = z
  .string()
  .trim()
  .max(40, 'O nome na mesa pode ter no máximo 40 caracteres.')
  .transform((v) => v.replace(/\s+/g, ' ') || null)
  .nullable();

/** Ninguém da mesa pode ter o mesmo nome visível (apelido ou, sem apelido, o nome da conta). */
async function checkNicknameFree(tableId: string, userId: string, nickname: string | null) {
  const others = await db.tableMember.findMany({
    where: { tableId, NOT: { userId } },
    select: { nickname: true, user: { select: { displayName: true } } },
  });
  const me = await db.user.findUnique({ where: { id: userId }, select: { displayName: true } });
  const wanted = (nickname ?? me?.displayName ?? '').trim().toLocaleLowerCase('pt-BR');
  if (!wanted) return;
  if (others.some((o) => (o.nickname ?? o.user.displayName).trim().toLocaleLowerCase('pt-BR') === wanted)) {
    throw new HttpError(409, 'Alguém nesta mesa já usa esse nome. Escolha outro.');
  }
}

/** Troca o próprio nome nesta mesa. */
/**
 * Sorteio dos dados. Quem rola é o servidor (gerador criptográfico), não o navegador:
 * assim ninguém escolhe o próprio resultado mexendo no código da página.
 * Pede grupos { sides, count } e recebe os valores na mesma ordem.
 */
const DIE_SIDES = [4, 6, 8, 10, 12, 20, 100] as const;
// Mesmo limite da bandeja (lib/api.ts MAX_DICE). Mais que isso numa mesa de RPG não tem uso real.
const MAX_DICE_PER_ROLL = 30;
const diceSchema = z.object({
  dice: z.array(z.object({
    sides: z.number().int().refine((n) => (DIE_SIDES as readonly number[]).includes(n), 'Só dá para rolar d4, d6, d8, d10, d12, d20 ou d100.'),
    count: z.number().int().min(1).max(MAX_DICE_PER_ROLL, `No máximo ${MAX_DICE_PER_ROLL} dados por rolagem.`),
    /** Fica só com os `n` maiores (high) ou menores do grupo (ex.: 4d6, 3 maiores). */
    keep: z.object({ high: z.boolean(), n: z.number().int().min(1) }).optional(),
    /** Grupo subtraído do total (ex.: 1d20 - 1d4). */
    sub: z.boolean().optional(),
  }).refine((g) => !g.keep || g.keep.n <= g.count, 'Não dá para ficar com mais dados do que os rolados.')).min(1).max(DIE_SIDES.length * 2)
    .refine((g) => g.reduce((t, x) => t + x.count, 0) <= MAX_DICE_PER_ROLL, `No máximo ${MAX_DICE_PER_ROLL} dados por rolagem.`),
  /** false: ninguém mais vê os dados caindo (rolagem oculta do mestre, iniciativa em lote). */
  show: z.boolean().optional(),
  /** Vantagem/desvantagem: cada d20 é rolado duas vezes (fica o maior/menor). */
  mode: z.enum(['normal', 'advantage', 'disadvantage']).default('normal'),
  /** Modificador somado ao total (vem da ficha de quem rola). */
  bonus: z.number().int().min(-999).max(999).default(0),
  label: z.string().trim().max(80).optional(),
  /** Formato da mensagem: rolagem rápida (ficha, /rolar) ou bandeja de dados. */
  style: z.enum(['quick', 'tray']).default('quick'),
  /** Rolagem de iniciativa deste token: o total entra na ordem do combate. */
  initiativeFor: z.string().max(100).optional(),
  /** Rolagem oculta (só vale para o mestre): os jogadores veem só "o mestre rola nas sombras". */
  secret: z.boolean().optional(),
  /** false: o servidor só sorteia, sem mensagem no chat (iniciativa em lote do mestre). */
  announce: z.boolean().default(true),
});

const NARRATOR = 'Narrador das Sombras';
const signed = (n: number) => (n === 0 ? '' : n > 0 ? ` + ${n}` : ` - ${Math.abs(n)}`);

type DiceGroupIn = z.infer<typeof diceSchema>['dice'][number];

/** Nome do grupo como a pessoa escreveu: 2d6, 4d6 (3 maiores). */
const groupName = (g: DiceGroupIn) => `${g.count}d${g.sides}${g.keep ? ` (${g.keep.n} ${g.keep.high ? (g.keep.n > 1 ? 'maiores' : 'maior') : (g.keep.n > 1 ? 'menores' : 'menor')})` : ''}`;

/**
 * Resultado de um grupo: os valores que contam (com vantagem/desvantagem, cada d20 já escolhido;
 * com "maiores/menores", só os que ficaram) e a linha que aparece no chat.
 */
function groupResult(g: DiceGroupIn, values: number[], mode: z.infer<typeof diceSchema>['mode']) {
  const twice = g.sides === 20 && mode !== 'normal';
  // Um d20 só com vantagem: "[12] · fora: 10", como nos "maiores/menores". Vários: cada um com o seu, "[15 (fora 3)]".
  const single = twice && g.count === 1 && !g.keep;
  let singleOut: number | null = null;
  const dice = Array.from({ length: g.count }, (_, i) => {
    if (!twice) return { value: values[i], text: `[${values[i]}]` };
    const [a, b] = [values[i * 2], values[i * 2 + 1]];
    const value = mode === 'advantage' ? Math.max(a, b) : Math.min(a, b);
    const other = mode === 'advantage' ? Math.min(a, b) : Math.max(a, b);
    if (single) { singleOut = other; return { value, text: `[${value}]` }; }
    return { value, text: `[${value} (fora ${other})]` };
  });
  let kept = dice;
  let out: typeof dice = [];
  if (g.keep) {
    const keep = g.keep;
    const order = dice.map((d, i) => ({ d, i })).sort((x, y) => (keep.high ? y.d.value - x.d.value : x.d.value - y.d.value));
    const keepIdx = new Set(order.slice(0, keep.n).map((x) => x.i));
    kept = dice.filter((_, i) => keepIdx.has(i));
    out = dice.filter((_, i) => !keepIdx.has(i));
  }
  const sum = kept.reduce((t, d) => t + d.value, 0) * (g.sub ? -1 : 1);
  const outValues = singleOut !== null ? [singleOut] : out.map((d) => d.value);
  const line = `${g.sub ? '- ' : ''}${groupName(g)}: ${kept.map((d) => d.text).join(' ')}${outValues.length ? ` · fora: ${outValues.join(', ')}` : ''}`;
  return { sum, line };
}

/** Texto da rolagem no chat. Devolve também o total. A última linha traz só o total. */
function rollText(groups: DiceGroupIn[], rolls: number[][], o: z.infer<typeof diceSchema>) {
  const results = groups.map((g, gi) => groupResult(g, rolls[gi], o.mode));
  const total = results.reduce((t, r) => t + r.sum, 0) + o.bonus;
  const modLine = o.bonus ? `Modificador: ${signed(o.bonus)}` : '';
  const modeName = o.mode === 'advantage' ? 'Vantagem' : o.mode === 'disadvantage' ? 'Desvantagem' : '';
  if (o.style === 'quick') {
    // Rolagem rápida (ficha, /rolar): "Rolagem (comentário): 1d20 + 1d6 + 3", um grupo por linha.
    const expr = groups.map((g, i) => `${i === 0 ? (g.sub ? '-' : '') : g.sub ? ' - ' : ' + '}${groupName(g)}`).join('') + signed(o.bonus);
    const label = o.label ? ` (${o.label})` : '';
    const head = `Rolagem${label}: ${expr}${modeName ? `, com ${modeName.toLowerCase()}` : ''}`;
    return { total, text: [head, ...results.map((r) => r.line), modLine, `TOTAL: ${total}`].filter(Boolean).join('\n') };
  }
  const lines = [modeName ? `(${modeName})` : '', o.label ?? '', ...results.map((r) => r.line), modLine, `TOTAL: ${total}`];
  return { total, text: lines.filter(Boolean).join('\n') };
}
const diceLimiter = rateLimit({
  windowMs: 60_000,
  limit: 120,
  keyGenerator: (req) => `dice:${req.user?.id}`,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Calma com os dados! Espere um pouco e role de novo.' },
});

tableRoutes.post('/:id/dice', diceLimiter, async (req, res) => {
  const m = await membership(req, req.params.id);
  const user = currentUser(req);
  const o = parse(diceSchema, req.body ?? {});
  const isGM = m.role === 'GM';
  const secret = isGM && !!o.secret;
  // Com vantagem/desvantagem, cada d20 sai duas vezes (o navegador anima os dois).
  const rolls = o.dice.map((g) => Array.from({ length: g.count * (g.sides === 20 && o.mode !== 'normal' ? 2 : 1) }, () => randomInt(1, g.sides + 1)));
  const room = openRoomFor(m.tableId);
  if (o.announce && !room) throw new HttpError(409, 'Sem conexão com a mesa. Espere reconectar e role de novo.');

  // Iniciativa: só de token que existe e é de quem rola (o mestre rola a de qualquer um).
  const target = o.initiativeFor;
  if (target) {
    const token = (room?.state.characters as { id: string; ownerId?: string }[] | undefined)?.find((c) => c.id === target);
    if (!token || (!isGM && token.ownerId !== user.id)) throw new HttpError(403, 'Você só rola a iniciativa dos seus tokens.');
  }

  const id = randomUUID();
  if (o.announce) {
    const { text, total } = rollText(o.dice, rolls, o);
    queueRoll(id, m.tableId, user.id, (state) => {
      const now = Date.now();
      const sender = speakerName(state, user.id, m.role, m.nickname, user.displayName);
      const logId = `roll-${id}`;
      const ops: Op[] = [{ t: 'log', item: { id: logId, sender, text, type: 'roll', timestamp: now, ...(secret ? { gmOnly: true } : {}) } }];
      // Os jogadores só sabem que o mestre rolou algo nas sombras, nunca o quê.
      if (secret) ops.push({ t: 'log', item: { id: `${logId}-hint`, sender: NARRATOR, text: 'O mestre rola dados nas sombras…', type: 'system', timestamp: now, playersOnly: true } });
      if (target && state.characters.some((c) => c.id === target)) {
        const cb = state.combat;
        const value = Math.max(-999, Math.min(999, total));
        ops.push({ t: 'combat', value: { ...cb, order: [...cb.order.filter((x) => x.id !== target), { id: target, value }] } });
      }
      return ops;
    });
  }
  // Os outros na mesa veem os mesmos dados caindo (quem rolou anima na própria tela).
  if (o.show !== false && !secret) room?.dice(user.id, o.dice.flatMap((g, i) => rolls[i].map((value) => ({ sides: g.sides, value }))));
  res.json({ rolls, id });
});

tableRoutes.patch('/:id/nickname', async (req, res) => {
  const m = await membership(req, req.params.id);
  const parsed = parse(z.object({ nickname: nicknameSchema }), req.body ?? {});
  const account = currentUser(req).displayName;
  // Só o nome da conta ou o de um token que a pessoa controla (nada de nome inventado no chat).
  let nickname = parsed.nickname && parsed.nickname.toLocaleLowerCase('pt-BR') !== account.trim().toLocaleLowerCase('pt-BR') ? parsed.nickname : null;
  if (nickname) {
    const room = openRoomFor(m.tableId);
    const state = room ? room.state : await withLibrary(m.tableId, m.table.state as TableState);
    const match = speakableNames(state, m.userId, m.role).find((n) => n.toLocaleLowerCase('pt-BR') === nickname!.toLocaleLowerCase('pt-BR'));
    if (!match) throw new HttpError(400, 'Escolha o nome da sua conta ou de um token que você controla.');
    nickname = match;
  }
  await checkNicknameFree(m.tableId, m.userId, nickname);
  await db.tableMember.update({ where: { tableId_userId: { tableId: m.tableId, userId: m.userId } }, data: { nickname } });
  renameMember(m.tableId, m.userId, nickname?.trim() || currentUser(req).displayName);
  notifyMembers(m.tableId);
  res.json({ nickname });
});

// --- Cor na mesa ---

/** Troca a própria cor por outra livre da paleta. O mestre não tem: a dele é sempre o dourado. */
tableRoutes.patch('/:id/color', async (req, res) => {
  const m = await membership(req, req.params.id);
  if (m.role === 'GM') throw new HttpError(400, 'O mestre usa sempre o dourado.');
  const { color } = parse(z.object({ color: z.enum(PLAYER_COLORS) }), req.body ?? {});
  try {
    await db.tableMember.update({ where: { tableId_userId: { tableId: m.tableId, userId: m.userId } }, data: { color } });
  } catch (err) {
    // A trava única do banco garante: dois cliques ao mesmo tempo na mesma cor, só um leva.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw new HttpError(409, 'Essa cor já é de outra pessoa da mesa.');
    throw err;
  }
  notifyMembers(m.tableId);
  res.json({ color });
});

tableRoutes.patch('/:id', async (req, res) => {
  const m = await asGM(req, req.params.id);
  const body = parse(
    z.object({ name: nameSchema.optional(), coverImage: coverSchema.optional(), password: passwordSchema.nullable().optional(), visionEnabled: z.boolean().optional() }),
    req.body,
  );
  await checkCover(body.coverImage);
  const table = await db.gameTable.update({
    where: { id: m.tableId },
    data: {
      name: body.name,
      coverImage: body.coverImage,
      visionEnabled: body.visionEnabled,
      // undefined = não mexe; null = remove a senha; texto = nova senha
      passwordHash: body.password === undefined ? undefined : body.password === null ? null : await bcrypt.hash(body.password, BCRYPT_COST),
    },
    include: includeSummary,
  });
  res.json(summary(table, 'GM'));
});

tableRoutes.delete('/:id', async (req, res) => {
  const m = await asGM(req, req.params.id);
  await db.gameTable.delete({ where: { id: m.tableId } });
  closeRoom(m.tableId);
  res.json({ ok: true });
});

/** Gera um link novo. Os links antigos param de funcionar (útil se o link vazou). */
tableRoutes.post('/:id/invite', async (req, res) => {
  const m = await asGM(req, req.params.id);
  const table = await db.gameTable.update({ where: { id: m.tableId }, data: { inviteCode: newInviteCode() } });
  res.json({ inviteCode: table.inviteCode });
});

/** O mestre remove um jogador, ou o próprio jogador sai. O mestre não sai: ele apaga a mesa. */
tableRoutes.delete('/:id/members/:userId', async (req, res) => {
  const m = await membership(req, req.params.id);
  const targetId = parse(z.uuid('Jogador não encontrado.'), req.params.userId);
  const me = currentUser(req);
  const isSelf = targetId === me.id;
  if (isSelf && m.role === 'GM') throw new HttpError(400, 'O mestre não pode sair da própria mesa. Para encerrá-la, apague a mesa.');
  if (!isSelf && m.role !== 'GM') throw new HttpError(403, 'Só o mestre pode remover jogadores.');
  const result = await db.tableMember.deleteMany({ where: { tableId: m.tableId, userId: targetId, role: 'PLAYER' } });
  if (result.count === 0) throw new HttpError(404, 'Jogador não encontrado.');
  kick(m.tableId, targetId, isSelf ? 'Você saiu da mesa.' : 'O mestre tirou você desta mesa.');
  notifyMembers(m.tableId);
  res.json({ ok: true });
});

// --- Estado do mapa ---

tableRoutes.get('/:id/state', async (req, res) => {
  const m = await membership(req, req.params.id);
  // Abrir a mesa conta como acesso (ordem "Recentes" do hub).
  await db.tableMember.update({
    where: { tableId_userId: { tableId: m.tableId, userId: m.userId } },
    data: { lastOpenedAt: new Date() },
  });
  // Mesa aberta por alguém agora: o estado mais novo está na sala do tempo real.
  const room = openRoomFor(m.tableId);
  const state = room ? room.state : await withLibrary(m.tableId, m.table.state as TableState);
  // Jogador não recebe os mapas escondidos (nem o endereço da imagem) nem as rolagens ocultas.
  res.json(viewFor(state, m.role));
});

/**
 * Traz uma ficha da biblioteca do jogador para a mesa. Ela entra no mapa, perto do grupo,
 * e continua sendo a mesma ficha (o que mudar na mesa muda na biblioteca e vice-versa).
 */
const MAX_LINKED_PER_PLAYER = 6;
const MAX_LINKED_FOR_GM = 100;
tableRoutes.post('/:id/characters', async (req, res) => {
  const m = await membership(req, req.params.id);
  const { characterId } = parse(z.object({ characterId: z.uuid('Personagem inválido.') }), req.body);
  const ch = await db.character.findUnique({ where: { id: characterId } });
  if (!ch || ch.ownerId !== m.userId) throw new HttpError(404, 'Personagem não encontrado.');
  const already = await db.tableCharacter.findUnique({ where: { tableId_characterId: { tableId: m.tableId, characterId } } });
  if (already) throw new HttpError(400, 'Este personagem já está na mesa.');
  const isGM = m.role === 'GM';
  const mine = await db.tableCharacter.count({ where: { tableId: m.tableId, character: { ownerId: m.userId } } });
  const limit = isGM ? MAX_LINKED_FOR_GM : MAX_LINKED_PER_PLAYER;
  if (mine >= limit) throw new HttpError(400, `Dá para trazer até ${limit} personagens seus para a mesa.`);

  const room = openRoomFor(m.tableId);
  const state = room ? room.state : (m.table.state as TableState);
  const token = newToken(ch.id, ch.ownerId, state, isGM);
  const full = { ...(ch.data as Record<string, unknown>), ...token };
  if (room) {
    await db.tableCharacter.create({ data: { tableId: m.tableId, characterId } });
    room.serverOps([{ t: 'char', id: token.id as string, set: full }]);
    return res.status(201).json(full);
  }
  await db.$transaction([
    db.tableCharacter.create({ data: { tableId: m.tableId, characterId } }),
    db.gameTable.update({
      where: { id: m.tableId },
      data: { state: { ...state, characters: [...state.characters, token] } as Prisma.InputJsonValue },
    }),
  ]);
  res.status(201).json(full);
});

/**
 * "Salvar em Personagens": guarda uma CÓPIA independente da ficha nos Personagens de quem salvou.
 * O token da mesa não muda (editar a cópia no hub não mexe na mesa, e vice-versa). O jogador
 * copia as fichas que controla; o mestre, qualquer uma da mesa.
 */
tableRoutes.post('/:id/characters/copy', async (req, res) => {
  const m = await membership(req, req.params.id);
  const body = parse(z.object({ tokenId: z.string().min(1).max(100), data: sheetSchema }), req.body);
  const state = m.table.state as TableState;
  const token = (state.characters as Record<string, unknown>[]).find((c) => c.id === body.tokenId);
  if (!token) throw new HttpError(404, 'Essa ficha não está na mesa.');
  const isGM = m.role === 'GM';
  if (!isGM && token.ownerId !== m.userId) throw new HttpError(403, 'Você só pode salvar as fichas que controla.');
  if (typeof token.libraryId === 'string') {
    const lib = await db.character.findUnique({ where: { id: token.libraryId }, select: { ownerId: true } });
    if (lib?.ownerId === m.userId) throw new HttpError(400, 'Esta ficha já é sua: ela já está em Personagens.');
  }
  if ((await db.character.count({ where: { ownerId: m.userId } })) >= MAX_CHARACTERS) {
    throw new HttpError(400, `Você já tem ${MAX_CHARACTERS} personagens. Apague algum para salvar outro.`);
  }
  const data = sheetData(body.data as Record<string, unknown>);
  const ch = await db.character.create({
    data: { ownerId: m.userId, name: characterName(data), data: data as Prisma.InputJsonValue, copiedFrom: m.table.name.slice(0, 200) },
  });
  res.status(201).json({ id: ch.id });
});

/** Tira uma ficha da mesa (o dono ou o mestre). A ficha continua na biblioteca. */
tableRoutes.delete('/:id/characters/:characterId', async (req, res) => {
  const m = await membership(req, req.params.id);
  const characterId = uuidParam(req.params.characterId);
  const link = await db.tableCharacter.findUnique({
    where: { tableId_characterId: { tableId: m.tableId, characterId } },
    include: { character: { select: { ownerId: true } } },
  });
  if (!link) throw new HttpError(404, 'Personagem não está nesta mesa.');
  if (m.role !== 'GM' && link.character.ownerId !== m.userId) throw new HttpError(403, 'Só o dono ou o mestre podem tirar este personagem.');
  const room = openRoomFor(m.tableId);
  if (room) {
    await db.tableCharacter.delete({ where: { tableId_characterId: { tableId: m.tableId, characterId } } });
    room.serverOps([{ t: 'charDel', id: tokenIdFor(characterId) }]);
    return res.json({ ok: true });
  }
  const state = m.table.state as TableState;
  await db.$transaction([
    db.tableCharacter.delete({ where: { tableId_characterId: { tableId: m.tableId, characterId } } }),
    db.gameTable.update({
      where: { id: m.tableId },
      data: { state: { ...state, characters: state.characters.filter((c) => (c as Record<string, unknown>).libraryId !== characterId) } as Prisma.InputJsonValue },
    }),
  ]);
  res.json({ ok: true });
});

/**
 * Grava o mapa inteiro de uma vez (importar uma mesa de arquivo). Só o mestre. O dia a dia da mesa
 * (mover token, chat, paredes...) vai pelo tempo real (realtime.ts), em mudanças pequenas.
 */
/*
 * Importar uma mesa inteira (arquivo do mestre). O corpo é grande, então primeiro confere que
 * quem pede é o mestre e que não está repetindo demais; só depois lê o JSON.
 */
const importLimiter = rateLimit({
  windowMs: 60_000,
  limit: 10,
  keyGenerator: (req) => `import:${req.user?.id}`,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Importações demais seguidas. Espere um minuto.' },
});
const gmFirst = async (req: Request, _res: unknown, next: () => void) => {
  await asGM(req, req.params.id);
  next();
};

tableRoutes.put('/:id/state', gmFirst, importLimiter, express.json({ limit: '3mb' }), async (req, res) => {
  const m = await asGM(req, req.params.id);
  const state = parse(tableStateSchema, req.body);
  const stored = await forStorage(m.tableId, state, m.table.state as TableState);
  await db.gameTable.update({
    where: { id: m.tableId },
    data: {
      state: stored as Prisma.InputJsonValue,
      mapImage: primaryMapImage(state),
      mapFocus: computeMapFocus(state) as Prisma.InputJsonValue,
    },
  });
  // Com a mesa aberta, todo mundo recebe o estado novo na hora.
  const room = openRoomFor(m.tableId);
  if (room) room.replace(await withLibrary(m.tableId, stored), stored);
  res.json({ ok: true });
});

// --- Convites ---

/** Convites. A prévia (GET) abre sem login: quem tem o link vê a mesa antes de entrar com o Discord. Entrar exige login. */
export const inviteRoutes = Router();

const inviteCodeParam = (v: unknown) => parse(z.string().regex(/^[\w-]{8,64}$/, 'Convite inválido.'), v);

async function tableByInvite(code: string) {
  const table = await db.gameTable.findUnique({ where: { inviteCode: code }, include: includeSummary });
  if (!table) throw new HttpError(404, 'Este convite não existe ou foi trocado pelo mestre.');
  return table;
}

/**
 * Prévia do convite: o que aparece antes de entrar. Sem login também: o código (32 caracteres) não dá para
 * adivinhar, então só vê quem recebeu o link; e mostra só o que o cartão mostra (sem jogadores nem mapa).
 */
inviteRoutes.get('/:code', async (req, res) => {
  const table = await tableByInvite(inviteCodeParam(req.params.code));
  const me = req.user;
  const member = me ? await db.tableMember.findUnique({ where: { tableId_userId: { tableId: table.id, userId: me.id } } }) : null;
  res.json({
    tableId: table.id,
    name: table.name,
    coverImage: table.coverImage,
    ownerName: table.owner.displayName,
    memberCount: table._count.members,
    hasPassword: !!table.passwordHash,
    alreadyMember: !!member,
  });
});

/**
 * Tentativas de senha: no máximo 10 erradas a cada 15 minutos por conta (e 30 por IP),
 * para ninguém ficar chutando senhas. Acertos não contam.
 */
const joinLimiterByUser = rateLimit({
  windowMs: 15 * 60_000,
  limit: 10,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `user:${req.user?.id}`,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Muitas tentativas. Espere alguns minutos e tente de novo.' },
});
const joinLimiterByIp = rateLimit({
  windowMs: 15 * 60_000,
  limit: 30,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Muitas tentativas. Espere alguns minutos e tente de novo.' },
});

inviteRoutes.post('/:code/join', requireUser, joinLimiterByIp, joinLimiterByUser, async (req, res) => {
  const table = await tableByInvite(inviteCodeParam(req.params.code));
  const me = currentUser(req);
  const { password, nickname } = parse(z.object({ password: z.string().max(72).optional(), nickname: nicknameSchema.optional() }), req.body ?? {});

  const existing = await db.tableMember.findUnique({ where: { tableId_userId: { tableId: table.id, userId: me.id } } });
  if (existing) return res.json({ tableId: table.id });

  if (table.passwordHash) {
    if (!password) throw new HttpError(401, 'Esta mesa pede senha.');
    if (!(await bcrypt.compare(password, table.passwordHash))) throw new HttpError(401, 'Senha incorreta.');
  }
  if (table._count.members >= MAX_MEMBERS) throw new HttpError(400, 'Esta mesa está cheia.');

  // Quem entra ainda não tem tokens: começa com o nome da conta (o apelido vem depois, de um token).
  void nickname;
  await checkNicknameFree(table.id, me.id, null);
  await db.tableMember.create({ data: { tableId: table.id, userId: me.id, role: 'PLAYER', nickname: null } });
  await assignMissingColors(table.id);
  notifyMembers(table.id);
  res.json({ tableId: table.id });
});
