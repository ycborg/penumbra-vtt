import { createServer } from 'node:http';
import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { currentUser, loadUser, requireUser } from './auth';
import { db } from './db';
import { env } from './env';
import { errorHandler, HttpError } from './http';
import { authRoutes } from './routes/auth';
import { inviteRoutes, tableRoutes } from './routes/tables';
import { characterRoutes } from './routes/characters';
import { attachRealtime, flushAll } from './realtime';
import { CONTENT_TYPES, isUploadName, MAX_UPLOAD_BYTES, saveImage, UPLOAD_DIR } from './uploads';

const app = express();

// O site chega por um proxy (Vite em desenvolvimento, Caddy em produção): confiar só nele
// para descobrir o IP real (usado nos limites de tentativas).
app.set('trust proxy', env.TRUST_PROXY.split(',').map((v) => v.trim()));
app.disable('x-powered-by');
app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-origin' } }));
app.use(cookieParser());

/**
 * Proteção contra CSRF: ações que alteram dados só são aceitas vindas do próprio site.
 * O navegador sempre manda o cabeçalho Origin nesses pedidos e outro site não consegue falsificá-lo.
 */
app.use('/api', (req: Request, _res: Response, next: NextFunction) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.get('origin') !== env.APP_ORIGIN) throw new HttpError(403, 'Origem não permitida.');
  next();
});

app.use('/api', loadUser);

app.get('/api/health', async (_req, res) => {
  await db.$queryRaw`SELECT 1`;
  res.json({ ok: true });
});

/** Envio de imagem (mapa, capa, avatar): o corpo é o arquivo cru, sem base64. */
const uploadLimiter = rateLimit({
  windowMs: 60 * 60_000,
  limit: 60,
  keyGenerator: (req) => `user:${req.user?.id}`,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Muitos envios de imagem. Espere um pouco e tente de novo.' },
});
app.post(
  '/api/uploads',
  requireUser,
  uploadLimiter,
  express.raw({ type: () => true, limit: MAX_UPLOAD_BYTES }),
  async (req, res) => {
    const user = currentUser(req);
    res.status(201).json({ url: await saveImage(req.body, user.id) });
  },
);

app.get('/api/uploads/:file', (req, res) => {
  const file = String(req.params.file);
  if (!isUploadName(file)) throw new HttpError(404, 'Imagem não encontrada.');
  res.type(CONTENT_TYPES[file.slice(file.lastIndexOf('.') + 1)]);
  // Arquivo novo = nome novo, então o navegador pode guardar à vontade.
  res.set('Cache-Control', 'private, max-age=31536000, immutable');
  res.sendFile(file, { root: UPLOAD_DIR, dotfiles: 'deny' }, (err) => {
    if (err && !res.headersSent) res.status(404).json({ error: 'Imagem não encontrada.' });
  });
});

// Pedidos comuns são pequenos. A gravação do mapa (PUT /api/tables/:id/state) tem limite
// próprio, maior, e só é lida depois de conferir que quem pede é o mestre.
const smallJson = express.json({ limit: '100kb' });
const STATE_PATH = /^\/api\/tables\/[^/]+\/state$/;
app.use((req, res, next) => (req.method === 'PUT' && STATE_PATH.test(req.path) ? next() : smallJson(req, res, next)));
app.use('/api/auth', authRoutes);
app.use('/api/tables', tableRoutes);
app.use('/api/invites', inviteRoutes);
app.use('/api/characters', characterRoutes);
app.use('/api', () => {
  throw new HttpError(404, 'Rota não encontrada.');
});
app.use(errorHandler);

const server = createServer(app);
attachRealtime(server);
server.listen(env.API_PORT, env.API_HOST, () => {
  console.log(`API do Penumbra em http://${env.API_HOST}:${env.API_PORT} (${env.NODE_ENV})`);
});

// Desligando (deploy, reinício): grava as mesas abertas antes de sair.
for (const sig of ['SIGTERM', 'SIGINT'] as const) {
  process.once(sig, () => {
    void flushAll().finally(() => process.exit(0));
  });
}
