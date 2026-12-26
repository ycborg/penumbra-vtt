import { useEffect, useState } from 'react';

/**
 * Tamanho de tela da mesa:
 * - desktop: computador e tablet grande (barra lateral à direita, ferramentas na coluna);
 * - portrait: celular em pé (mapa em cima, gaveta com Tokens/Chat/Mestre embaixo);
 * - landscape: celular deitado (mapa e barra lateral lado a lado, mais estreita).
 */
export type ScreenKind = 'desktop' | 'portrait' | 'landscape';

function kind(): ScreenKind {
  if (typeof window === 'undefined') return 'desktop';
  const w = window.innerWidth, h = window.innerHeight;
  if (w < 768 && h >= w) return 'portrait';
  if (h < 520 && w > h) return 'landscape';
  return 'desktop';
}

export function useScreen(): ScreenKind {
  const [k, setK] = useState<ScreenKind>(kind);
  useEffect(() => {
    const on = () => setK(kind());
    window.addEventListener('resize', on);
    window.addEventListener('orientationchange', on);
    return () => { window.removeEventListener('resize', on); window.removeEventListener('orientationchange', on); };
  }, []);
  return k;
}
