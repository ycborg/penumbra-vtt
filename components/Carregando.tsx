import React, { useEffect, useState } from 'react';
import { Nome } from './Nome';
import { Vela } from './Vela';

/**
 * Espera curta não mostra nada: o aviso só aparece se demorar mais que `ms`. No dia a dia o site é rápido,
 * e um carregamento que pisca por um instante incomoda mais do que ajuda.
 */
export function useAtraso(ms = 300) {
  const [passou, setPassou] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setPassou(true), ms);
    return () => window.clearTimeout(t);
  }, [ms]);
  return passou;
}

/**
 * D20 em 2D, "rolando aos trancos": gira um terço, para, gira de novo, e o número troca a cada parada.
 * Com "reduzir movimento" fica parado no 20 (estilos .d20-* no index.css).
 */
export function D20Rolando({ tamanho = 64 }: { tamanho?: number }) {
  return (
    <svg className="d20" width={tamanho} height={tamanho} viewBox="0 0 100 100" aria-hidden="true">
      <g className="d20-corpo" fill="none" stroke="#d6bb7c" strokeWidth="2.6" strokeLinejoin="round">
        <polygon points="50,10 84.6,30 84.6,70 50,90 15.4,70 15.4,30" fill="#2a221b" />
        <polygon points="50,27 72,64 28,64" fill="#3a2d22" />
        <path d="M50,27 L15.4,30 M50,27 L50,10 M50,27 L84.6,30 M72,64 L84.6,30 M72,64 L84.6,70 M72,64 L50,90 M28,64 L15.4,30 M28,64 L15.4,70 M28,64 L50,90" />
      </g>
      <text className="d20-num d20-n1" x="50" y="56">20</text>
      <text className="d20-num d20-n2" x="50" y="56">7</text>
      <text className="d20-num d20-n3" x="50" y="56">13</text>
    </svg>
  );
}

/**
 * Carregamento de tela inteira (abrir o site, abrir uma mesa): fundo escuro, a luz do site pulsando,
 * o nome Penumbra e o D20 rolando embaixo. O fundo vem na hora; o nome e o dado, só se a espera passar de um instante.
 */
export function CarregandoTela() {
  const mostrar = useAtraso(300);
  return (
    <div className="carregando relative h-dvh overflow-hidden" role="status" aria-label="Carregando">
      <Vela />
      {mostrar && (
        <div className="carregando-miolo animate-fade-in">
          <Nome texto="Penumbra" className="inicio-logo carregando-logo" />
          <D20Rolando />
        </div>
      )}
    </div>
  );
}

/** Cartões-fantasma no formato dos cartões de mesa (capa + duas linhas), enquanto a lista carrega. */
export function FantasmasDeMesa({ quantos = 3 }: { quantos?: number }) {
  const mostrar = useAtraso(300);
  if (!mostrar) return null;
  return (
    <div className="grid grid-cols-1 gap-6 phone:gap-4 sm:grid-cols-2 lg:grid-cols-3" role="status" aria-label="Carregando mesas">
      {Array.from({ length: quantos }, (_, i) => (
        <div key={i} className="fantasma" style={{ animationDelay: `${i * 0.15}s` }}>
          <div className="aspect-video fantasma-capa" />
          <div className="px-4 py-3.5 phone:px-3">
            <div className="fantasma-linha w-3/5" />
            <div className="fantasma-linha fina w-2/5 mt-2.5" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Cartões-fantasma no formato dos cartões de personagem (retrato redondo + linhas). */
export function FantasmasDePersonagem({ quantos = 3 }: { quantos?: number }) {
  const mostrar = useAtraso(300);
  if (!mostrar) return null;
  return (
    <div className="grid grid-cols-1 gap-5 phone:gap-2.5 sm:grid-cols-2 lg:grid-cols-3" role="status" aria-label="Carregando personagens">
      {Array.from({ length: quantos }, (_, i) => (
        <div key={i} className="fantasma flex items-center gap-4 phone:gap-3 p-4 phone:p-3" style={{ animationDelay: `${i * 0.15}s` }}>
          <div className="fantasma-capa w-16 h-16 phone:w-11 phone:h-11 rounded-full shrink-0" />
          <div className="flex-1 min-w-0">
            <div className="fantasma-linha w-3/5" />
            <div className="fantasma-linha fina w-2/5 mt-2.5" />
          </div>
        </div>
      ))}
    </div>
  );
}
