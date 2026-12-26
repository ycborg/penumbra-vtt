import { ApiError } from './api';

/**
 * Reduz uma imagem no navegador antes de enviar (capas e avatares não precisam de 4000 px).
 * GIFs passam direto para não perder a animação.
 */
export async function shrinkImage(file: Blob, maxSide: number): Promise<Blob> {
  if (file.type === 'image/gif') return file;
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new Error('Não foi possível ler essa imagem.');
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size < 1_500_000) { bitmap.close(); return file; }
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('Não foi possível converter a imagem.'))), 'image/webp', 0.85),
  );
}

/** Envia a imagem para o servidor e devolve o endereço dela ("/api/uploads/…"). */
export async function uploadImage(file: Blob): Promise<string> {
  const res = await fetch('/api/uploads', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': file.type || 'application/octet-stream' },
    body: file,
  }).catch(() => { throw new ApiError(0, 'Não foi possível falar com o servidor. Confira sua internet.'); });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data?.error ?? 'Falha ao enviar a imagem.');
  return data.url as string;
}

/** Imagem embutida como data URL (saves antigos) → arquivo no servidor. */
export async function uploadDataUrl(dataUrl: string): Promise<string> {
  const blob = await (await fetch(dataUrl)).blob();
  return uploadImage(blob);
}
