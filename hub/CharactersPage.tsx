import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FantasmasDePersonagem } from '../components/Carregando';
import { Nome } from '../components/Nome';
import { Copy, FileUp, Heart, Plus, Search, Trash2, X } from 'lucide-react';
import { api, LibraryCharacter } from '../lib/api';
import { blankCharacter, fromLibrary, sheetOf } from '../lib/characters';
import { CharacterSheetWindow } from '../components/CharacterSheetWindow';
import { Avatar } from '../components/Avatar';
import { Character } from '../types';
import { btn, ErrorText, errorMessage, input } from './ui';
import { uploadDataUrl } from '../lib/images';

const SAVE_DELAY_MS = 700;

/** Para buscar sem ligar para maiúsculas e acentos ("joao" acha "João"). */
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Editor de uma ficha da biblioteca, fora da mesa. É a mesma ficha que está nas mesas:
 * o que mudar aqui aparece lá (e o que o jogador mudar na mesa aparece aqui).
 */
function LibrarySheet({ id, copiedFrom, onClose }: { id: string; copiedFrom: string | null; onClose: () => void }) {
  const [character, setCharacter] = useState<Character | null>(null);
  const [error, setError] = useState('');
  const latest = useRef<Character | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    api<{ data: unknown }>(`/characters/${id}`)
      .then(r => { const c = fromLibrary(id, r.data); latest.current = c; setCharacter(c); })
      .catch(err => setError(errorMessage(err)));
  }, [id]);

  const save = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    if (!latest.current) return Promise.resolve();
    return api(`/characters/${id}`, { method: 'PUT', body: { data: sheetOf(latest.current) } }).catch(err => setError(errorMessage(err)));
  }, [id]);

  const update = (_: string, updates: Partial<Character>) => {
    setCharacter(prev => {
      if (!prev) return prev;
      const next = { ...prev, ...updates };
      latest.current = next;
      return next;
    });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(save, SAVE_DELAY_MS);
  };

  const close = async () => {
    if (timer.current !== undefined) await save();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] animate-fade-quick">
      {error && <div className="absolute top-4 left-1/2 -translate-x-1/2 z-[70] bg-red-950 text-red-200 text-xs px-3 py-2 rounded">{error}</div>}
      {copiedFrom && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-[70] flex items-center gap-2 bg-fantasy-900/95 border border-fantasy-600 text-gray-300 text-xs px-3 py-2 rounded-sm shadow-lg">
          <Copy size={13} className="text-fantasy-accent shrink-0" />
          Cópia salva de "{copiedFrom}". Editar aqui não muda a ficha que está naquela mesa.
        </div>
      )}
      {character && (
        <CharacterSheetWindow
          character={character}
          onClose={close}
          onUpdateCharacter={update}
         
          isGM={false}
          members={[]}
          libraryMode
        />
      )}
    </div>
  );
}

