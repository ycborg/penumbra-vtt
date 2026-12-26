import { z } from 'zod';

/** Configuração lida do .env. Falha ao iniciar se algo obrigatório estiver faltando. */
const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  API_PORT: z.coerce.number().int().positive().default(3333),
  /** Onde a API escuta. Padrão só a própria máquina; num container, 0.0.0.0. */
  API_HOST: z.string().min(1).default('127.0.0.1'),
  /** Em quem confiar para o IP real (X-Forwarded-For), usado nos limites de tentativas. */
  TRUST_PROXY: z.string().min(1).default('loopback'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL não definida (veja .env.example)'),
  /** Endereço do site, sem barra no fim. */
  APP_ORIGIN: z.string().url().transform((v) => v.replace(/\/+$/, '')),
  DISCORD_CLIENT_ID: z.string().default(''),
  DISCORD_CLIENT_SECRET: z.string().default(''),
  DEV_LOGIN: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
});

export const env = schema.parse(process.env);
export const isProduction = env.NODE_ENV === 'production';
export const discordEnabled = !!(env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET);

/** O site está só nesta máquina (desenvolvimento)? */
const localOrigin = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(env.APP_ORIGIN);
/*
 * Trava: site aberto na internet tem de rodar como produção e sem o login de teste. Se o .env de
 * desenvolvimento for parar no servidor por engano, a API nem liga (senão qualquer um entraria sem
 * Discord e o mestre poderia se passar por jogadores).
 */
if (!localOrigin && (!isProduction || env.DEV_LOGIN)) {
  throw new Error(`APP_ORIGIN=${env.APP_ORIGIN} não é localhost: use NODE_ENV=production e DEV_LOGIN=false.`);
}
/** Login de teste (e o "ver como"): só em desenvolvimento, só na própria máquina. */
export const devLoginEnabled = env.DEV_LOGIN && !isProduction && localOrigin;
