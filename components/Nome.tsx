import React from 'react';

/**
 * Nome de personagem, mapa, lugar ou mesa: fonte gótica (Grenze Gotisch) e a primeira letra em iluminura (caixa).
 * Usar em toda menção a esses nomes, para a identidade ficar igual em todo o VTT.
 */
export function Nome({ texto, className = '', title }: { texto: string; className?: string; title?: string }) {
  const limpo = (texto || '').trim();
  const [primeira = '', ...resto] = Array.from(limpo);
  return (
    <span className={`nome ${className}`} title={title}>
      {/* Leitores de tela leem o nome inteiro, não "A" + "ria". */}
      <span className="sr-only">{limpo}</span>
      <span aria-hidden="true">
        {primeira && <span className="inicial">{primeira}</span>}
        {resto.join('')}
      </span>
    </span>
  );
}
