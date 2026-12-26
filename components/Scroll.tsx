import React from 'react';

const roll = 'w-3 shrink-0 rounded-full bg-[linear-gradient(90deg,#4f3d24,#9a8358_45%,#5c4a2e)] shadow-[0_2px_6px_rgba(0,0,0,0.7)]';

/**
 * Pergaminho aberto (rolos nas pontas): o nome da mesa no topo e o nome de cada mapa no tabuleiro.
 */
export function Scroll({ children, small, className = '', style }: {
  children: React.ReactNode;
  small?: boolean;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <div className={`select-none pointer-events-none flex items-stretch ${className}`} style={style}>
      <div className={`${roll} ${small ? 'w-2.5 -mr-1 my-[-2px]' : '-mr-1.5 my-[-3px]'}`} />
      <div className={`relative min-w-0 text-center bg-[linear-gradient(180deg,#cdbf9c,#bfae86_55%,#ae9c72)] shadow-[inset_0_0_14px_rgba(92,69,39,0.55),0_8px_18px_-6px_rgba(0,0,0,0.9)] ${small ? 'px-5 py-1' : 'px-8 py-2'}`}>
        {children}
      </div>
      <div className={`${roll} ${small ? 'w-2.5 -ml-1 my-[-2px]' : '-ml-1.5 my-[-3px]'}`} />
    </div>
  );
}

/** Texto do pergaminho: nome em Grenze Gotisch, marrom escuro. */
export const scrollText = 'nome leading-normal text-[#33281a] truncate [text-shadow:0_1px_0_rgba(255,240,200,0.35)]';
