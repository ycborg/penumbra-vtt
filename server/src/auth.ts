import { createHash, randomBytes } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { User } from '@prisma/client';
import { db } from './db';
import { devLoginEnabled, isProduction } from './env';
import { HttpError } from './http';

/**
 * Login por sessão:
 * - ao entrar, o navegador recebe um token aleatório num cookie HttpOnly (o JavaScript da página
 *   não consegue ler, o que protege contra roubo por XSS);
 * - no banco fica só o SHA-256 do token: quem lesse a tabela de sessões não conseguiria entrar.
 */
const COOKIE = 'pn_sessao';
const SESSION_DAYS = 30;

export const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');
export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url');

export const cookieOptions = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: isProduction, // em produção, só por HTTPS
  path: '/api',
};

export async function startSession(res: Response, userId: string) {
  const token = randomToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await db.session.create({ data: { id: sha256(token), userId, expiresAt } });
  res.cookie(COOKIE, token, { ...cookieOptions, expires: expiresAt });
}

export async function endSession(req: Request, res: Response) {
  const token = req.cookies?.[COOKIE];
  if (typeof token === 'string') await db.session.deleteMany({ where: { id: sha256(token) } });
  res.clearCookie(COOKIE, cookieOptions);
}

declare module 'express-serve-static-core' {
  interface Request {
    user?: User;
  }
}

export const SESSION_COOKIE = COOKIE;

/** Dono de um token de sessão válido (null se não existe ou venceu; sessão vencida é apagada). */
export async function userFromSessionToken(token: unknown): Promise<User | null> {
  if (typeof token !== 'string' || !token || token.length > 100) return null;
  const session = await db.session.findUnique({ where: { id: sha256(token) }, include: { user: true } });
  if (!session) return null;
  if (session.expiresAt < new Date()) {
    await db.session.delete({ where: { id: session.id } }).catch(() => {});
    return null;
  }
  return session.user;
}

/** Identifica o usuário pelo cookie, se houver. Não bloqueia. */
export async function loadUser(req: Request, res: Response, next: NextFunction) {
  const token = req.cookies?.[COOKIE];
  if (typeof token !== 'string') return next();
  const user = await userFromSessionToken(token);
  if (!user) {
    res.clearCookie(COOKIE, cookieOptions);
    return next();
  }
  req.user = await devActAs(user, req.get('x-penumbra-dev-as'));
  next();
}

/**
 * MODO DE TESTE (só com DEV_LOGIN): com o cabeçalho X-Penumbra-Dev-As (ou ?as= no tempo real),
 * o mestre age como um jogador de uma mesa onde ele é o mestre (para testar o lado do jogador sem
 * trocar de conta). Em produção (DEV_LOGIN desligado) é ignorado.
 */
export async function devActAs(user: User, target: string | null | undefined): Promise<User> {
  if (!devLoginEnabled || !target || target === user.id) return user;
  if (!/^[0-9a-f-]{36}$/i.test(target)) return user;
  const shared = await db.tableMember.findFirst({
    where: { userId: target, table: { members: { some: { userId: user.id, role: 'GM' } } } },
    include: { user: true },
  });
  return shared ? shared.user : user;
}

export function requireUser(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) throw new HttpError(401, 'Entre na sua conta para continuar.');
  next();
}

/** O usuário logado (rotas que já passaram por requireUser). */
export function currentUser(req: Request): User {
  if (!req.user) throw new HttpError(401, 'Entre na sua conta para continuar.');
  return req.user;
}
