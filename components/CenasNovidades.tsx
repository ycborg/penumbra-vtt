import React, { useEffect, useRef } from 'react';
import { withAlpha, SHAPE_COLORS } from '../lib/shapeColors';
import { drawGoldRing, ringWidth } from './goldRing';
import { drawOrnateName } from './mesaVisual';
import { DadosVitrine, MesaViva } from './MesaViva';

/**
 * As animações da aba de novidades: cada novidade mostra a mudança acontecendo, desenhada por código no estilo
 * da mesa (grade, tokens com anel dourado, nomes com inicial). Para uma novidade nova, escreva uma cena aqui
 * (uma função que desenha o instante t) e ponha o id dela em lib/novidades.ts.
 * Pausam fora da tela ou com a aba escondida; com "reduzir movimento" mostram um quadro parado.
 */

export type CenaId = 'inicial' | 'entrar' | 'centro' | 'aneis' | 'ping' | 'dados' | 'desfazer' | 'areas' | 'ficha';

const COLS = 10, ROWS = 5.6;
const FOTO = { aria: '/inicio/token-aria.jpg', borin: '/inicio/token-borin.jpg', ciclope: '/inicio/token-ogro.jpg' };
const fotos: Record<string, HTMLImageElement> = {};
function foto(src: string) {
  if (!fotos[src]) { const im = new Image(); im.src = src; fotos[src] = im; }
  return fotos[src];
}

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = (k: number) => { k = clamp(k); return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; };
/** Progresso 0→1 entre os instantes a e b, suavizado. */
const fase = (t: number, a: number, b: number) => ease((t - a) / (b - a));
/** Crescer com um leve passar do ponto (o "pulo" do token entrando). */
const pulo = (k: number) => { k = clamp(k); const c = 1.7; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
function mixCor(a: string, b: string, k: number) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const c = (s: number) => Math.round(mix((pa >> s) & 255, (pb >> s) & 255, k));
  return `#${((c(16) << 16) | (c(8) << 8) | c(0)).toString(16).padStart(6, '0')}`;
}

interface Pintor {
  ctx: CanvasRenderingContext2D; W: number; H: number; cell: number;
  X: (x: number) => number; Y: (y: number) => number;
}

// ---------- peças comuns ----------
function grade(p: Pintor) {
  const { ctx, W, H, cell } = p;
  ctx.fillStyle = '#38332c'; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(0,0,0,0.32)'; ctx.lineWidth = 1; ctx.beginPath();
  for (let x = p.X(0) % cell; x < W; x += cell) { ctx.moveTo(Math.round(x) + 0.5, 0); ctx.lineTo(Math.round(x) + 0.5, H); }
  for (let y = p.Y(0) % cell; y < H; y += cell) { ctx.moveTo(0, Math.round(y) + 0.5); ctx.lineTo(W, Math.round(y) + 0.5); }
  ctx.stroke();
  const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
  g.addColorStop(0, 'rgba(10,8,6,0)'); g.addColorStop(1, 'rgba(10,8,6,0.7)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
}

function token(p: Pintor, src: string, x: number, y: number, o: { tam?: number; escala?: number; alpha?: number; cinza?: boolean; sel?: boolean } = {}) {
  const { ctx, cell } = p, r = (o.tam ?? 1) * cell * 0.46 * (o.escala ?? 1);
  if (r <= 0.5) return r;
  const cx = p.X(x), cy = p.Y(y), ri = Math.max(0, r - ringWidth(r));
  ctx.save(); ctx.globalAlpha = o.alpha ?? 1;
  if (o.cinza) ctx.filter = 'grayscale(1) brightness(0.8)';
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 3;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fillStyle = '#1c150d'; ctx.fill(); ctx.restore();
  const img = foto(src);
  ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, ri + 0.5, 0, Math.PI * 2); ctx.clip();
  if (img.complete && img.naturalWidth) ctx.drawImage(img, cx - ri, cy - ri, ri * 2, ri * 2);
  ctx.restore();
  drawGoldRing(ctx, cx, cy, r, { selected: o.sel });
  ctx.restore();
  return r;
}

function nome(p: Pintor, texto: string, x: number, y: number, r: number, alpha = 1) {
  if (alpha <= 0) return;
  const size = Math.max(11, p.cell * 0.27);
  p.ctx.save(); p.ctx.globalAlpha = alpha;
  drawOrnateName(p.ctx, texto, p.X(x), p.Y(y) + r + size * 0.95 + 3, size);
  p.ctx.restore();
}

