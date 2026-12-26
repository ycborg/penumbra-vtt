import React, { useEffect, useReducer, useRef, useState } from 'react';

/**
 * Painel que se arrasta pela tela segurando a barra de título (bandeja de dados, iniciativa).
 * `pos` null = ainda no lugar padrão; depois de arrastado, fica onde foi solto (inclusive ao reabrir).
 * Funciona com mouse e com o dedo (a barra de título precisa de `touch-none` para o toque não rolar a página).
 */
/**
 * Quem fica por cima: o painel aberto ou tocado por último (bandeja de dados, iniciativa).
 * Camadas 61, 62…: acima da coluna de ferramentas (60), abaixo da ficha no celular (79/80).
 */
const order: string[] = [];
const listeners = new Set<() => void>();
const raise = (key: string) => {
  if (order[order.length - 1] === key) return;
  const i = order.indexOf(key);
  if (i >= 0) order.splice(i, 1);
  order.push(key);
  listeners.forEach(f => f());
};

/**
 * Só a camada, para janelas que já se arrastam do seu jeito (a ficha): entra na mesma fila da
 * bandeja de dados e da iniciativa, e fica por cima quando é aberta ou tocada.
 */
export function useFloatingLayer(key: string, enabled = true) {
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  useEffect(() => { listeners.add(rerender); return () => { listeners.delete(rerender); }; }, []);
  const front = () => { if (enabled) raise(key); };
  useEffect(() => { if (enabled) raise(key); }, [enabled]);
  return { front, z: enabled && order.includes(key) ? 61 + order.indexOf(key) : undefined };
}

/** Onde cada painel foi deixado, para lembrar mesmo quando ele some da tela ao fechar (até recarregar a página). */
const lastPos = new Map<string, { x: number; y: number }>();

export function useFloatingDrag<T extends HTMLElement = HTMLDivElement>(key?: string) {
  const ref = useRef<T>(null);
  const [pos, setPosState] = useState<{ x: number; y: number } | null>(() => {
    const p = key ? lastPos.get(key) : undefined;
    // A tela pode ter girado desde então: garante que o canto de cima fica à vista.
    return p ? { x: Math.max(8, Math.min(p.x, window.innerWidth - 120)), y: Math.max(8, Math.min(p.y, window.innerHeight - 80)) } : null;
  });
  const setPos = (p: { x: number; y: number }) => { if (key) lastPos.set(key, p); setPosState(p); };
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  useEffect(() => { listeners.add(rerender); return () => { listeners.delete(rerender); }; }, []);
  /** Traz este painel para cima dos outros (ao abrir e ao tocar nele). */
  const front = () => { if (key) raise(key); };
  const z = key && order.includes(key) ? 61 + order.indexOf(key) : undefined;

  /** Ligar no onPointerDown da barra de título. Botões dentro dela continuam clicáveis. */
  const startDrag = (e: React.PointerEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button, input, select, textarea')) return;
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    e.preventDefault();
    front();
    const id = e.pointerId;
    const dx = e.clientX - rect.left, dy = e.clientY - rect.top;
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      setPos({
        x: Math.max(8, Math.min(ev.clientX - dx, window.innerWidth - rect.width - 8)),
        y: Math.max(8, Math.min(ev.clientY - dy, window.innerHeight - rect.height - 8)),
      });
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      document.body.style.userSelect = '';
    };
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  return { ref, pos, startDrag, z, front };
}
