import React, { useEffect, useRef } from 'react';
import type { DiceStage } from '../lib/dice3d';
import { drawGoldRing, ringWidth } from './goldRing';
import { drawOrnateName } from './mesaVisual';

/**
 * Vitrine da página inicial: uma masmorra desenhada por código onde a paladina anda com a luz, a luz para nas
 * paredes (com a mesma penumbra do tabuleiro, a partir de 30% do alcance), o Ciclope surge do escuro e um d20
 * de verdade decide o ataque. cena="visao": só a luz andando, sem dados nem avisos, enquadrada no corredor.
 * Pausa quando sai da tela ou a aba fica escondida; com "reduzir movimento" mostra um quadro parado.
 * Retratos: pinturas de domínio público (Millais 1865, Burne-Jones 1874, Redon c. 1914).
 */

const COLS = 12, ROWS = 9;
const FLOOR = (() => {
  const f = new Set<string>();
  const add = (x0: number, y0: number, x1: number, y1: number) => { for (let x = x0; x < x1; x++) for (let y = y0; y < y1; y++) f.add(`${x},${y}`); };
  add(0, 1, 5, 8); add(5, 4, 7, 5); add(7, 0, 12, 9);
  f.delete('9,2'); // pilar
  return f;
})();
const WALLS: [number, number, number, number][] = [
  [0, 1, 5, 1], [0, 8, 5, 8], [0, 1, 0, 8], [5, 1, 5, 4], [5, 5, 5, 8],
  [5, 4, 7, 4], [5, 5, 7, 5],
  [7, 0, 7, 4], [7, 5, 7, 9], [7, 0, 12, 0], [12, 0, 12, 9], [7, 9, 12, 9],
  [9, 2, 10, 2], [10, 2, 10, 3], [10, 3, 9, 3], [9, 3, 9, 2],
];
const PEN: [number, number][] = [[0, 1], [0.25, 0.86], [0.5, 0.6], [0.75, 0.3], [0.9, 0.12], [1, 0]];

interface Caminho { t0: number; t1: number; pts?: [number, number][] }
interface Heroi { nome: string; foto: string; vida: number; vidaCor: string; luz: number; ida: Caminho & { pts: [number, number][] }; volta: Caminho }
const ARIA: Heroi = { nome: 'Aria', foto: '/inicio/token-aria.jpg', vida: 0.8, vidaCor: '#6f7d45', luz: 4.6,
  ida: { t0: 1.0, t1: 4.9, pts: [[2.5, 4.5], [7.5, 4.5], [8.5, 5.5], [8.5, 6.5]] }, volta: { t0: 10.6, t1: 13.4 } };
const BORIN: Heroi = { nome: 'Borin', foto: '/inicio/token-borin.jpg', vida: 0.55, vidaCor: '#a8893a', luz: 3.2,
  ida: { t0: 1.6, t1: 4.8, pts: [[1.5, 5.5], [2.5, 4.5], [6.5, 4.5], [7.5, 4.5]] }, volta: { t0: 10.9, t1: 13.7 } };
const CICLOPE = { nome: 'Ciclope', foto: '/inicio/token-ogro.jpg', x: 10, y: 7, tam: 2 };
const CICLO = 14.5;
const DADO_TEMA = { body: '#3b2c17', tens: '#2c2112', ink: '#f0dca6', edge: '#120c06' };

const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
function along(pts: [number, number][], k: number): [number, number] {
  const len: number[] = []; let tot = 0;
  for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); len.push(d); tot += d; }
  let d = ease(Math.max(0, Math.min(1, k))) * tot;
  for (let i = 0; i < len.length; i++) {
    if (d <= len[i]) { const f = len[i] ? d / len[i] : 0; return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f]; }
    d -= len[i];
  }
  return pts[pts.length - 1];
}
function posAt(c: Heroi, t: number): [number, number] {
  const p = c.ida.pts;
  if (t < c.ida.t0) return p[0];
  if (t < c.ida.t1) return along(p, (t - c.ida.t0) / (c.ida.t1 - c.ida.t0));
  if (t < c.volta.t0) return p[p.length - 1];
  if (t < c.volta.t1) return along([...p].reverse(), (t - c.volta.t0) / (c.volta.t1 - c.volta.t0));
  return p[0];
}

