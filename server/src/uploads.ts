import { randomUUID } from 'node:crypto';
import { mkdir, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HttpError } from './http';

/**
 * Imagens enviadas (mapas, capas, avatares). Ficam em server/uploads/ e são servidas em
 * /api/uploads/<arquivo>. O nome é sempre um uuid gerado aqui: o nome vindo do navegador
 * nunca chega ao disco (evita "../" e sobrescrever arquivos).
 */
export const UPLOAD_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'uploads');
export const UPLOAD_PREFIX = '/api/uploads/';

/** Mapas podem ser grandes; capas e avatares já chegam reduzidos pelo navegador. */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

const FILE_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|gif)$/;
export const CONTENT_TYPES: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };
export const isUploadName = (name: string) => FILE_RE.test(name);

/**
 * Tipo pela assinatura dos primeiros bytes. O Content-Type e a extensão são só o que o
 * navegador declarou; um arquivo qualquer renomeado para .png não passa daqui.
 */
function detectImage(buf: Buffer): keyof typeof CONTENT_TYPES | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length >= 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  if (buf.length >= 6 && ['GIF87a', 'GIF89a'].includes(buf.toString('latin1', 0, 6))) return 'gif';
  return null;
}

/*
 * Cotas, para ninguém encher o disco da VM: cada pessoa envia até 300 MB por dia, e a pasta
 * inteira não passa de 5 GB. (A conta do dia fica na memória: reiniciar o servidor zera.)
 */
const USER_DAILY_BYTES = 300 * 1024 * 1024;
const DISK_LIMIT_BYTES = 5 * 1024 * 1024 * 1024;
const DAY_MS = 24 * 60 * 60_000;
const usage = new Map<string, { since: number; bytes: number }>();
let diskBytes: Promise<number> | null = null;

/** Tamanho atual da pasta de imagens (calculado uma vez; depois só soma o que chega). */
function currentDiskBytes(): Promise<number> {
  diskBytes ??= readdir(UPLOAD_DIR)
    .then((names) => Promise.all(names.map((n) => stat(path.join(UPLOAD_DIR, n)).then((s) => s.size, () => 0))))
    .then((sizes) => sizes.reduce((a, b) => a + b, 0), () => 0);
  return diskBytes;
}

/** Grava a imagem e devolve o caminho público ("/api/uploads/<uuid>.png"). */
export async function saveImage(buf: Buffer, userId: string): Promise<string> {
  if (!Buffer.isBuffer(buf) || buf.length === 0) throw new HttpError(400, 'Envie uma imagem JPG, PNG, WEBP ou GIF.');
  if (buf.length > MAX_UPLOAD_BYTES) throw new HttpError(413, 'A imagem deve ter no máximo 10 MB.');
  const now = Date.now();
  const mine = usage.get(userId);
  const today = mine && now - mine.since < DAY_MS ? mine : { since: now, bytes: 0 };
  if (today.bytes + buf.length > USER_DAILY_BYTES) throw new HttpError(429, 'Você já enviou muitas imagens hoje. Tente de novo amanhã.');
  const disk = await currentDiskBytes();
  if (disk + buf.length > DISK_LIMIT_BYTES) throw new HttpError(507, 'O espaço de imagens do servidor acabou. Avise quem cuida do site.');
  const ext = detectImage(buf);
  if (!ext) throw new HttpError(400, 'O arquivo enviado não é uma imagem JPG, PNG, WEBP ou GIF.');
  await mkdir(UPLOAD_DIR, { recursive: true });
  const name = `${randomUUID()}.${ext}`;
  await writeFile(path.join(UPLOAD_DIR, name), buf, { flag: 'wx' });
  today.bytes += buf.length;
  usage.set(userId, today);
  diskBytes = Promise.resolve(disk + buf.length);
  return UPLOAD_PREFIX + name;
}

/** Tem o formato de um upload nosso (sem conferir o disco). */
export function looksLikeUpload(url: string) {
  return url.startsWith(UPLOAD_PREFIX) && FILE_RE.test(url.slice(UPLOAD_PREFIX.length));
}

/** O caminho aponta para uma imagem que foi mesmo enviada por aqui? */
export async function isOwnUpload(url: string) {
  if (!url.startsWith(UPLOAD_PREFIX)) return false;
  const name = url.slice(UPLOAD_PREFIX.length);
  if (!FILE_RE.test(name)) return false;
  return stat(path.join(UPLOAD_DIR, name)).then((s) => s.isFile(), () => false);
}
