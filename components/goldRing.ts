/**
 * Anel de ouro envelhecido dos tokens no tabuleiro (o mesmo visual da classe .anel-ouro do CSS):
 * metal com brilho girando em volta, manchas de ferrugem e borda escura por dentro e por fora.
 */

let rustPattern: HTMLCanvasElement | null = null;

/** Textura de ferrugem/desgaste, feita uma vez (manchas pequenas, repete sem emenda visível). */
function rust(): HTMLCanvasElement {
  if (rustPattern) return rustPattern;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d')!;
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 70; i++) {
    const px = rnd() * 64, py = rnd() * 64, s = 0.6 + rnd() * 2.2;
    x.fillStyle = rnd() < 0.6 ? `rgba(92,44,18,${0.25 + rnd() * 0.35})` : `rgba(26,18,8,${0.2 + rnd() * 0.3})`;
    x.beginPath(); x.arc(px, py, s, 0, Math.PI * 2); x.fill();
  }
  rustPattern = c;
  return c;
}

const GOLD = ['#6a5530', '#b8995a', '#e2c98d', '#9c8048', '#5f4b29', '#a88b50', '#d6bb7c', '#7d6537', '#6a5530'];
const SELECTED = ['#8a7240', '#d8be82', '#f3e2b0', '#c2a466', '#857043', '#cdb072', '#efd99f', '#a08650', '#8a7240'];

/** Espessura do anel para um token de raio r (em unidades do mapa). */
export const ringWidth = (r: number) => Math.max(2.5, Math.min(9, r * 0.12));

export function drawGoldRing(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, opts: { selected?: boolean; dead?: boolean } = {}) {
  if (r <= 0) return;
  const t = ringWidth(r), inner = Math.max(0, r - t);
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.arc(cx, cy, inner, 0, Math.PI * 2, true);
  const stops = opts.selected ? SELECTED : GOLD;
  const grad = typeof ctx.createConicGradient === 'function' ? ctx.createConicGradient(-2.4, cx, cy) : null;
  if (grad) stops.forEach((s, i) => grad.addColorStop(i / (stops.length - 1), s));
  if (opts.dead) ctx.filter = 'grayscale(0.85) brightness(0.65)';
  ctx.fillStyle = grad ?? stops[1];
  ctx.fill();
  ctx.filter = 'none';
  const pat = ctx.createPattern(rust(), 'repeat');
  if (pat) { ctx.fillStyle = pat; ctx.globalAlpha = opts.dead ? 0.5 : 0.85; ctx.fill(); ctx.globalAlpha = 1; }
  // Sombra embaixo dentro do metal (dá volume) e brilho fino em cima.
  const shade = ctx.createLinearGradient(cx, cy - r, cx, cy + r);
  shade.addColorStop(0, 'rgba(255,236,190,0.18)'); shade.addColorStop(0.55, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(40,26,10,0.45)');
  ctx.fillStyle = shade; ctx.fill();
  // Bordas escuras por fora e por dentro.
  ctx.lineWidth = 1; ctx.strokeStyle = '#1c150d';
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, inner, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}
