import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import type { DiceStage, DiceTheme, DieRequest } from '../lib/dice3d';
import { getLocalPrefs } from '../lib/localPrefs';
import { playRollInChat } from '../lib/sound';

export interface Dice3DHandle {
  /** Rola os dados no tabuleiro; resolve quando eles param. */
  roll(dice: DieRequest[], theme?: DiceTheme): Promise<void>;
}

/**
 * Camada dos dados 3D sobre o mapa. O motor (three.js + física) não entra na abertura da mesa:
 * é baixado em segundo plano logo depois. Com os dados 3D desligados no perfil, não anima nem toca nada.
 */
export const Dice3DLayer = forwardRef<Dice3DHandle>(function Dice3DLayer(_, ref) {
  const box = useRef<HTMLDivElement>(null);
  const stage = useRef<Promise<DiceStage> | null>(null);

  useImperativeHandle(ref, () => ({
    async roll(dice, theme) {
      if (!box.current) return;
      // Sem os dados 3D, nada de animação nem do som deles: o resultado vai direto para o chat,
      // e toca a página se o chat não estiver aberto.
      if (!getLocalPrefs().dice3d) { playRollInChat(); return; }
      if (!stage.current) {
        const el = box.current;
        stage.current = import('../lib/dice3d').then(m => m.createDiceStage(el));
      }
      const s = await stage.current;
      await s.roll(dice, theme);
    },
  }), []);

  useEffect(() => () => { stage.current?.then(s => s.dispose()).catch(() => {}); }, []);

  // Baixa o motor em segundo plano uns segundos depois de a mesa abrir (com o navegador parado):
  // a primeira rolagem não espera o download. Só baixa o código; a cena 3D nasce na primeira rolagem.
  useEffect(() => {
    if (!getLocalPrefs().dice3d) return;
    const idle = (cb: () => void) => (typeof window.requestIdleCallback === 'function' ? window.requestIdleCallback(cb, { timeout: 8000 }) : setTimeout(cb, 0));
    const t = window.setTimeout(() => idle(() => { import('../lib/dice3d').catch(() => {}); }), 3000);
    return () => window.clearTimeout(t);
  }, []);

  return <div ref={box} className="absolute inset-0 pointer-events-none z-[70]" aria-hidden />;
});