/** "Personagens": a biblioteca de fichas da conta. */
export function CharactersPage() {
  const [list, setList] = useState<LibraryCharacter[] | null>(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');

  const load = useCallback(() => api<LibraryCharacter[]>('/characters').then(setList).catch(err => setError(errorMessage(err))), []);
  useEffect(() => { load(); }, [load]);

  const create = async () => {
    setCreating(true);
    setError('');
    try {
      const c = await api<LibraryCharacter>('/characters', { method: 'POST', body: { data: sheetOf(blankCharacter()) } });
      await load();
      setEditing(c.id);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setCreating(false);
    }
  };

  /** Importa uma ficha baixada antes (arquivo JSON) para a biblioteca. */
  const importFile = async (file: File | undefined) => {
    if (!file) return;
    setImporting(true);
    setError('');
    try {
      let json: Partial<Character> & { map?: unknown; walls?: unknown };
      try { json = JSON.parse(await file.text()); } catch { throw new Error('Este arquivo não é uma ficha válida (JSON).'); }
      if (json.map && json.walls) throw new Error('Este arquivo é uma mesa salva, não uma ficha.');
      if (typeof json.name !== 'string' || !json.name.trim()) throw new Error('Arquivo inválido: falta o nome do personagem.');
      const sheet = { ...blankCharacter(), ...json } as Character;
      if (typeof sheet.avatar === 'string' && sheet.avatar.startsWith('data:')) sheet.avatar = await uploadDataUrl(sheet.avatar);
      await api('/characters', { method: 'POST', body: { data: sheetOf(sheet) } });
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setImporting(false);
    }
  };

  const remove = async (c: LibraryCharacter) => {
    try {
      await api(`/characters/${c.id}`, { method: 'DELETE' });
      setConfirmDelete(null);
      load();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const needle = fold(search.trim());
  const shown = (list ?? []).filter(c => !needle || fold(c.name).includes(needle));
  const originals = shown.filter(c => !c.copiedFrom);
  const copies = shown.filter(c => c.copiedFrom);
  const renderCard = (c: LibraryCharacter) => {
          const preview = { ...blankCharacter(), id: c.id, name: c.name, avatar: c.avatar, color: c.color };
          return (
            <div
              key={c.id}
              role="button"
              tabIndex={0}
              onClick={() => setEditing(c.id)}
              onKeyDown={e => { if (e.key === 'Escape') setConfirmDelete(null); else if (e.key === 'Enter' && e.target === e.currentTarget) setEditing(c.id); }}
              className="font-sans group relative text-left madeira border border-fantasy-600 rounded-sm p-4 phone:p-3 cursor-pointer outline-none flex gap-4 phone:gap-3 items-center
                shadow-[0_14px_32px_-6px_rgba(0,0,0,0.95),0_2px_6px_rgba(0,0,0,0.7)] hover:border-fantasy-accent/55 hover:shadow-[0_14px_32px_-6px_rgba(0,0,0,0.95),0_2px_6px_rgba(0,0,0,0.7),inset_0_0_0_1px_rgba(176,154,106,0.14),inset_0_0_48px_rgba(176,154,106,0.07)] focus-visible:border-fantasy-accent transition-[border-color,box-shadow] duration-200"
            >
              <div className="anel-ouro w-16 h-16 phone:w-11 phone:h-11 rounded-full p-[4px] phone:p-[3px] shrink-0">
                <Avatar character={preview} className="w-full h-full rounded-full" />
              </div>
              <div className="min-w-0 flex-1 [@media(hover:none)]:pr-7">
                <div className="text-[18px] phone:text-[15.5px] text-gray-100 truncate"><Nome texto={c.name} /></div>
                {c.copiedFrom && (
                  <div className="mt-0.5 inline-flex max-w-full items-center gap-1 rounded bg-fantasy-900 border border-fantasy-600 px-1.5 py-px text-[12.5px] phone:text-[11.5px] text-gray-400" title={`Cópia salva de "${c.copiedFrom}". Editar não muda a mesa.`}>
                    <Copy size={10} className="shrink-0" /> <span className="truncate">Cópia · de {c.copiedFrom}</span>
                  </div>
                )}
                {/* Celular: classe e o resto numa linha só, menor. */}
                <div className="mt-1.5 phone:mt-0.5 flex phone:flex-row flex-col phone:items-center phone:gap-2 text-[13.5px] phone:text-[12.5px] min-w-0">
                <div className="text-fantasy-accent truncate shrink-0 phone:max-w-[45%]">{c.classLevel || '—'}</div>
                <div className="flex items-center gap-3 phone:gap-2 text-gray-500 min-w-0">
                  {c.hpMax !== null && <span className="inline-flex items-center gap-1"><Heart size={11} /> {c.hpCurrent}/{c.hpMax}</span>}
                  <span className="truncate" title={c.tables.map(t => t.name).join(', ')}>
                    {c.tables.length === 0 ? 'Em nenhuma mesa' : c.tables.length === 1 ? `Em "${c.tables[0].name}"` : `Em ${c.tables.length} mesas`}
                  </span>
                </div>
                </div>
              </div>
              {/* Lixeira: sem mouse (celular) fica sempre à vista. Ela só abre a confirmação. */}
              <button
                type="button"
                onClick={e => { e.stopPropagation(); setConfirmDelete(c.id); }}
                className="absolute top-2 right-2 p-1.5 [@media(hover:none)]:p-2 rounded-sm text-gray-500 hover:text-fantasy-danger opacity-0 group-hover:opacity-100 focus:opacity-100 [@media(hover:none)]:opacity-100 transition-all"
                title={c.tables.length ? 'Apagar (sai também das mesas)' : 'Apagar'}
                aria-label={`Apagar ${c.name}`}
              >
                <Trash2 size={14} />
              </button>
              {/* Confirmação por cima do card inteiro: nada encosta no texto, e tocar fora dos botões cancela. */}
              {confirmDelete === c.id && (
                <div
                  className="absolute inset-0 z-10 flex items-center justify-between gap-3 px-4 phone:px-3 bg-[#0f0d0b]/95 animate-fade-in"
                  onClick={e => { e.stopPropagation(); setConfirmDelete(null); }}
                  role="alertdialog"
                  aria-label={`Apagar ${c.name}?`}
                >
                  <div className="min-w-0 text-[14px] phone:text-[13px] leading-snug">
                    <span className="block text-gray-200 truncate">Apagar {c.name}?</span>
                    <span className="block text-gray-500 text-[12.5px] phone:text-[12px] truncate">{c.tables.length ? 'Sai também das mesas. Não tem volta.' : 'Não tem volta.'}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button type="button" onClick={e => { e.stopPropagation(); setConfirmDelete(null); }} className="h-8 px-3 rounded-sm text-[13.5px] text-gray-400 hover:text-white">Cancelar</button>
                    <button type="button" autoFocus onClick={e => { e.stopPropagation(); remove(c); }} className="h-8 px-3 rounded-sm border border-[#8a3d30] text-[13.5px] text-[#d08a78] hover:bg-fantasy-danger hover:text-white transition-colors">Apagar</button>
                  </div>
                </div>
              )}
            </div>
          );
  };

  return (
    <main className="inicio-caixa py-10 phone:py-5">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-x-6 gap-y-3 mb-8 phone:mb-5">
        <div className="min-w-0">
          <h1 className="hub-titulo">Seus personagens</h1>
          <p className="hub-sub max-w-2xl">
            Cada personagem é a mesma ficha em todas as mesas onde está. Para levar um para a mesa, use "Trazer personagem" na aba Tokens.
          </p>
        </div>
        <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
          <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={e => { importFile(e.target.files?.[0]); e.target.value = ''; }} />
          <button className={`${btn.ghost} phone:!py-1.5 phone:!text-[14px]`} onClick={() => fileRef.current?.click()} disabled={importing} title="Importar uma ficha baixada antes (arquivo JSON)">
            <FileUp size={14} /> {importing ? 'Importando…' : 'Importar'}
          </button>
          <button className={`${btn.primary} phone:!py-1.5 phone:!text-[14px]`} onClick={create} disabled={creating}>
            <Plus size={14} /> {creating ? 'Criando…' : 'Novo'}
          </button>
        </div>
      </div>
      <ErrorText>{error}</ErrorText>

      {list && list.length > 0 && (
        <div className="relative max-w-sm mb-6 phone:mb-4">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 pointer-events-none" />
          <input
            className={`${input} pl-9 pr-8`}
            placeholder="Buscar pelo nome do personagem"
            value={search}
            onChange={e => setSearch(e.target.value)}
            aria-label="Buscar personagens"
          />
          {search && (
            <button className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-500 hover:text-white" onClick={() => setSearch('')} aria-label="Limpar busca">
              <X size={14} />
            </button>
          )}
        </div>
      )}

      {list && list.length > 0 && shown.length === 0 && (
        <div className="border border-dashed border-fantasy-700 rounded-sm py-16 text-center">
          <p className="text-gray-400">Nenhum personagem com “{search.trim()}”.</p>
        </div>
      )}

      {!list && !error && <FantasmasDePersonagem />}

      {list && list.length === 0 && (
        <div className="border border-dashed border-fantasy-700 rounded-sm p-10 text-center text-sm text-gray-500">
          Você ainda não tem personagens. Crie o primeiro e leve para qualquer mesa.
        </div>
      )}

      {originals.length > 0 && <div className="grid grid-cols-1 gap-5 phone:gap-2.5 sm:grid-cols-2 lg:grid-cols-3">{originals.map(renderCard)}</div>}

      {copies.length > 0 && (
        <section className="mt-12 phone:mt-7">
          <h2 className="text-[23px] phone:text-[21px] text-[#efe5d0] flex items-center gap-2"><Copy size={16} className="text-fantasy-accent" /> Cópias salvas de mesas</h2>
          <p className="text-xs phone:text-[12.5px] text-gray-500 mt-1 mb-5 phone:mb-3">Editar uma cópia não muda a ficha nem o token da mesa de onde ela veio.</p>
          <div className="grid grid-cols-1 gap-5 phone:gap-2.5 sm:grid-cols-2 lg:grid-cols-3">{copies.map(renderCard)}</div>
        </section>
      )}

      {editing && <LibrarySheet id={editing} copiedFrom={list?.find(c => c.id === editing)?.copiedFrom ?? null} onClose={() => { setEditing(null); load(); }} />}
    </main>
  );
}
