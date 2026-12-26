import { randomInt } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { db } from './db';

/**
 * Cores que um jogador pode ter na mesa (as chaves; os tons ficam em lib/playerColors.ts no site).
 * Paleta fechada para todas aparecerem bem sobre mapa escuro e não se confundirem entre si.
 * O dourado não está aqui: é a cor do mestre.
 */
export const PLAYER_COLORS = ['vermelho', 'laranja', 'lima', 'verde', 'turquesa', 'ciano', 'azul', 'roxo', 'magenta', 'rosa', 'prata'] as const;
export type PlayerColor = (typeof PLAYER_COLORS)[number];

/** Dá uma cor livre sorteada a cada jogador da mesa que ainda não tem (quem entrou antes das cores existirem). */
export async function assignMissingColors(tableId: string): Promise<boolean> {
  const members = await db.tableMember.findMany({ where: { tableId }, select: { userId: true, role: true, color: true } });
  const missing = members.filter((m) => m.role === 'PLAYER' && !m.color);
  if (!missing.length) return false;
  const used = new Set(members.map((m) => m.color).filter(Boolean));
  let changed = false;
  for (const m of missing) {
    const free = PLAYER_COLORS.filter((c) => !used.has(c));
    if (!free.length) break; // paleta esgotada: fica sem cor (o site usa um cinza)
    const color = free[randomInt(free.length)];
    try {
      await db.tableMember.update({ where: { tableId_userId: { tableId, userId: m.userId } }, data: { color } });
      used.add(color);
      changed = true;
    } catch (err) {
      // Outra pessoa pegou a mesma cor no mesmo instante: tenta de novo na próxima abertura.
      if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')) throw err;
    }
  }
  return changed;
}
