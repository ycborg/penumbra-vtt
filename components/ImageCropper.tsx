import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Minus, Plus } from 'lucide-react';
import { btn, Modal } from '../hub/ui';

/**
 * Recorte de foto antes de enviar: arraste para posicionar e use o zoom para escolher o pedaço.
 * Serve para foto de token e de perfil (quadrada, com guia redonda) e para capa de mesa (16:9).
 * Sai já no tamanho certo, então nada fica esticado nem cortado sem a pessoa ver.
 */
export interface CropOptions {
  /** Largura ÷ altura do recorte (1 = quadrado; 16/9 = capa). */
  aspect: number;
  /** Largura final em pixels. */
  width: number;
  /** Mostra a guia redonda (token, perfil). */
  round?: boolean;
  title?: string;
}

/** GIF não passa pelo recorte (o canvas perderia a animação). */
export const canCrop = (file: File) => file.type !== 'image/gif';

const FRAME_MAX_W = 420;
const FRAME_MAX_H = 320;
const MAX_ZOOM = 4;

export function ImageCropper({ file, options, onCancel, onDone }: {
  file: File;
  options: CropOptions;
  onCancel: () => void;
  onDone: (blob: Blob) => void;
}) {
  const { aspect, width, round = false, title = 'Ajustar foto' } = options;
  // Endereço temporário da foto: criado e descartado no mesmo efeito (com useMemo, o React em
  // desenvolvimento desmonta e monta de novo e a foto sumia antes de carregar).
  const [url, setUrl] = useState('');
  useEffect(() => {
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);

  const frameW = Math.min(FRAME_MAX_W, FRAME_MAX_H * aspect);
  const frameH = frameW / aspect;

  const imgRef = useRef<HTMLImageElement>(null);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const drag = useRef<{ px: number; py: number; x: number; y: number } | null>(null);

  // Zoom 1 = a foto cobre o quadro inteiro, sem sobra.
  const baseScale = natural ? Math.max(frameW / natural.w, frameH / natural.h) : 1;
  const scale = baseScale * zoom;

  const clampPos = (x: number, y: number, s = scale) => {
    if (!natural) return { x, y };
    return {
      x: Math.min(0, Math.max(frameW - natural.w * s, x)),
      y: Math.min(0, Math.max(frameH - natural.h * s, y)),
    };
  };

  const onLoad = () => {
    const img = imgRef.current;
    if (!img || !img.naturalWidth) return setError('Não foi possível ler essa imagem.');
    const n = { w: img.naturalWidth, h: img.naturalHeight };
    const s = Math.max(frameW / n.w, frameH / n.h);
    setNatural(n);
    setZoom(1);
    setPos({ x: (frameW - n.w * s) / 2, y: (frameH - n.h * s) / 2 }); // começa centralizada
  };

  /** Zoom mantendo fixo o ponto do quadro em (fx, fy) — o centro, ou onde está o mouse. */
  const zoomTo = (next: number, fx = frameW / 2, fy = frameH / 2) => {
    const z = Math.min(MAX_ZOOM, Math.max(1, next));
    const ns = baseScale * z;
    const ix = (fx - pos.x) / scale, iy = (fy - pos.y) / scale;
    setZoom(z);
    setPos(clampPos(fx - ix * ns, fy - iy * ns, ns));
  };

  const onPointerDown = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { px: e.clientX, py: e.clientY, x: pos.x, y: pos.y };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (d) setPos(clampPos(d.x + e.clientX - d.px, d.y + e.clientY - d.py));
  };
  const onPointerUp = () => { drag.current = null; };
  const onWheel = (e: React.WheelEvent) => {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    zoomTo(zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1), e.clientX - rect.left, e.clientY - rect.top);
  };

  const confirm = () => {
    const img = imgRef.current;
    if (!img || !natural) return;
    setBusy(true);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width);
    canvas.height = Math.round(width / aspect);
    const ctx = canvas.getContext('2d');
    if (!ctx) { setBusy(false); return setError('Seu navegador não conseguiu recortar a imagem.'); }
    ctx.imageSmoothingQuality = 'high';
    // Pedaço da foto que está dentro do quadro.
    ctx.drawImage(img, -pos.x / scale, -pos.y / scale, frameW / scale, frameH / scale, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(b => {
      setBusy(false);
      if (b) onDone(b); else setError('Não foi possível converter a imagem.');
    }, 'image/webp', 0.88);
  };

  // Portal no <body>: aberto de dentro da ficha flutuante, o modal não fica preso nela.
  // z-[90]: acima da ficha (z-60 solta, z-80 no celular) de onde ele costuma ser aberto.
  // Eventos de um portal sobem pela árvore do React até quem o renderizou (ex.: a foto da ficha,
  // que abre o seletor de arquivo ao ser clicada). Aqui eles param.
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  return createPortal(
    <div className="relative z-[90]" onClick={stop} onMouseDown={stop} onMouseUp={stop} onPointerDown={stop} onPointerUp={stop} onDoubleClick={stop} onWheel={stop} onKeyDown={stop} onContextMenu={stop}>
    <Modal title={title} onClose={onCancel}>
      <div className="flex flex-col items-center gap-4">
        <div
          className="relative overflow-hidden bg-black/60 rounded-sm cursor-grab active:cursor-grabbing touch-none select-none"
          style={{ width: frameW, height: frameH }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onWheel={onWheel}
        >
          <img
            ref={imgRef}
            src={url || undefined}
            alt=""
            draggable={false}
            onLoad={onLoad}
            onError={() => setError('Não foi possível ler essa imagem.')}
            className="absolute left-0 top-0 max-w-none pointer-events-none"
            style={natural ? { width: natural.w * scale, height: natural.h * scale, transform: `translate(${pos.x}px, ${pos.y}px)` } : { opacity: 0 }}
          />
          {/* Guia: o que fica de fora escurece; no token, o círculo é o que aparece no mapa. */}
          <div
            className={`absolute inset-0 pointer-events-none border border-fantasy-accent/70 ${round ? 'rounded-full shadow-[0_0_0_9999px_rgba(0,0,0,0.55)]' : ''}`}
          />
        </div>

        <div className="flex items-center gap-3 w-full max-w-xs">
          <button type="button" className="text-gray-400 hover:text-white" onClick={() => zoomTo(zoom / 1.2)} aria-label="Afastar"><Minus size={16} /></button>
          <input
            type="range"
            min={1}
            max={MAX_ZOOM}
            step={0.01}
            value={zoom}
            onChange={e => zoomTo(Number(e.target.value))}
            className="flex-1 accent-[#b09a6a]"
            aria-label="Zoom"
          />
          <button type="button" className="text-gray-400 hover:text-white" onClick={() => zoomTo(zoom * 1.2)} aria-label="Aproximar"><Plus size={16} /></button>
        </div>
        <p className="text-[13px] text-gray-500 -mt-2">Arraste para posicionar. Use o zoom ou a roda do mouse.</p>
        {error && <p className="text-sm text-red-400">{error}</p>}

        <div className="flex justify-end gap-2 w-full">
          <button type="button" className={btn.ghost} onClick={onCancel}>Cancelar</button>
          <button type="button" className={btn.primary} onClick={confirm} disabled={!natural || busy}>
            {busy ? 'Recortando…' : 'Usar foto'}
          </button>
        </div>
      </div>
    </Modal>
    </div>,
    document.body,
  );
}
