import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import { currentUser, requireUser } from '../auth';
import { db } from '../db';
import { HttpError, parse, uuidParam } from '../http';
import { characterAccess, characterName, sheetData, sheetSchema } from '../library';

/** Biblioteca de personagens ("Meus personagens" no hub). */
export const characterRoutes = Router();
characterRoutes.use(requireUser);

export const MAX_CHARACTERS = 100;

/** O que a lista mostra (sem a ficha inteira). */
function card(c: { id: string; name: string; data: Prisma.JsonValue; copiedFrom?: string | null; updatedAt: Date; links?: { table: { id: string; name: string } }[] }) {
  const d = (c.data ?? {}) as Record<string, unknown>;
  return {
    id: c.id,
    name: c.name,
    classLevel: typeof d.classLevel === 'string' ? d.classLevel : '',
    avatar: typeof d.avatar === 'string' ? d.avatar : '',
    color: typeof d.color === 'string' ? d.color : '#71717a',
    hpCurrent: typeof d.hpCurrent === 'number' ? d.hpCurrent : null,
    hpMax: typeof d.hpMax === 'number' ? d.hpMax : null,
    copiedFrom: c.copiedFrom ?? null,
    updatedAt: c.updatedAt,
    tables: (c.links ?? []).map((l) => l.table),
  };
}

characterRoutes.get('/', async (req, res) => {
  const user = currentUser(req);
  const rows = await db.character.findMany({
    where: { ownerId: user.id },
    orderBy: { updatedAt: 'desc' },
    include: { links: { select: { table: { select: { id: true, name: true } } } } },
  });
  res.json(rows.map(card));
});

characterRoutes.post('/', async (req, res) => {
  const user = currentUser(req);
  const data = sheetData(parse(sheetSchema, req.body?.data ?? {}));
  if ((await db.character.count({ where: { ownerId: user.id } })) >= MAX_CHARACTERS) {
    throw new HttpError(400, `Você já tem ${MAX_CHARACTERS} personagens. Apague algum para criar outro.`);
  }
  const c = await db.character.create({
    data: { ownerId: user.id, name: characterName(data), data: data as Prisma.InputJsonValue },
  });
  res.status(201).json({ ...card(c), data: c.data });
});

/** A ficha inteira: para o dono ou para o mestre de uma mesa onde ela está. */
characterRoutes.get('/:id', async (req, res) => {
  const { character } = await characterAccess(currentUser(req).id, uuidParam(req.params.id));
  res.json({ ...card(character), data: character.data });
});

/** Salva a ficha (a mesma em todas as mesas). Dono ou mestre de uma mesa onde ela está. */
characterRoutes.put('/:id', async (req, res) => {
  const { character } = await characterAccess(currentUser(req).id, uuidParam(req.params.id));
  const data = sheetData(parse(sheetSchema, req.body?.data));
  const c = await db.character.update({
    where: { id: character.id },
    data: { name: characterName(data), data: data as Prisma.InputJsonValue },
  });
  res.json({ ok: true, updatedAt: c.updatedAt });
});

/** Apaga a ficha (só o dono). Ela sai de todas as mesas. */
characterRoutes.delete('/:id', async (req, res) => {
  const { character, isOwner } = await characterAccess(currentUser(req).id, uuidParam(req.params.id));
  if (!isOwner) throw new HttpError(403, 'Só o dono pode apagar o personagem.');
  await db.character.delete({ where: { id: character.id } });
  res.json({ ok: true });
});
