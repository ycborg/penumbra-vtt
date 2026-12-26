/**
 * Peças da identidade Penumbra desenhadas no canvas do mapa:
 * a mesa de madeira do fundo e o nome do token com a inicial em caixa.
 */

const WOOD_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640">
<rect width="100%" height="100%" fill="#1c1814"/>
<filter id="f" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.006 0.12" numOctaves="3" seed="11" stitchTiles="stitch"/>
<feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.396 0 0 0 -0.108"/></filter>
<rect width="100%" height="100%" filter="url(#f)"/></svg>`;

let woodImg: HTMLImageElement | null = null;
/**
 * A madeira já pintada num bitmap. O padrão sai daqui, e não do SVG: um padrão feito direto do SVG
 * refaz o filtro de ruído a cada quadro (~50 ms), e arrastar a tela fica travado.
 */
let woodBitmap: HTMLCanvasElement | null = null;
let woodReady = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach(fn => fn());

function loadWood() {
  if (woodImg || typeof Image === 'undefined') return;
  woodImg = new Image();
  woodImg.onload = () => {
    const c = document.createElement('canvas');
    c.width = woodImg!.naturalWidth || 640; c.height = woodImg!.naturalHeight || 640;
    c.getContext('2d')?.drawImage(woodImg!, 0, 0);
    woodBitmap = c;
    woodReady = true; notify();
  };
  woodImg.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(WOOD_SVG);
}

const patterns = new WeakMap<CanvasRenderingContext2D, CanvasPattern>();

/** Padrão de madeira para preencher o fundo (null enquanto a imagem carrega). */
export function woodPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  loadWood();
  if (!woodReady || !woodBitmap) return null;
  let p = patterns.get(ctx);
  if (!p) { p = ctx.createPattern(woodBitmap, 'repeat') || undefined; if (p) patterns.set(ctx, p); }
  return p || null;
}

let fontsAsked = false;
/** Avisa quando as fontes do canvas e a madeira chegam, para redesenhar. Devolve o cancelamento. */
export function onFontsReady(fn: () => void): () => void {
  listeners.add(fn);
  loadWood();
  if (!fontsAsked && typeof document !== 'undefined' && document.fonts) {
    fontsAsked = true;
    Promise.all([
      document.fonts.load('500 16px "Grenze Gotisch"'),
      document.fonts.load('500 16px "Grenze Gotisch"'),
      document.fonts.load('16px "Alegreya"'),
      document.fonts.load('bold 16px "Alegreya"'),
    ]).then(notify, notify);
  }
  return () => { listeners.delete(fn); };
}

/** Nome do token embaixo dele: Grenze Gotisch com contorno escuro e a primeira letra em caixa bordô com filete dourado. */
export function drawOrnateName(ctx: CanvasRenderingContext2D, name: string, cx: number, y: number, size: number) {
  const chars = Array.from((name || '').trim());
  if (!chars.length) return;
  const first = chars[0], rest = chars.slice(1).join('');
  ctx.save();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = `500 ${size * 1.32}px "Grenze Gotisch", serif`;
  const iw = ctx.measureText(first).width;
  ctx.font = `500 ${size * 1.12}px "Grenze Gotisch", serif`;
  const rw = ctx.measureText(rest).width;
  const padX = size * 0.18, gap = size * 0.12;
  const boxW = iw + padX * 2, boxH = size * 1.42;
  const total = boxW + gap + rw;
  const x0 = cx - total / 2;
  // Caixa da inicial (um pouco mais alta em cima, como no restante do VTT).
  const boxTop = y - boxH * 0.62;
  ctx.fillStyle = '#4f2c24';
  ctx.fillRect(x0, boxTop, boxW, boxH);
  ctx.lineWidth = Math.max(1, size * 0.07);
  ctx.strokeStyle = '#b09a6a';
  ctx.strokeRect(x0, boxTop, boxW, boxH);
  ctx.font = `500 ${size * 1.32}px "Grenze Gotisch", serif`;
  ctx.fillStyle = '#e3cf9f';
  ctx.fillText(first, x0 + padX, y + size * 0.02);
  // Resto do nome com contorno, para ler sobre qualquer mapa.
  ctx.font = `500 ${size * 1.12}px "Grenze Gotisch", serif`;
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(2.5, size * 0.28);
  ctx.strokeStyle = 'rgba(19,17,14,0.9)';
  ctx.strokeText(rest, x0 + boxW + gap, y);
  ctx.fillStyle = '#ece4d4';
  ctx.fillText(rest, x0 + boxW + gap, y);
  ctx.restore();
}
