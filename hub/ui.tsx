import React, { useEffect } from 'react';
import { X } from 'lucide-react';

/** Peças visuais do hub, na identidade da mesa: ébano leve, dourado fosco, IM Fell nos títulos, Alegreya nos botões. */

export const btn = {
  primary:
    'inline-flex items-center justify-center gap-2 px-4 py-2 whitespace-nowrap rounded-sm bg-fantasy-accent text-fantasy-900 text-[15px] font-medium hover:bg-fantasy-accentHover transition-colors disabled:opacity-40 disabled:cursor-not-allowed',
  ghost:
    'inline-flex items-center justify-center gap-2 px-4 py-2 whitespace-nowrap rounded-sm border border-fantasy-600 text-fantasy-accent text-[15px] hover:bg-black/30 hover:text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed',
  danger:
    'inline-flex items-center justify-center gap-2 px-4 py-2 whitespace-nowrap rounded-sm border border-[#8a3d30] text-[#c0705e] text-[15px] hover:bg-fantasy-danger hover:text-white transition-colors disabled:opacity-40',
  text: 'text-xs text-gray-400 hover:text-white transition-colors',
};

export const input =
  'w-full bg-black/30 border border-fantasy-600 rounded-sm px-3 py-2 text-[15px] text-gray-100 placeholder:text-gray-600 outline-none focus:border-fantasy-accent transition-colors';

export const label = 'block font-ui text-[13px] tracking-wide text-gray-500 mb-1.5';

export function Modal({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 phone:p-2 animate-fade-in" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-label={title}
        className={`w-full ${wide ? 'max-w-2xl' : 'max-w-md'} max-h-[90dvh] flex flex-col madeira cantos relative border border-fantasy-600 rounded-sm shadow-2xl`}
        onMouseDown={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 phone:px-4 phone:py-3 border-b border-fantasy-700">
          <h2 className="text-[20px] phone:text-[17px] text-fantasy-accent">{title}</h2>
          <button onClick={onClose} className="text-gray-500 hover:text-white" aria-label="Fechar"><X size={18} /></button>
        </div>
        <div className="overflow-y-auto p-5 phone:p-4">{children}</div>
      </div>
    </div>
  );
}

export function UserAvatar({ name, url, size = 32 }: { name: string; url: string | null; size?: number }) {
  const style = { width: size, height: size };
  if (url) return <img src={url} alt="" style={style} className="rounded-full object-cover border border-fantasy-600" />;
  return (
    <div style={style} className="rounded-full bg-fantasy-700 border border-fantasy-600 flex items-center justify-center font-ui text-[13.5px] text-gray-300">
      {name.substring(0, 2).toUpperCase()}
    </div>
  );
}

export function ErrorText({ children }: { children: React.ReactNode }) {
  if (!children) return null;
  return <p className="text-xs text-red-400 mt-2">{children}</p>;
}

/** Capa da mesa, ou um fundo neutro com a inicial quando não há imagem. */
export function Cover({ src, name, className = '' }: { src: string | null; name: string; className?: string }) {
  if (src) return <img src={src} alt="" className={`object-cover ${className}`} />;
  return (
    <div className={`flex items-center justify-center bg-gradient-to-br from-fantasy-700 via-fantasy-800 to-fantasy-900 ${className}`}>
      <span className="font-['Grenze_Gotisch'] font-medium text-6xl text-[#e3cf9f]/20 select-none">{name.trim().charAt(0).toUpperCase() || '?'}</span>
    </div>
  );
}

export const errorMessage = (err: unknown) => (err instanceof Error ? err.message : 'Algo deu errado. Tente de novo.');
