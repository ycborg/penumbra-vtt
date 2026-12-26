import React from 'react';

/**
 * Fundo de "penumbra": luz de vela no centro, oscilando, e sombra nas bordas (estilos .vela-* no index.css).
 * - forte: tela de entrada, convite e carregamento da mesa (a sombra também balança).
 * - fraca: hub; só a luz oscila de leve, para não cansar quem fica lendo os cartões.
 * `fixa` prende o efeito na janela (para páginas que rolam). O conteúdo por cima precisa ser posicionado (`relative`) e vir depois no HTML.
 */
export function Vela({ fraca = false, fixa = false }: { fraca?: boolean; fixa?: boolean }) {
  const mods = `${fraca ? ' vela-fraca' : ''}${fixa ? ' vela-fixa' : ''}`;
  return (
    <>
      <div className={`vela-luz${mods}`} aria-hidden="true" />
      <div className={`vela-sombra${mods}`} aria-hidden="true" />
    </>
  );
}