function texto(p: Pintor, s: string, x: number, y: number, o: { tam?: number; cor?: string; alinhar?: CanvasTextAlign; alpha?: number; peso?: number } = {}) {
  const { ctx, cell } = p;
  ctx.save(); ctx.globalAlpha = o.alpha ?? 1;
  ctx.font = `${o.peso ?? 400} ${Math.max(10, cell * (o.tam ?? 0.26))}px Alegreya, Georgia, serif`;
  ctx.fillStyle = o.cor ?? '#ddd4c4'; ctx.textAlign = o.alinhar ?? 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(s, p.X(x), p.Y(y));
  ctx.restore();
}

function caixa(p: Pintor, x0: number, y0: number, x1: number, y1: number, fundo: string, borda?: string) {
  const { ctx } = p;
  ctx.fillStyle = fundo; ctx.fillRect(p.X(x0), p.Y(y0), p.X(x1) - p.X(x0), p.Y(y1) - p.Y(y0));
  if (borda) { ctx.strokeStyle = borda; ctx.lineWidth = 1; ctx.strokeRect(Math.round(p.X(x0)) + 0.5, Math.round(p.Y(y0)) + 0.5, p.X(x1) - p.X(x0) - 1, p.Y(y1) - p.Y(y0) - 1); }
}

/** Seta do mouse; apertado = um anel no clique. */
function cursor(p: Pintor, x: number, y: number, apertado = 0) {
  const { ctx } = p, s = Math.max(14, p.cell * 0.42) / 16, cx = p.X(x), cy = p.Y(y);
  if (apertado > 0) {
    ctx.save(); ctx.globalAlpha = 1 - apertado; ctx.strokeStyle = '#f0dca6'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy, 4 + apertado * p.cell * 0.4, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
  }
  ctx.save(); ctx.translate(cx, cy); ctx.scale(s, s);
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 15); ctx.lineTo(4, 11.5); ctx.lineTo(6.8, 17.5); ctx.lineTo(9.2, 16.4); ctx.lineTo(6.5, 10.6); ctx.lineTo(11.5, 10.6); ctx.closePath();
  ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 1;
  ctx.fillStyle = '#f4efe6'; ctx.fill(); ctx.shadowColor = 'transparent'; ctx.lineWidth = 1.2; ctx.strokeStyle = '#15120f'; ctx.stroke();
  ctx.restore();
}

/** Tecla na tela ("Ctrl + Z"), com um rótulo embaixo. */
function tecla(p: Pintor, s: string, x: number, y: number, alpha: number, legenda?: string) {
  if (alpha <= 0) return;
  const { ctx, cell } = p;
  ctx.save(); ctx.globalAlpha = alpha;
  ctx.font = `700 ${Math.max(11, cell * 0.28)}px Alegreya, Georgia, serif`;
  const w = ctx.measureText(s).width + cell * 0.5, h = cell * 0.56, cx = p.X(x), cy = p.Y(y);
  ctx.beginPath(); ctx.roundRect(cx - w / 2, cy - h / 2, w, h, 5);
  ctx.fillStyle = '#241e18'; ctx.fill(); ctx.strokeStyle = '#8a7547'; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.fillStyle = '#efe5d0'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(s, cx, cy + 1);
  if (legenda) { ctx.font = `${Math.max(10, cell * 0.22)}px Alegreya, Georgia, serif`; ctx.fillStyle = '#b8ad9b'; ctx.fillText(legenda, cx, cy + h * 0.95); }
  ctx.restore();
}

// ---------- as cenas ----------
interface Cena { dur: number; parado: number; draw: (p: Pintor, t: number) => void }

