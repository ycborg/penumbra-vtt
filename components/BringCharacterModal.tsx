import React, { useEffect, useState } from 'react';
import { Nome } from './Nome';
import { X } from 'lucide-react';
import { api, LibraryCharacter } from '../lib/api';
import { navigate } from '../lib/router';
import { Avatar } from './Avatar';

/**
 * Lista dos personagens da conta (a biblioteca do hub).
 * mode 'link' ("Trazer personagem", jogador): a ficha entra no mapa perto do grupo e continua sendo
 * a mesma da biblioteca. mode 'copy' (mestre): uma cópia vira token do mestre nesta mesa.
 */
export function BringCharacterModal({ mode = 'link', alreadyHere, onBring, onClose }: {
  mode?: 'link' | 'copy';
  alreadyHere: Set<string>;
  onBring: (characterId: string) => Promise<void>;
  onClose: () => void;
}) {
  const [list, setList] = useState<LibraryCharacter[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    api<LibraryCharacter[]>('/characters').then(setList).catch(err => setError(err instanceof Error ? err.message : 'Erro ao carregar.'));
  }, []);

  const bring = async (id: string) => {
    setBusy(id);
    setError('');
    try {
      await onBring(id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível trazer o personagem.');
      setBusy(null);
    }
  };

  const available = list?.filter(c => !alreadyHere.has(c.id)) ?? [];

  return (
    <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/60 backdrop-blur-[2px] p-4 animate-fade-quick" onMouseDown={onClose}>
      <div className="madeira cantos relative w-full max-w-md animate-fade-in border border-fantasy-600 rounded-sm shadow-[0_24px_60px_rgba(0,0,0,0.9)]" onMouseDown={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3 border-b border-fantasy-700">
          <h2 className="text-[19px] text-fantasy-accent">{mode === 'copy' ? 'Importar dos seus personagens' : 'Trazer personagem'}</h2>
          <button onClick={onClose} className="p-1 text-gray-500 hover:text-white" aria-label="Fechar"><X size={18} /></button>
        </div>
        <div className="p-4 max-h-[60vh] overflow-y-auto space-y-2">
          {mode === 'copy' && <p className="text-[13.5px] text-gray-500 leading-snug">Uma cópia entra como token seu, oculto e na bancada. A ficha original continua igual em Personagens.</p>}
          {error && <p className="text-xs text-red-400">{error}</p>}
          {!list && !error && <p className="text-xs text-gray-500">Carregando…</p>}
          {list && available.length === 0 && (
            <p className="text-sm text-gray-400 leading-relaxed">
              {list.length === 0 ? 'Você ainda não tem personagens.' : 'Todos os seus personagens já estão nesta mesa.'}{' '}
              Crie fichas em <button className="underline text-fantasy-accent hover:text-white" onClick={() => navigate('/personagens')}>Personagens</button>, no hub.
            </p>
          )}
          {available.map(c => (
            <button
              key={c.id}
              onClick={() => bring(c.id)}
              disabled={!!busy}
              className="font-sans w-full flex items-center gap-3 p-3 rounded-sm border border-fantasy-700 bg-black/25 hover:border-fantasy-accent hover:bg-fantasy-700 text-left transition-colors disabled:opacity-50"
            >
              <div className="anel-ouro w-10 h-10 rounded-full p-[3px] shrink-0 [&>*]:rounded-full">
                <Avatar character={{ name: c.name, avatar: c.avatar, color: c.color }} className="w-full h-full" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[16px] text-gray-100 truncate"><Nome texto={c.name} /></div>
                <div className="text-[12.5px] text-fantasy-accent truncate">{c.classLevel}{c.hpMax !== null && <span className="text-gray-500"> · HP {c.hpCurrent}/{c.hpMax}</span>}</div>
              </div>
              <span className="text-[12.5px] font-bold uppercase tracking-wider text-gray-500">{busy === c.id ? (mode === 'copy' ? 'Importando…' : 'Trazendo…') : (mode === 'copy' ? 'Importar' : 'Trazer')}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
