import { Router, type Request } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { cookieOptions, currentUser, endSession, randomToken, requireUser, SESSION_COOKIE, startSession } from '../auth';
import { closeRoom, kickEverywhere, notifyMembers } from '../realtime';
import { isOwnUpload } from '../uploads';
import { db } from '../db';
import { devLoginEnabled, discordEnabled, env } from '../env';
import { HttpError, parse } from '../http';

/**
 * Login com Discord (OAuth2, fluxo "authorization code"):
 * 1. /discord manda a pessoa para o Discord com um `state` aleatório, guardado também num cookie.
 * 2. O Discord devolve para /discord/callback com um `code` e o mesmo `state`.
 * 3. Conferimos o `state` (impede que outro site complete um login no seu navegador), trocamos o
 *    `code` por um token direto com o Discord (com o segredo, que nunca sai do servidor) e lemos
 *    só nome e avatar (escopo "identify": nada de e-mail nem servidores).
 * O token do Discord é descartado em seguida; a partir daí vale a nossa sessão.
 */
export const authRoutes = Router();

const OAUTH_COOKIE = 'pn_oauth';
const DISCORD_API = 'https://discord.com/api/v10';
const redirectUri = () => `${env.APP_ORIGIN}/api/auth/discord/callback`;

/** Para onde voltar depois do login: só caminhos do próprio site ("/convite/abc"), nunca outro domínio. */
const safeNext = (v: unknown) =>
  typeof v === 'string' && /^\/(?!\/)[\w\-/]*$/.test(v) && v.length <= 200 ? v : '/mesas';

const loginLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false });

authRoutes.get('/config', (_req, res) => {
  res.json({ discord: discordEnabled, devLogin: devLoginEnabled });
});

authRoutes.get('/me', (req, res) => {
  if (!req.user) throw new HttpError(401, 'Entre na sua conta para continuar.');
  const { id, displayName, avatarUrl } = req.user;
  res.json({ id, displayName, avatarUrl });
});

authRoutes.get('/discord', loginLimiter, (req, res) => {
  if (!discordEnabled) throw new HttpError(503, 'Login com Discord ainda não configurado.');
  const state = randomToken(24);
  const next = safeNext(req.query.next);
  res.cookie(OAUTH_COOKIE, JSON.stringify({ state, next }), {
    ...cookieOptions,
    path: '/api/auth',
    maxAge: 10 * 60_000,
  });
  const url = new URL('https://discord.com/oauth2/authorize');
  url.search = new URLSearchParams({
    client_id: env.DISCORD_CLIENT_ID,
    response_type: 'code',
    redirect_uri: redirectUri(),
    scope: 'identify',
    state,
    prompt: 'none',
  }).toString();
  res.redirect(url.toString());
});

/** Códigos de erro do login: a tela (hub/LoginScreen.tsx) traduz cada um para um texto fixo. Nunca mandamos texto livre. */
type LoginErro = 'cancelado' | 'expirado' | 'recusado' | 'conta' | 'desligado' | 'falha';

/** Volta para onde a pessoa ia (ex.: o convite), com o código do erro; sem destino salvo, vai para a entrada. */
const fail = (res: import('express').Response, codigo: LoginErro, next?: string) => {
  const destino = next ? safeNext(next) : '/mesas';
  res.redirect(`${env.APP_ORIGIN}${destino !== '/mesas' ? destino : '/entrar'}?erro=${codigo}`);
};

function readOAuthCookie(req: Request): { state: string; next: string } | null {
  try {
    const raw = req.cookies?.[OAUTH_COOKIE];
    const data = typeof raw === 'string' ? JSON.parse(raw) : null;
    return data && typeof data.state === 'string' ? { state: data.state, next: safeNext(data.next) } : null;
  } catch {
    return null;
  }
}

const discordUserSchema = z.object({
  id: z.string().regex(/^\d+$/),
  username: z.string(),
  global_name: z.string().nullish(),
  avatar: z.string().nullish(),
});