/** "Colocar no mapa": o token sai da bancada e cai no meio da tela. */
const CENTRO: Cena = {
  dur: 6.4, parado: 4,
  draw(p, t) {
    grade(p);
    const alvo: [number, number] = [6.5, 2.5];
    // pulso no centro quando chega
    const pk = (t - 2.7) / 0.9;
    if (pk > 0 && pk < 1) {
      p.ctx.save(); p.ctx.strokeStyle = withAlpha('#d6bb7c', 1 - pk); p.ctx.lineWidth = 2;
      p.ctx.beginPath(); p.ctx.arc(p.X(alvo[0]), p.Y(alvo[1]), p.cell * (0.5 + pk * 0.9), 0, Math.PI * 2); p.ctx.stroke(); p.ctx.restore();
    }
    // bancada
    caixa(p, -1, -1, 2.75, 7, 'rgba(22,19,15,0.96)', '#5a4b33');
    texto(p, 'BANCADA', 0.35, 0.55, { tam: 0.19, cor: '#b09a6a', peso: 700 });
    const naMesa = t >= 2.05 && t < 5.9;
    caixa(p, 0.3, 0.85, 2.45, 2.6, naMesa ? '#1a1612' : '#221c16', '#3a3229');
    if (!(t >= 2.0 && t < 2.7)) token(p, FOTO.aria, 0.85, 1.72, { escala: 0.86, cinza: true, alpha: naMesa ? 0.35 : 0.9 });
    texto(p, 'Aria', 1.4, 1.72, { tam: 0.3, cor: naMesa ? '#6f665a' : '#c4b9a6' });
    const aperto = t >= 1.8 && t < 2.05;
    caixa(p, 0.3, 2.85, 2.45, 3.45, aperto ? '#dcc184' : naMesa ? '#2a241d' : '#c9ad6e');
    texto(p, naMesa ? 'No mapa' : 'Colocar no mapa', 1.375, 3.16, { tam: 0.22, cor: naMesa ? '#857a69' : '#1a1510', alinhar: 'center', peso: 700 });

    // o token voando até o centro
    if (t >= 2.0 && t < 5.9) {
      const k = fase(t, 2.0, 2.65);
      const x = mix(0.85, alvo[0], k), y = mix(1.72, alvo[1], k) - Math.sin(k * Math.PI) * 0.6;
      const sai = 1 - fase(t, 5.4, 5.9);
      const r = token(p, FOTO.aria, x, y, { escala: t < 2.65 ? mix(0.86, 1, k) : pulo((t - 2.65) / 0.35 + 1) * 1, alpha: sai });
      nome(p, 'Aria', x, y, r, fase(t, 2.7, 3.0) * sai);
    }
    // mouse
    let cx = 7.6, cy = 4.4;
    if (t >= 0.6 && t < 2.2) { const k = fase(t, 0.6, 1.7); cx = mix(7.6, 1.6, k); cy = mix(4.4, 3.2, k); }
    else if (t >= 2.2) { const k = fase(t, 2.2, 3.1); cx = mix(1.6, 8.4, k); cy = mix(3.2, 4.7, k); }
    cursor(p, cx, cy, t >= 1.8 && t < 2.3 ? (t - 1.8) / 0.5 : 0);
  },
};

/** Entrar na mesa: o cartão abre e a câmera já está no personagem, no mesmo lugar da prévia. */
const ENTRAR: Cena = {
  dur: 6.6, parado: 4,
  draw(p, t) {
    const { ctx, W, H, cell } = p;
    ctx.fillStyle = '#15120f'; ctx.fillRect(0, 0, W, H);
    texto(p, 'SUAS MESAS', 3, 0.85, { tam: 0.24, cor: '#b09a6a', peso: 700 });
    // o cartão cresce até virar a tela toda, sempre em volta do mesmo ponto (o token)
    const k = fase(t, 2.0, 2.9), cx = p.X(5), cy = p.Y(2.8);
    const mw = mix(cell * 2, W / 2 + 2, k), mh = mix(cell * 1.4, H / 2 + 2, k);
    ctx.save();
    ctx.beginPath(); ctx.rect(cx - mw, cy - mh, mw * 2, mh * 2); ctx.clip();
    grade(p);
    const outro = token(p, FOTO.borin, 6.5, 3.8, { escala: mix(0.8, 1, k) });
    nome(p, 'Borin', 6.5, 3.8, outro, fase(t, 2.8, 3.2));
    // a luz do personagem: em volta dela, penumbra
    const raio = cell * mix(1.9, 4.2, k), luz = ctx.createRadialGradient(cx, cy, raio * 0.35, cx, cy, raio);
    luz.addColorStop(0, 'rgba(8,6,5,0)'); luz.addColorStop(1, 'rgba(8,6,5,0.92)');
    ctx.fillStyle = luz; ctx.fillRect(0, 0, W, H);
    const r = token(p, FOTO.aria, 5, 2.8, { escala: mix(0.8, 1, k) });
    nome(p, 'Aria', 5, 2.8, r, fase(t, 2.8, 3.2));
    ctx.restore();
    if (k < 1) {
      ctx.strokeStyle = t >= 1.1 ? '#d6bb7c' : '#5a4b33'; ctx.lineWidth = 1.5;
      ctx.strokeRect(cx - mw, cy - mh, mw * 2, mh * 2);
    }
    // mouse: chega no cartão e clica
    const vai = fase(t, 0.4, 1.4), sai = fase(t, 3.0, 4.0);
    cursor(p, mix(mix(8.6, 5.9, vai), 8.4, sai), mix(mix(4.9, 3.6, vai), 4.8, sai), t >= 1.8 && t < 2.3 ? (t - 1.8) / 0.5 : 0);
  },
};