// --- luz: polígono do que se vê sem atravessar paredes ---
type Seg = [number, number, number, number];
function raio(px: number, py: number, dx: number, dy: number, [x1, y1, x2, y2]: Seg) {
  const sx = x2 - x1, sy = y2 - y1, den = dx * sy - dy * sx;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((x1 - px) * sy - (y1 - py) * sx) / den, u = ((x1 - px) * dy - (y1 - py) * dx) / den;
  return t >= 0 && u >= -1e-6 && u <= 1 + 1e-6 ? t : null;
}
function poligono(px: number, py: number, S: Seg[]) {
  const ang: number[] = [];
  for (const s of S) for (const [x, y] of [[s[0], s[1]], [s[2], s[3]]]) { const a = Math.atan2(y - py, x - px); ang.push(a - 1e-4, a, a + 1e-4); }
  ang.sort((a, b) => a - b);
  const pts: [number, number][] = [];
  for (const a of ang) {
    const dx = Math.cos(a), dy = Math.sin(a); let best = Infinity;
    for (const s of S) { const t = raio(px, py, dx, dy, s); if (t !== null && t < best) best = t; }
    if (best < Infinity) pts.push([px + dx * best, py + dy * best]);
  }
  return pts;
}
function dentro(pts: [number, number][], x: number, y: number) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
function brilho(d: number) {
  if (d <= 0.3) return 1;
  const k = (d - 0.3) / 0.7; if (k >= 1) return 0;
  for (let i = 1; i < PEN.length; i++) if (k <= PEN[i][0]) { const [a0, v0] = PEN[i - 1], [a1, v1] = PEN[i]; return v0 + (v1 - v0) * (k - a0) / (a1 - a0); }
  return 0;
}
function rng(seed: number) {
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

/** Desenha o mapa de pedra uma vez (muda só quando o tamanho muda). */
function desenhaBase(W: number, H: number, dpr: number, cell: number, ox: number, oy: number) {
  const base = document.createElement('canvas'); base.width = Math.round(W * dpr); base.height = Math.round(H * dpr);
  const b = base.getContext('2d')!; b.setTransform(dpr, 0, 0, dpr, 0, 0);
  const r = rng(7);
  b.fillStyle = '#0f0d0b'; b.fillRect(0, 0, W, H);
  for (let i = 0; i < 900; i++) { b.fillStyle = `rgba(${40 + r() * 30 | 0},${34 + r() * 24 | 0},${28 + r() * 20 | 0},${0.25 + r() * 0.35})`; b.fillRect(r() * W, r() * H, 1 + r() * 2.5, 1 + r() * 2.5); }
  const tons = ['#4b443a', '#474037', '#4f473c', '#443e35', '#4a4339'];
  for (const k of FLOOR) {
    const [cx, cy] = k.split(',').map(Number), x = ox + cx * cell, y = oy + cy * cell;
    b.fillStyle = '#26221d'; b.fillRect(x, y, cell, cell);
    const split = 0.35 + r() * 0.3, vert = r() < 0.5;
    const lajes = vert ? [[0, 0, split, 1], [split, 0, 1 - split, 1]] : [[0, 0, 1, split], [0, split, 1, 1 - split]];
    for (const [lx, ly, lw, lh] of lajes) {
      const g = b.createLinearGradient(x + lx * cell, y + ly * cell, x + (lx + lw) * cell, y + (ly + lh) * cell);
      g.addColorStop(0, tons[r() * tons.length | 0]); g.addColorStop(1, tons[r() * tons.length | 0]);
      b.fillStyle = g; b.fillRect(x + lx * cell + 1.5, y + ly * cell + 1.5, lw * cell - 3, lh * cell - 3);
      b.fillStyle = 'rgba(255,240,210,0.05)'; b.fillRect(x + lx * cell + 1.5, y + ly * cell + 1.5, lw * cell - 3, 1.5);
    }
    for (let i = 0; i < 26; i++) { b.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.18)' : 'rgba(255,235,200,0.05)'; b.fillRect(x + r() * cell, y + r() * cell, 1 + r() * 2, 1 + r() * 2); }
    if (r() < 0.22) {
      b.strokeStyle = 'rgba(15,12,10,0.7)'; b.lineWidth = 1; b.beginPath();
      let px = x + r() * cell, py = y + r() * cell; b.moveTo(px, py);
      for (let i = 0; i < 4; i++) { px += (r() - 0.5) * cell * 0.4; py += (r() - 0.5) * cell * 0.4; b.lineTo(px, py); }
      b.stroke();
    }
  }
  b.strokeStyle = 'rgba(0,0,0,0.28)'; b.lineWidth = 1; b.beginPath();
  for (let i = 0; i <= COLS; i++) { b.moveTo(ox + i * cell + 0.5, oy); b.lineTo(ox + i * cell + 0.5, oy + ROWS * cell); }
  for (let j = 0; j <= ROWS; j++) { b.moveTo(ox, oy + j * cell + 0.5); b.lineTo(ox + COLS * cell, oy + j * cell + 0.5); }
  b.stroke();
  const P = (cx: number, cy: number) => [ox + cx * cell, oy + cy * cell];
  { const [x, y] = P(0.25, 1.25); b.fillStyle = '#4a2f1b'; b.fillRect(x, y, cell * 0.9, cell * 0.6); b.fillStyle = '#b8995a'; b.fillRect(x, y + cell * 0.24, cell * 0.9, cell * 0.08); b.fillRect(x + cell * 0.4, y + cell * 0.2, cell * 0.1, cell * 0.16); b.strokeStyle = '#1c120a'; b.lineWidth = 1.5; b.strokeRect(x, y, cell * 0.9, cell * 0.6); }
  { const [x, y] = P(10.6, 1.0); const g = b.createRadialGradient(x, y, 2, x, y, cell * 1.1); g.addColorStop(0, 'rgba(70,18,14,0.55)'); g.addColorStop(1, 'rgba(70,18,14,0)'); b.fillStyle = g; b.beginPath(); b.ellipse(x, y, cell * 1.2, cell * 0.8, 0.4, 0, 7); b.fill(); }
  b.strokeStyle = '#cfc4ad'; b.lineCap = 'round'; b.lineWidth = Math.max(2, cell * 0.06);
  for (const [cx, cy, a] of [[8.0, 7.7, 0.6], [8.3, 8.2, -0.9], [11.2, 4.4, 1.2], [7.8, 1.6, 0.2]]) { const [x, y] = P(cx, cy); b.beginPath(); b.moveTo(x - Math.cos(a) * cell * 0.22, y - Math.sin(a) * cell * 0.22); b.lineTo(x + Math.cos(a) * cell * 0.22, y + Math.sin(a) * cell * 0.22); b.stroke(); }
  { const [x, y] = P(11.3, 4.7); b.fillStyle = '#d6ccb6'; b.beginPath(); b.arc(x, y, cell * 0.13, 0, 7); b.fill(); b.fillStyle = '#1a1612'; b.fillRect(x - cell * 0.07, y - cell * 0.03, cell * 0.04, cell * 0.04); b.fillRect(x + cell * 0.03, y - cell * 0.03, cell * 0.04, cell * 0.04); }
  const paredes = (dy = 0) => { b.beginPath(); for (const [x1, y1, x2, y2] of WALLS) { b.moveTo(ox + x1 * cell, oy + y1 * cell + dy); b.lineTo(ox + x2 * cell, oy + y2 * cell + dy); } b.stroke(); };
  b.lineCap = 'square';
  b.save(); b.shadowColor = 'rgba(0,0,0,0.75)'; b.shadowBlur = 8; b.strokeStyle = '#2f2923'; b.lineWidth = cell * 0.28; paredes(); b.restore();
  b.strokeStyle = '#3d352c'; b.lineWidth = cell * 0.2; paredes();
  b.setLineDash([cell * 0.22, cell * 0.06]); b.strokeStyle = 'rgba(120,106,88,0.35)'; b.lineWidth = cell * 0.05; paredes(-cell * 0.05); b.setLineDash([]);
  { const [x, y] = P(9, 2); b.fillStyle = '#3d352c'; b.fillRect(x, y, cell, cell); b.strokeStyle = 'rgba(120,106,88,0.4)'; b.lineWidth = 2; b.strokeRect(x + cell * 0.18, y + cell * 0.18, cell * 0.64, cell * 0.64); }
  return base;
}

export function MesaViva({ cena, className = '', titulo }: { cena?: 'visao'; className?: string; titulo: string }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dadosRef = useRef<HTMLDivElement>(null);
  const avisoRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const box = boxRef.current, cv = canvasRef.current;
    if (!box || !cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const visao = cena === 'visao';
    const reduz = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const escuro = document.createElement('canvas'), ectx = escuro.getContext('2d')!;
    const fotos: Record<string, HTMLImageElement> = {};
    for (const f of [ARIA.foto, BORIN.foto, CICLOPE.foto]) { const im = new Image(); im.src = f; fotos[f] = im; }

    let W = 0, H = 0, dpr = 1, cell = 50, ox = 0, oy = 0, base: HTMLCanvasElement | null = null;
    const resize = () => {
      W = box.clientWidth; H = box.clientHeight; if (!W || !H) return;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = escuro.width = Math.round(W * dpr); cv.height = escuro.height = Math.round(H * dpr);
      if (visao) { cell = Math.max(W / COLS, H / ROWS); ox = (W - COLS * cell) / 2; oy = H / 2 - 4.8 * cell; }
      else { cell = Math.min(W / COLS, H / ROWS); ox = (W - COLS * cell) / 2; oy = (H - ROWS * cell) / 2; }
      base = desenhaBase(W, H, dpr, cell, ox, oy);
    };

    const token = (foto: string, x: number, y: number, tam: number) => {
      const r = tam * cell * 0.46, ri = Math.max(0, r - ringWidth(r));
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 3;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = '#1c150d'; ctx.fill(); ctx.restore();
      const img = fotos[foto];
      ctx.save(); ctx.beginPath(); ctx.arc(x, y, ri + 0.5, 0, Math.PI * 2); ctx.clip();
      if (img.complete && img.naturalWidth) ctx.drawImage(img, x - ri, y - ri, ri * 2, ri * 2);
      ctx.restore();
      drawGoldRing(ctx, x, y, r);
      return r;
    };
    const rotulo = (nome: string, vidaCor: string, x: number, y: number, r: number, vida: number, alpha = 1) => {
      ctx.save(); ctx.globalAlpha = alpha;
      const bw = r * 2.2, bh = Math.max(6, cell * 0.14), bx = x - bw / 2, by = y - r - bh - 5;
      ctx.fillStyle = '#2a1712'; ctx.fillRect(bx, by, bw, bh); ctx.fillStyle = vidaCor; ctx.fillRect(bx, by, bw * vida, bh);
      ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
      const size = Math.max(12, cell * 0.27);
      drawOrnateName(ctx, nome, x, y + r + size * 0.95 + 4, size);
      ctx.restore();
    };

    // dados: o motor de verdade, carregado só quando a mesa aparece, sem som
    let stage: DiceStage | null = null, stageP: Promise<DiceStage | null> | null = null;
    const getStage = () => {
      if (!stageP) stageP = import('../lib/dice3d').then(m => (vivo && dadosRef.current ? (stage = m.createDiceStage(dadosRef.current, { silent: true })) : null)).catch(() => null);
      return stageP;
    };

    let t0 = performance.now(), pausadoEm: number | null = null, ciclo = -1, golpeEm: number | null = null, rolando = false;
    let raf = 0, vivo = true, visivel = false;
    const aviso = (on: boolean) => avisoRef.current?.classList.toggle('on', on);

    const quadro = (now: number) => {
      raf = 0;
      if (!vivo || !base) return;
      const tAbs = reduz ? 6 : (now - t0) / 1000, t = tAbs % CICLO, n = Math.floor(tAbs / CICLO);
      if (n !== ciclo) { ciclo = n; golpeEm = null; rolando = false; aviso(false); }
      if (!visao && !reduz && t >= 5.4 && golpeEm === null && !rolando) {
        rolando = true;
        const marca = n;
        getStage().then(s => (s ? s.roll([{ sides: 20, value: 17 }], DADO_TEMA) : new Promise<void>(r => setTimeout(r, 1500)))).then(() => {
          if (ciclo !== marca || !vivo) return;
          golpeEm = ((performance.now() - t0) / 1000) % CICLO;
          aviso(true); window.setTimeout(() => aviso(false), 2800);
        });
      }
      const vidaC = reduz ? 0.38 : golpeEm === null ? 1 : 1 - 0.62 * ease(Math.min(1, Math.max(0, (t - golpeEm) / 0.45)));

      const S: Seg[] = WALLS.map(([a, b, c, d]) => [ox + a * cell, oy + b * cell, ox + c * cell, oy + d * cell] as Seg);
      S.push([0, 0, W, 0], [W, 0, W, H], [W, H, 0, H], [0, H, 0, 0]);
      const luzes = [ARIA, BORIN].map(c => { const [cx, cy] = posAt(c, t); const x = ox + cx * cell, y = oy + cy * cell; return { c, x, y, r: c.luz * cell, poly: poligono(x, y, S) }; });

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.drawImage(base, 0, 0, W, H);
      const gx = ox + CICLOPE.x * cell, gy = oy + CICLOPE.y * cell;
      const gr = token(CICLOPE.foto, gx, gy, CICLOPE.tam);

      ectx.setTransform(dpr, 0, 0, dpr, 0, 0); ectx.globalCompositeOperation = 'source-over';
      ectx.clearRect(0, 0, W, H); ectx.fillStyle = 'rgba(7,7,9,0.95)'; ectx.fillRect(0, 0, W, H);
      ectx.globalCompositeOperation = 'destination-out';
      for (const L of luzes) {
        ectx.save(); ectx.beginPath(); L.poly.forEach(([x, y], i) => (i ? ectx.lineTo(x, y) : ectx.moveTo(x, y))); ectx.closePath(); ectx.clip();
        const g = ectx.createRadialGradient(L.x, L.y, L.r * 0.3, L.x, L.y, L.r); PEN.forEach(([k, a]) => g.addColorStop(k, `rgba(0,0,0,${a})`));
        ectx.fillStyle = g; ectx.fillRect(L.x - L.r, L.y - L.r, L.r * 2, L.r * 2); ectx.restore();
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(escuro, 0, 0); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      let luz = 0;
      for (const L of luzes) {
        const d = Math.max(0, Math.hypot(gx - L.x, gy - L.y) - gr * 0.6) / L.r;
        if (dentro(L.poly, gx, gy) || dentro(L.poly, gx - gr * 0.7, gy)) luz = Math.max(luz, brilho(d));
      }
      if (luz > 0.05) rotulo(CICLOPE.nome, '#a5483a', gx, gy, gr, vidaC, Math.min(1, luz * 1.6));
      for (const L of [...luzes].reverse()) { const r = token(L.c.foto, L.x, L.y, 1); rotulo(L.c.nome, L.c.vidaCor, L.x, L.y, r, L.c.vida); }

      if (!reduz && visivel && !document.hidden) raf = requestAnimationFrame(quadro);
    };
    const tocar = () => {
      if (pausadoEm !== null) { t0 += performance.now() - pausadoEm; pausadoEm = null; }
      if (!raf) raf = requestAnimationFrame(quadro);
    };
    const parar = () => { if (raf) cancelAnimationFrame(raf); raf = 0; if (pausadoEm === null) pausadoEm = performance.now(); };

    const ro = new ResizeObserver(() => { resize(); if (!raf) raf = requestAnimationFrame(quadro); });
    ro.observe(box);
    const io = new IntersectionObserver(([e]) => { visivel = e.isIntersecting; if (visivel && !document.hidden) tocar(); else parar(); });
    io.observe(box);
    const onVis = () => (document.hidden || !visivel ? parar() : tocar());
    document.addEventListener('visibilitychange', onVis);
    for (const im of Object.values(fotos)) im.onload = () => { if (vivo && !raf) raf = requestAnimationFrame(quadro); };
    document.fonts?.load('500 20px "Grenze Gotisch"').then(() => { if (vivo && !raf) raf = requestAnimationFrame(quadro); }).catch(() => {});
    if (reduz && !visao) aviso(true);

    return () => {
      vivo = false; parar(); ro.disconnect(); io.disconnect();
      for (const im of Object.values(fotos)) im.onload = null;
      document.removeEventListener('visibilitychange', onVis);
      stage?.dispose();
    };
  }, [cena]);

  return (
    <div ref={boxRef} className={`relative overflow-hidden bg-[#0d0b09] ${className}`} role="img" aria-label={titulo}>
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />
      <div ref={dadosRef} className="absolute inset-0 pointer-events-none z-[2]" />
      {cena !== 'visao' && (
        <>
          <div className="inicio-aviso rodada left-3.5 bottom-3">Rodada 3 · vez de <b>Aria</b></div>
          <div ref={avisoRef} className="inicio-aviso inicio-acerto right-3.5 bottom-3"><b>Aria</b> acertou o Ciclope: <span className="text-[#f0dca6]">17</span> no d20</div>
        </>
      )}
    </div>
  );
}

/** Dados 3D rolando sozinhos (vitrine do cartão de dados): só enquanto aparecem na tela, sem som. */
export function DadosVitrine({ className = '' }: { className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const cores = [DADO_TEMA, { body: '#7a1d1d', tens: '#5b1717', ink: '#f4ead6', edge: '#2a0a0a' }, { body: '#24343a', tens: '#1a262b', ink: '#e8e0cc', edge: '#0b1214' }];
    const jogadas = [[20], [20, 6], [12, 8, 4], [20]];
    let stage: DiceStage | null = null, n = 0, timer = 0, visivel = false, vivo = true;
    const vez = () => {
      if (!stage || !visivel || document.hidden) return;
      const lados = jogadas[n % jogadas.length];
      stage.roll(lados.map(s => ({ sides: s, value: 1 + Math.floor(Math.random() * s) })), cores[n % cores.length]);
      n++;
    };
    const io = new IntersectionObserver(([e]) => {
      visivel = e.isIntersecting;
      window.clearInterval(timer);
      if (!visivel) return;
      const comecar = () => { vez(); timer = window.setInterval(vez, 4200); };
      if (stage) comecar();
      else import('../lib/dice3d').then(m => { if (!vivo) return; stage = m.createDiceStage(el, { silent: true }); comecar(); }).catch(() => {});
    });
    io.observe(el);
    return () => { vivo = false; io.disconnect(); window.clearInterval(timer); stage?.dispose(); };
  }, []);
  return <div ref={ref} className={`absolute pointer-events-none ${className}`} aria-hidden="true" />;
}