authRoutes.get('/discord/callback', loginLimiter, async (req, res) => {
  const saved = readOAuthCookie(req);
  res.clearCookie(OAUTH_COOKIE, { ...cookieOptions, path: '/api/auth' });
  if (!discordEnabled) return fail(res, 'desligado', saved?.next);
  if (typeof req.query.error === 'string') return fail(res, 'cancelado', saved?.next);
  const code = req.query.code, state = req.query.state;
  if (!saved || typeof code !== 'string' || typeof state !== 'string' || state !== saved.state) {
    return fail(res, 'expirado', saved?.next);
  }

  try {
  const tokenRes = await fetch(`${DISCORD_API}/oauth2/token`, {
    signal: AbortSignal.timeout(10_000), // Discord fora do ar não prende o login
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri(),
      client_id: env.DISCORD_CLIENT_ID,
      client_secret: env.DISCORD_CLIENT_SECRET,
    }),
  });
  if (!tokenRes.ok) return fail(res, 'recusado', saved.next);
  const { access_token } = (await tokenRes.json()) as { access_token?: string };
  if (!access_token) return fail(res, 'recusado', saved.next);

  const meRes = await fetch(`${DISCORD_API}/users/@me`, { headers: { Authorization: `Bearer ${access_token}` }, signal: AbortSignal.timeout(10_000) });
  const me = discordUserSchema.safeParse(meRes.ok ? await meRes.json() : null);
  if (!me.success) return fail(res, 'conta', saved.next);

  const d = me.data;
  const displayName = (d.global_name || d.username).slice(0, 80);
  const avatarUrl = d.avatar ? `https://cdn.discordapp.com/avatars/${d.id}/${d.avatar}.png?size=128` : null;
  const user = await db.user.upsert({
    where: { discordId: d.id },
    create: { discordId: d.id, displayName, avatarUrl },
    update: {},
  });
  // Nome e foto do Discord só enquanto a pessoa não editou o perfil dela.
  if (!user.profileEdited && (user.displayName !== displayName || user.avatarUrl !== avatarUrl)) {
    await db.user.update({ where: { id: user.id }, data: { displayName, avatarUrl } });
  }
  await startSession(res, user.id);
  res.redirect(`${env.APP_ORIGIN}${saved.next}`);
  } catch (err) {
    // Discord lento ou fora do ar, banco caído...: volta para a entrada com um aviso, nunca uma página de erro crua.
    console.error('[auth] falha no login com Discord:', err);
    if (!res.headersSent) fail(res, 'falha', saved.next);
  }
});

/** Login de teste sem Discord, para desenvolver e testar com várias contas. Desligado em produção. */
authRoutes.post('/dev-login', loginLimiter, async (req, res) => {
  if (!devLoginEnabled) throw new HttpError(404, 'Rota não encontrada.');
  const { name } = parse(z.object({ name: z.string().trim().min(2, 'Nome muito curto.').max(40) }), req.body);
  const key = `dev:${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  const user = await db.user.upsert({
    where: { discordId: key },
    create: { discordId: key, displayName: `${name} (teste)` },
    update: {},
  });
  await startSession(res, user.id);
  res.json({ ok: true });
});

/** Perfil: nome e foto da conta (diferentes do nome e da foto de cada personagem). */
authRoutes.patch('/me', requireUser, async (req, res) => {
  const user = currentUser(req);
  const body = parse(
    z.object({
      displayName: z.string().trim().min(2, 'O nome precisa ter pelo menos 2 letras.').max(40, 'O nome pode ter no máximo 40 caracteres.').optional(),
      avatarUrl: z.string().max(500).nullable().optional(),
    }),
    req.body,
  );
  if (body.avatarUrl && !(await isOwnUpload(body.avatarUrl))) throw new HttpError(400, 'Envie a foto pelo botão de imagem.');
  const u = await db.user.update({
    where: { id: user.id },
    data: { displayName: body.displayName, avatarUrl: body.avatarUrl, profileEdited: true },
  });
  res.json({ id: u.id, displayName: u.displayName, avatarUrl: u.avatarUrl });
});

authRoutes.post('/logout', async (req, res) => {
  await endSession(req, res);
  res.json({ ok: true });
});

/** Sai da conta em todos os aparelhos (inclusive neste): apaga todas as sessões e fecha as mesas abertas. */
authRoutes.post('/logout-all', requireUser, async (req, res) => {
  const user = currentUser(req);
  await db.session.deleteMany({ where: { userId: user.id } });
  kickEverywhere(user.id, 'Você saiu da conta em todos os aparelhos.');
  res.clearCookie(SESSION_COOKIE, cookieOptions);
  res.json({ ok: true });
});

/**
 * Apaga a conta de vez: as mesas em que a pessoa é mestre (com tudo dentro, para todos os
 * jogadores), os personagens dela e a participação nas mesas dos outros. Os tokens que ela tinha
 * nas mesas dos outros continuam lá, como quando um jogador sai da mesa.
 */
authRoutes.delete('/me', requireUser, async (req, res) => {
  const user = currentUser(req);
  parse(z.object({ confirm: z.literal('EXCLUIR', 'Digite EXCLUIR para confirmar.') }), req.body);
  const [memberships, owned] = await Promise.all([
    db.tableMember.findMany({ where: { userId: user.id, role: 'PLAYER' }, select: { tableId: true } }),
    db.gameTable.findMany({ where: { ownerId: user.id }, select: { id: true } }),
  ]);
  await db.user.delete({ where: { id: user.id } });
  for (const t of owned) closeRoom(t.id);
  for (const m of memberships) notifyMembers(m.tableId);
  kickEverywhere(user.id, 'Sua conta foi apagada.');
  res.clearCookie(SESSION_COOKIE, cookieOptions);
  res.json({ ok: true });
});