/** Moldura dourada e nome com inicial. */
const ANEIS: Cena = {
  dur: 6.2, parado: 3.2,
  draw(p, t) {
    grade(p);
    const sai = 1 - fase(t, 5.4, 5.95);
    const lista: [string, string, number, number, number][] = [[FOTO.aria, 'Aria', 2.5, 2.5, 1], [FOTO.borin, 'Borin', 4.7, 2.5, 1], [FOTO.ciclope, 'Ciclope', 7.3, 2.3, 1.6]];
    lista.forEach(([src, n, x, y, tam], i) => {
      const k = (t - 0.3 - i * 0.45) / 0.45;
      if (k <= 0) return;
      const hover = i === 1 ? fase(t, 2.6, 2.85) * (1 - fase(t, 4.2, 4.45)) : 0;
      const yy = y - hover * 0.1;
      const r = token(p, src, x, yy, { tam, escala: pulo(k), alpha: sai, sel: hover > 0.5 });
      nome(p, n, x, yy, r, clamp((t - 0.6 - i * 0.45) / 0.4) * sai);
    });
  },
};

/** Ping: cada um na sua cor; o do mestre é diferente. */
const PINGS = [
  { t: 0.4, x: 6.6, y: 1.8, cor: '#4f9a94', quem: 'Aria' },
  { t: 1.7, x: 8.0, y: 3.9, cor: '#c27a3a', quem: 'Borin' },
  { t: 3.0, x: 5.2, y: 4.0, cor: '#efe5d0', quem: 'Mestre', mestre: true },
];
const PING: Cena = {
  dur: 5.2, parado: 3.5,
  draw(p, t) {
    grade(p);
    let r = token(p, FOTO.aria, 2.5, 2.5); nome(p, 'Aria', 2.5, 2.5, r);
    r = token(p, FOTO.borin, 3.5, 3.5); nome(p, 'Borin', 3.5, 3.5, r);
    const { ctx, cell } = p;
    for (const pg of PINGS) {
      const k = (t - pg.t) / 1.7;
      if (k < 0 || k > 1) continue;
      const cx = p.X(pg.x), cy = p.Y(pg.y);
      for (let i = 0; i < 3; i++) {
        const q = clamp((k * 1.7 - i * 0.25) / 1.1);
        if (q <= 0 || q >= 1) continue;
        ctx.strokeStyle = withAlpha(pg.cor, 1 - q); ctx.lineWidth = pg.mestre ? 3 : 2;
        ctx.beginPath(); ctx.arc(cx, cy, cell * (0.15 + q * (pg.mestre ? 1.3 : 0.95)), 0, Math.PI * 2); ctx.stroke();
      }
      const a = 1 - fase(k, 0.7, 1);
      ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = pg.cor;
      ctx.beginPath();
      if (pg.mestre) { const s = cell * 0.17; ctx.moveTo(cx, cy - s); ctx.lineTo(cx + s, cy); ctx.lineTo(cx, cy + s); ctx.lineTo(cx - s, cy); ctx.closePath(); }
      else ctx.arc(cx, cy, cell * 0.1, 0, Math.PI * 2);
      ctx.fill(); ctx.restore();
      texto(p, pg.quem, pg.x, pg.y - 0.55, { tam: 0.26, cor: pg.cor, alinhar: 'center', alpha: a, peso: 700 });
    }
  },
};

