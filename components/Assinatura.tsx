import React from 'react';

/** Assinatura do desenvolvedor: "ycborg" em JetBrains Mono ExtraBold itálico, tudo minúsculo (a marca dele). */
export function Assinatura({ className = '' }: { className?: string }) {
  return (
    <span className={className}>
      Desenvolvido por <span className="assinatura">ycborg</span>
    </span>
  );
}