/** Ctrl+Z: a parede some e o token volta. */
const DESFAZER: Cena = {
  dur: 8.4, parado: 3.2,
  draw(p, t) {
    grade(p);
    const { ctx } = p;
    // parede desenhada e depois desfeita
    const des = fase(t, 2.0, 3.0), some = 1 - fase(t, 4.0, 4.4);
    if (t >= 2.0 && some > 0) {
      ctx.save(); ctx.globalAlpha = some; ctx.strokeStyle = '#d6bb7c'; ctx.lineWidth = Math.max(3, p.cell * 0.1); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(p.X(7.5), p.Y(1)); ctx.lineTo(p.X(7.5), p.Y(mix(1, 4.6, des))); ctx.stroke();
      ctx.fillStyle = '#efe5d0';
      for (const y of [1, mix(1, 4.6, des)]) { ctx.beginPath(); ctx.arc(p.X(7.5), p.Y(y), p.cell * 0.09, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
    }
    // token: anda, e o segundo Ctrl+Z traz de volta
    const x = t < 5.4 ? mix(2.5, 5.5, fase(t, 0.5, 1.6)) : mix(5.5, 2.5, fase(t, 5.4, 6.1));
    const r = token(p, FOTO.aria, x, 2.5); nome(p, 'Aria', x, 2.5, r);
    const fantasma = t >= 5.4 && t < 6.4 ? 0.35 * (1 - fase(t, 5.9, 6.4)) : 0;
    if (fantasma > 0) { ctx.save(); ctx.globalAlpha = fantasma; ctx.setLineDash([4, 4]); ctx.strokeStyle = '#d6bb7c'; ctx.beginPath(); ctx.arc(p.X(5.5), p.Y(2.5), p.cell * 0.46, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); }
    const z = (a: number) => clamp((t - a) / 0.15) * (1 - clamp((t - a - 0.85) / 0.2));
    tecla(p, 'Ctrl + Z', 8.6, 0.8, Math.max(z(3.8), z(5.2)), 'desfazer');
  },
};

/** Áreas: medida enquanto desenha, cor trocando na paleta. */
const AREAS: Cena = {
  dur: 7.4, parado: 4.4,
  draw(p, t) {
    grade(p);
    const { ctx, cell } = p;
    const sw = 0.42, gap = 0.1, px0 = 0.55, py0 = 0.4;
    const swX = (i: number) => px0 + i * (sw + gap) + sw / 2;
    const cores: string[] = SHAPE_COLORS.map(c => c.hex);
    // cor atual: dourado → vermelho (3,4 s) → turquesa (4,8 s)
    let cor = cores[0], escolhida = 0;
    if (t >= 4.8) { cor = mixCor(cores[1], cores[4], fase(t, 4.8, 5.05)); escolhida = 4; }
    else if (t >= 3.4) { cor = mixCor(cores[0], cores[1], fase(t, 3.4, 3.65)); escolhida = 1; }
    // a área
    const c: [number, number] = [5.5, 3.5];
    const arraste = t < 0.8 ? 0 : t < 2.2 ? fase(t, 0.8, 2.2) * 2.15 : 2.15;
    const raio = arraste < 0.5 ? 0 : Math.max(1, Math.round(arraste));
    const sai = 1 - fase(t, 6.6, 7.1);
    let r = token(p, FOTO.ciclope, 6.5, 2.5, { alpha: 1 }); nome(p, 'Ciclope', 6.5, 2.5, r);
    if (raio > 0 && sai > 0) {
      ctx.save(); ctx.globalAlpha = sai;
      ctx.beginPath(); ctx.arc(p.X(c[0]), p.Y(c[1]), raio * cell, 0, Math.PI * 2);
      ctx.fillStyle = withAlpha(cor, 0.24); ctx.fill(); ctx.strokeStyle = cor; ctx.lineWidth = 2; ctx.stroke();
      ctx.restore();
      if (t < 2.6) texto(p, `${String(raio * 1.5).replace('.', ',')} m`, c[0], c[1] - raio - 0.3, { tam: 0.3, cor: '#efe5d0', alinhar: 'center', peso: 700 });
    }
    r = token(p, FOTO.aria, 1.5, 4.0); nome(p, 'Aria', 1.5, 4.0, r);
    // paleta
    caixa(p, px0 - 0.15, py0 - 0.15, swX(7) + sw / 2 + 0.15, py0 + sw + 0.15, 'rgba(22,19,15,0.94)', '#5a4b33');
    cores.forEach((h, i) => {
      caixa(p, swX(i) - sw / 2, py0, swX(i) + sw / 2, py0 + sw, h);
      if (i === escolhida) { ctx.strokeStyle = '#efe5d0'; ctx.lineWidth = 2; ctx.strokeRect(p.X(swX(i) - sw / 2) - 2, p.Y(py0) - 2, sw * cell + 4, sw * cell + 4); }
    });
    // mouse
    let mx = c[0], my = c[1], ap = 0;
    if (t < 0.6) { mx = mix(7.8, c[0], fase(t, 0, 0.6)); my = mix(4.8, c[1], fase(t, 0, 0.6)); }
    else if (t < 2.4) { mx = c[0] + arraste; }
    else if (t < 3.4) { const k = fase(t, 2.5, 3.3); mx = mix(c[0] + 2.15, swX(1), k); my = mix(c[1], py0 + sw / 2, k); }
    else if (t < 4.8) { const k = fase(t, 3.9, 4.7); mx = mix(swX(1), swX(4), k); my = py0 + sw / 2; }
    else { const k = fase(t, 5.2, 6.2); mx = mix(swX(4), 8.2, k); my = mix(py0 + sw / 2, 4.6, k); }
    if (t >= 3.4 && t < 3.9) ap = (t - 3.4) / 0.5;
    if (t >= 4.8 && t < 5.3) ap = (t - 4.8) / 0.5;
    cursor(p, mx, my, ap);
  },
};

/** Ficha: "-7" e "+5" direto nos pontos de vida. */
const FICHA: Cena = {
  dur: 8, parado: 3,
  draw(p, t) {
    grade(p);
    const { ctx, cell } = p;
    caixa(p, 2.4, 0.55, 7.6, 5.05, '#1c1814', '#5a4b33');
    const r = token(p, FOTO.borin, 3.15, 1.35, { escala: 0.9 });
    ctx.save(); drawOrnateName(ctx, 'Borin', p.X(4.6), p.Y(1.35), Math.max(13, cell * 0.42)); ctx.restore();
    void r;
    texto(p, 'PONTOS DE VIDA', 2.9, 2.25, { tam: 0.19, cor: '#b09a6a', peso: 700 });
    // valor: 24 → 17 (Enter em 2,3 s) → 22 (Enter em 5,2 s)
    let vida = 24;
    if (t >= 2.3) vida = mix(24, 17, fase(t, 2.3, 2.8));
    if (t >= 5.2) vida = mix(17, 22, fase(t, 5.2, 5.7));
    const foco = (t >= 0.9 && t < 2.3) || (t >= 3.8 && t < 5.2);
    let escrito = '';
    if (t >= 1.3 && t < 2.3) escrito = t >= 1.6 ? '-7' : '-';
    if (t >= 4.2 && t < 5.2) escrito = t >= 4.5 ? '+5' : '+';
    const flash = t >= 2.3 && t < 3.0 ? ['#a5483a', 1 - (t - 2.3) / 0.7] as const : t >= 5.2 && t < 5.9 ? ['#6f8f4e', 1 - (t - 5.2) / 0.7] as const : null;
    caixa(p, 2.9, 2.5, 5.0, 3.5, flash ? withAlpha(flash[0], 0.35 * flash[1]) : '#15120f', foco ? '#d6bb7c' : '#3a3229');
    const mostra = foco ? escrito : String(Math.round(vida));
    texto(p, mostra, 3.95, 3.02, { tam: 0.62, cor: '#efe5d0', alinhar: 'center', peso: 700 });
    if (foco && Math.floor(t * 2.5) % 2 === 0) {
      ctx.font = `700 ${cell * 0.62}px Alegreya, Georgia, serif`;
      const w = ctx.measureText(mostra).width;
      ctx.fillStyle = '#d6bb7c'; ctx.fillRect(p.X(3.95) + w / 2 + 2, p.Y(2.72), 2, cell * 0.6);
    }
    texto(p, '/ 30', 5.2, 3.02, { tam: 0.34, cor: '#968a78' });
    // barra
    caixa(p, 2.9, 3.85, 7.1, 4.12, '#2a1712');
    caixa(p, 2.9, 3.85, mix(2.9, 7.1, vida / 30), 4.12, vida < 12 ? '#a5483a' : vida < 20 ? '#a8893a' : '#6f7d45');
    const e = (a: number) => clamp((t - a) / 0.12) * (1 - clamp((t - a - 0.55) / 0.2));
    tecla(p, 'Enter', 6.4, 2.95, Math.max(e(2.05), e(4.95)));
  },
};

const CENAS: Partial<Record<CenaId, Cena>> = { entrar: ENTRAR, centro: CENTRO, aneis: ANEIS, ping: PING, desfazer: DESFAZER, areas: AREAS, ficha: FICHA };

function CenaCanvas({ cena, titulo, className = '' }: { cena: Cena; titulo: string; className?: string }) {
  const boxRef = useRef<HTMLDivElement>(null), cvRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const box = boxRef.current, cv = cvRef.current;
    if (!box || !cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const reduz = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let W = 0, H = 0, dpr = 1, cell = 30, ox = 0, oy = 0;
    const p: Pintor = { ctx, W, H, cell, X: x => ox + x * cell, Y: y => oy + y * cell };
    const resize = () => {
      W = box.clientWidth; H = box.clientHeight; if (!W || !H) return;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      cell = Math.max(W / COLS, H / ROWS); ox = (W - COLS * cell) / 2; oy = (H - ROWS * cell) / 2;
      Object.assign(p, { W, H, cell });
    };
    let t0 = performance.now(), pausadoEm: number | null = null, raf = 0, visivel = false, vivo = true;
    const quadro = (now: number) => {
      raf = 0;
      if (!vivo || !W) return;
      const t = reduz ? cena.parado : ((now - t0) / 1000) % cena.dur;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cena.draw(p, t);
      // entra e sai do escuro a cada volta
      if (!reduz) {
        const escuro = Math.max(1 - t / 0.3, (t - (cena.dur - 0.35)) / 0.35);
        if (escuro > 0) { ctx.fillStyle = `rgba(13,11,9,${clamp(escuro) * 0.85})`; ctx.fillRect(0, 0, W, H); }
      }
      if (!reduz && visivel && !document.hidden) raf = requestAnimationFrame(quadro);
    };
    const pede = () => { if (vivo && !raf) raf = requestAnimationFrame(quadro); };
    const tocar = () => { if (pausadoEm !== null) { t0 += performance.now() - pausadoEm; pausadoEm = null; } pede(); };
    const parar = () => { if (raf) cancelAnimationFrame(raf); raf = 0; if (pausadoEm === null) pausadoEm = performance.now(); };
    const ro = new ResizeObserver(() => { resize(); pede(); });
    ro.observe(box);
    const io = new IntersectionObserver(([e]) => { visivel = e.isIntersecting; if (visivel && !document.hidden) tocar(); else parar(); });
    io.observe(box);
    const onVis = () => (document.hidden || !visivel ? parar() : tocar());
    document.addEventListener('visibilitychange', onVis);
    const pendentes: HTMLImageElement[] = [];
    for (const src of Object.values(FOTO)) { const im = foto(src); if (!im.complete) { im.addEventListener('load', pede, { once: true }); pendentes.push(im); } }
    document.fonts?.load('500 20px "Grenze Gotisch"').then(pede).catch(() => {});
    return () => { vivo = false; parar(); pendentes.forEach(im => im.removeEventListener('load', pede)); ro.disconnect(); io.disconnect(); document.removeEventListener('visibilitychange', onVis); };
  }, [cena]);
  return (
    <div ref={boxRef} className={`relative overflow-hidden bg-[#0d0b09] ${className}`} role="img" aria-label={titulo}>
      <canvas ref={cvRef} className="absolute inset-0 w-full h-full" />
    </div>
  );
}

/** A animação de uma novidade, ocupando a caixa em que for posta (dê altura ou proporção pelo className). */
export function CenaNovidade({ id, titulo, className = '' }: { id: CenaId; titulo: string; className?: string }) {
  if (id === 'inicial') return <MesaViva cena="visao" className={className} titulo={titulo} />;
  if (id === 'dados') return <div className={`relative inicio-dados ${className}`} role="img" aria-label={titulo}><DadosVitrine className="absolute inset-0" /></div>;
  const cena = CENAS[id];
  return cena ? <CenaCanvas cena={cena} titulo={titulo} className={className} /> : <div className={`inicio-grade ${className}`} />;
}
