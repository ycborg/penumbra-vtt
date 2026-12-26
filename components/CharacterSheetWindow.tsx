import { NumberField } from './NumberField';
import React, { useRef, useState, useEffect } from 'react';
import { X, Camera, LogOut, MapPin, ExternalLink, Plus, Minus } from 'lucide-react';
import { Character, AttrKey, InventoryItem } from '../types';
import { Nome } from './Nome';
import { Avatar } from './Avatar';
import { memberName, type TableMember } from '../lib/api';
import { shrinkImage, uploadImage } from '../lib/images';
import { ATTR_NAMES, modOf, type SheetRoll } from '../lib/rolls';
import { ConditionsField, type ConditionTools } from './Conditions';
import { clampSheet, MAX_NAME, METERS_PER_CELL } from '../lib/limits';
import { canCrop, ImageCropper } from './ImageCropper';
import { useFloatingLayer } from './useFloatingDrag';

interface CharacterSheetWindowProps {
  /**
   * Celular: janela no centro, com o fundo escurecido e embaçado (tocar fora fecha),
   * como a ficha aberta pela página de personagens. Sem arrastar nem redimensionar.
   */
  modal?: boolean;
  character: Character;
  onClose: () => void;
  onUpdateCharacter: (id: string, updates: Partial<Character>) => void;
  isGM: boolean;
  members: TableMember[];
  /** Aberta fora da mesa (biblioteca): sem botões que só fazem sentido no mapa. */
  libraryMode?: boolean;
  /** Na mesa: clicar na sigla do atributo ou em Iniciativa rola 1d20 (sem isso, os rótulos são só texto). */
  onRoll?: (kind: SheetRoll) => void;
  /** Na mesa: marcadores da mesa e criar/apagar (sem isso, a seção de condições não aparece). */
  conditionTools?: ConditionTools;
}

/** Só links http(s) viram botão (nada de javascript: e afins). */
const safeUrl = (url: string | undefined) => (url && /^https?:\/\/\S+$/i.test(url.trim()) ? url.trim() : null);

// Identidade Penumbra: ébano leve, cantoneiras, títulos em IM Fell, números em Alegreya.
const fieldLabel = 'text-[15px] phone:text-[13.5px] leading-tight text-[#b09a6a] block mb-0.5';
const box = 'border border-[#332c24] rounded-sm';
const field = 'bg-black/25 border border-[#4d4337] rounded-sm text-[#ddd4c4] placeholder-[#6f6556] outline-none focus:border-[#b09a6a] transition-colors';
const smallLabel = 'text-[13px] phone:text-[12px] text-[#968a78] block';
const lineInput = 'num border-b border-[#4d4337] focus:border-[#b09a6a] bg-transparent w-full text-[16px] phone:text-[14.5px] text-[#ddd4c4] outline-none py-0.5';
/** Campo que parece texto (o número da ficha), com um traço só ao focar. */
const stepBtn = 'w-5 h-5 flex items-center justify-center rounded-sm border border-[#4d4337] text-[#968a78] hover:border-[#b09a6a] hover:text-[#c6b07e]';
/** Rótulo que rola o dado: some o cursor de texto e acende em dourado. */
const rollLabel = 'cursor-pointer rounded-sm px-1 -mx-1 hover:text-[#e2cc94] hover:bg-[#b09a6a]/10 focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#b09a6a] transition-colors';
const bare = 'bg-transparent outline-none border-b border-transparent focus:border-[#b09a6a] leading-tight p-0';

const TABS = [['ficha', 'Ficha'], ['inventario', 'Inventário'], ['ajustes', 'Ajustes']] as const;
type Tab = typeof TABS[number][0];
const ATTRS: [AttrKey, string][] = [['for', 'for'], ['des', 'des'], ['con', 'con'], ['int', 'int'], ['sab', 'sab'], ['car', 'car']];
/** +3, +0, −1 (com o sinal de menos de verdade). */
const signed = (n: number) => (n < 0 ? `−${-n}` : `+${n}`);
const DEFAULT_W = 440;
const DEFAULT_H = 400;
const MIN_W = 360;
const MIN_H = 320;
/** Folga mínima entre a ficha e a borda da tela. */
const EDGE = 12;

/** Tamanho que cabe na tela (nunca maior que ela, menos a folga). */
const fitSize = (w: number, h: number) => ({
  w: Math.max(Math.min(MIN_W, window.innerWidth - 2 * EDGE), Math.min(w, window.innerWidth - 2 * EDGE)),
  h: Math.max(Math.min(MIN_H, window.innerHeight - 2 * EDGE), Math.min(h, window.innerHeight - 2 * EDGE)),
});
/** Posição que deixa a ficha inteira dentro da tela. */
const clampPos = (x: number, y: number, w: number, h: number) => ({
  x: Math.max(EDGE, Math.min(x, window.innerWidth - w - EDGE)),
  y: Math.max(EDGE, Math.min(y, window.innerHeight - h - EDGE)),
});
const centered = (w: number, h: number) => clampPos((window.innerWidth - w) / 2, (window.innerHeight - h) / 2, w, h);

/**
 * Ficha simples, que serve para qualquer sistema: foto, nome, uma linha livre (classe, profissão…),
 * PV, anotações e um link para a ficha completa (Notion, Docs etc.), mais as opções do token.
 */
export const CharacterSheetWindow: React.FC<CharacterSheetWindowProps> = ({
  character,
  onClose,
  onUpdateCharacter,
  isGM,
  members,
  libraryMode = false,
  onRoll,
  conditionTools,
  modal,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<Tab>('ficha');
  const isOnBoard = character.isOnBoard !== false;
  const update = (u: Partial<Character>) => onUpdateCharacter(character.id, clampSheet(u));

  // Coordenadas da tela inteira (position: fixed): abre centralizada e sempre inteira à vista.
  // No celular a janela nasce mais alta (até 85% da tela): é o único jeito de ler a ficha lá.
  const startH = () => (modal ? Math.max(DEFAULT_H, Math.min(620, Math.round(window.innerHeight * 0.85))) : DEFAULT_H);
  const [size, setSize] = useState(() => fitSize(DEFAULT_W, startH()));
  // PC: a ficha entra na fila de camadas da bandeja de dados e da iniciativa (a última tocada fica por cima).
  const layer = useFloatingLayer('ficha', !modal);
  useEffect(() => { layer.front(); }, [character.id]); // abrir outra ficha também a traz para cima
  const [position, setPosition] = useState(() => { const f = fitSize(DEFAULT_W, startH()); return centered(f.w, f.h); });

  const isDragging = useRef(false);
  const dragOffset = useRef({ x: 0, y: 0 });
  const resizeDir = useRef<string | null>(null);
  const resizeStart = useRef({ x: 0, y: 0, w: 0, h: 0, px: 0, py: 0 });

  const centerWindow = () => {
    setPosition(centered(size.w, size.h));
  };

  const lastId = useRef(character.id);
  useEffect(() => {
    if (lastId.current !== character.id) {
      centerWindow();
      lastId.current = character.id;
    }
  }, [character.id]);

  // Se a janela do navegador encolher, a ficha volta para dentro da tela sozinha.
  useEffect(() => {
    const fit = () => {
      setSize(s => {
        const f = fitSize(s.w, s.h);
        setPosition(p => clampPos(p.x, p.y, f.w, f.h));
        return f;
      });
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (isDragging.current) {
        setPosition(clampPos(e.clientX - dragOffset.current.x, e.clientY - dragOffset.current.y, size.w, size.h));
        return;
      }

      if (resizeDir.current) {
        const dx = e.clientX - resizeStart.current.x;
        const dy = e.clientY - resizeStart.current.y;
        const start = resizeStart.current;

        let newW = start.w;
        let newH = start.h;
        let newX = start.px;
        let newY = start.py;

        if (resizeDir.current.includes('e')) {
          const maxW = window.innerWidth - EDGE - start.px;
          newW = Math.max(Math.min(MIN_W, maxW), Math.min(maxW, start.w + dx));
        } else if (resizeDir.current.includes('w')) {
          const maxW = start.px + start.w - EDGE;
          newW = Math.max(Math.min(MIN_W, maxW), Math.min(maxW, start.w - dx));
          newX = start.px + (start.w - newW);
        }

        if (resizeDir.current.includes('s')) {
          const maxH = window.innerHeight - EDGE - start.py;
          newH = Math.max(Math.min(MIN_H, maxH), Math.min(maxH, start.h + dy));
        } else if (resizeDir.current.includes('n')) {
          const maxH = start.py + start.h - EDGE;
          newH = Math.max(Math.min(MIN_H, maxH), Math.min(maxH, start.h - dy));
          newY = start.py + (start.h - newH);
        }

        setSize({ w: newW, h: newH });
        setPosition({ x: newX, y: newY });
      }
    };

    const handleMouseUp = () => {
      isDragging.current = false;
      resizeDir.current = null;
      document.body.style.cursor = 'default';
      document.body.style.userSelect = 'auto';
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [size.w, size.h]);

  const handleStartDrag = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('button, input, textarea, .click-area')) return;
    isDragging.current = true;
    dragOffset.current = { x: e.clientX - position.x, y: e.clientY - position.y };
    document.body.style.userSelect = 'none';
  };

  const handleStartResize = (e: React.MouseEvent, direction: string) => {
    e.stopPropagation();
    e.preventDefault();
    resizeDir.current = direction;
    resizeStart.current = {
      x: e.clientX,
      y: e.clientY,
      w: size.w,
      h: size.h,
      px: position.x,
      py: position.y
    };
    document.body.style.userSelect = 'none';
    const cursorMap: Record<string, string> = {
      n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize',
      ne: 'nesw-resize', sw: 'nesw-resize', nw: 'nwse-resize', se: 'nwse-resize'
    };
    document.body.style.cursor = cursorMap[direction];
  };


  const sendAvatar = (blob: Blob) =>
    uploadImage(blob)
      .then(url => onUpdateCharacter(character.id, { avatar: url }))
      .catch(err => alert(err instanceof Error ? err.message : 'Falha ao enviar a foto.'));

  // Foto escolhida: primeiro o recorte (quadrado, com a guia redonda do token); GIF vai direto.
  const [cropFile, setCropFile] = useState<File | null>(null);
  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (canCrop(file)) setCropFile(file);
    else shrinkImage(file, 256).then(sendAvatar).catch(err => alert(err instanceof Error ? err.message : 'Falha ao enviar a foto.'));
  };

  const hpCurrent = character.hpCurrent ?? 0;
  const hpMax = character.hpMax ?? 0;
  const hpTemp = Math.max(0, character.hpTemp || 0);
  const hpPct = hpMax > 0 ? Math.max(0, Math.min(100, (hpCurrent / hpMax) * 100)) : 0;
  const link = safeUrl(character.sheetUrl);
  const attrs = character.attrs ?? {};
  const attrVal = (k: AttrKey) => attrs[k] ?? 10;
  const initiative = character.initiative ?? modOf(attrVal('des'));
  const inventory = character.inventory ?? [];
  const setItem = (id: string, u: Partial<InventoryItem>) => update({ inventory: inventory.map(i => (i.id === id ? { ...i, ...u } : i)) });

  return (
    <>
    {modal && <div className="fixed inset-0 z-[79] bg-black/60 backdrop-blur-[2px] animate-fade-quick" onClick={onClose} aria-hidden />}
    <div
      className={`fixed animate-fade-in pointer-events-auto shadow-[0_18px_50px_rgba(0,0,0,0.75)] flex flex-col rounded-sm ${modal ? 'z-[80]' : ''}`}
      style={{ left: position.x, top: position.y, width: size.w, height: size.h, ...(modal ? {} : { zIndex: layer.z ?? 60 }) }}
      onPointerDownCapture={modal ? undefined : layer.front}
    >
      {!modal && <>
      <div onMouseDown={(e) => handleStartResize(e, 'n')} className="absolute -top-1 left-2 right-2 h-3 cursor-ns-resize z-50" />
      <div onMouseDown={(e) => handleStartResize(e, 's')} className="absolute -bottom-1 left-2 right-2 h-3 cursor-ns-resize z-50" />
      <div onMouseDown={(e) => handleStartResize(e, 'w')} className="absolute top-2 bottom-2 -left-1 w-3 cursor-ew-resize z-50" />
      <div onMouseDown={(e) => handleStartResize(e, 'e')} className="absolute top-2 bottom-2 -right-1 w-3 cursor-ew-resize z-50" />
      <div onMouseDown={(e) => handleStartResize(e, 'nw')} className="absolute -top-2 -left-2 w-5 h-5 cursor-nwse-resize z-50" />
      <div onMouseDown={(e) => handleStartResize(e, 'ne')} className="absolute -top-2 -right-2 w-5 h-5 cursor-nesw-resize z-50" />
      <div onMouseDown={(e) => handleStartResize(e, 'sw')} className="absolute -bottom-2 -left-2 w-5 h-5 cursor-nesw-resize z-50" />
      <div onMouseDown={(e) => handleStartResize(e, 'se')} className="absolute -bottom-2 -right-2 w-5 h-5 cursor-nwse-resize z-50" />
      </>}

      <div className="w-full h-full madeira cantos text-[#ddd4c4] rounded-sm border border-[#4d4337] flex flex-col relative overflow-hidden">
        {/* Cabeça: foto, nome e linha livre, como no exemplo da identidade */}
        <div onMouseDown={modal ? undefined : handleStartDrag} className={`relative flex items-center gap-3.5 px-[22px] pt-5 pb-3 select-none shrink-0 ${modal ? '' : 'cursor-move'}`}>
          <div
            className="anel-ouro relative w-[52px] h-[52px] rounded-full p-[3px] group cursor-pointer click-area shrink-0"
            onClick={(e) => { e.stopPropagation(); fileInputRef.current?.click(); }}
            title="Clique para trocar a foto"
          >
            <div className="relative w-full h-full rounded-full overflow-hidden bg-[#2a241d]">
              <Avatar character={character} className="w-full h-full" />
              <div className="absolute inset-0 bg-black/55 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"><Camera className="text-[#c6b07e]" size={16} /></div>
            </div>
            <input type="file" accept="image/*" ref={fileInputRef} className="hidden" onChange={handleAvatarUpload} />
            {cropFile && (
              <ImageCropper
                file={cropFile}
                options={{ aspect: 1, width: 256, round: true, title: 'Ajustar foto do personagem' }}
                onCancel={() => setCropFile(null)}
                onDone={blob => { setCropFile(null); sendAvatar(blob); }}
              />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="text-[25px] leading-tight text-[#ddd4c4] truncate"><Nome texto={character.name || 'Sem nome'} /></h2>
            <span className="text-[16px] phone:text-[14.5px] italic text-[#968a78] truncate block">{character.classLevel || 'Sem classe'}</span>
          </div>
          <div className="flex items-center gap-1 shrink-0 self-start">
            {!libraryMode && <button
              onClick={() => update({ isOnBoard: !isOnBoard })}
              className="p-1.5 rounded-sm text-[#968a78] hover:text-[#c6b07e] hover:bg-black/30 transition-colors"
              title={isOnBoard ? 'Recolher (tirar do mapa)' : 'Colocar no mapa'}
              aria-label={isOnBoard ? 'Recolher' : 'Colocar no mapa'}
            >
              {isOnBoard ? <LogOut size={16} /> : <MapPin size={16} />}
            </button>}
            <button onClick={onClose} className="p-1.5 rounded-sm text-[#968a78] hover:text-[#ddd4c4] hover:bg-black/30 transition-colors" aria-label="Fechar">
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Abas */}
        <div role="tablist" className="flex gap-0.5 mx-[22px] border-b border-[#4d4337] shrink-0">
          {TABS.map(([id, label]) => (
            <button
              key={id}
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`px-2.5 pt-1 pb-1.5 -mb-px text-[15px] phone:text-[13.5px] border-b-2 transition-colors ${tab === id ? 'border-[#b09a6a] text-[#ddd4c4]' : 'border-transparent text-[#968a78] hover:text-[#c9bfae]'}`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative flex-1 min-h-0 overflow-auto mt-2 mb-4 px-[22px] pt-3 pb-4 [scrollbar-color:#4d4337_transparent] [scrollbar-gutter:stable] [mask-image:linear-gradient(to_bottom,transparent,#000_14px,#000_calc(100%-18px),transparent)]">
          {tab === 'ficha' && (
            <div className="space-y-3.5">
              {/* Tela estreita (celular em pé): vida numa linha inteira, Armadura e Iniciativa embaixo. */}
              <div className="grid grid-cols-[1.4fr_1fr_1fr] max-[480px]:grid-cols-2 gap-2">
                <div className={`${box} px-2.5 py-2 text-center max-[480px]:col-span-2`}>
                  <span className={fieldLabel}>Pontos de vida</span>
                  <div className="flex items-baseline justify-center gap-1.5 num">
                    {/* Como no Roll20: "-7" tira 7 de vida, "+5" cura 5 (ao apertar Enter ou sair do campo). */}
                    <NumberField aria-label="PV atuais" title="Escreva -7 para tirar 7 ou +5 para curar 5" relative min={0} max={hpMax > 0 ? hpMax : 9999} value={hpCurrent} onCommit={(n) => update({ hpCurrent: n })} autoWidth className={`${bare} text-center text-[26px] phone:text-[22px] text-[#ddd4c4]`} />
                    <span className="text-[16px] phone:text-[14.5px] text-[#968a78]">/</span>
                    <NumberField aria-label="PV máximos" min={0} max={9999} value={hpMax} onCommit={(n) => update(n > 0 && hpCurrent > n ? { hpMax: n, hpCurrent: n } : { hpMax: n })} autoWidth className={`${bare} text-center text-[16px] phone:text-[14.5px] text-[#968a78]`} />
                  </div>
                  {/* Barra temporária: sempre inteira; só some quando chega a 0. */}
                  {hpTemp > 0 && <div className="mt-1 h-1 bg-[#4a6470]" title={`${hpTemp} PV temporários`} />}
                  <div className="mt-1 h-1 bg-[#332c24]">
                    <div className={`h-full transition-all ${hpPct > 50 ? 'bg-[#7d8a4e]' : hpPct > 25 ? 'bg-[#a8893a]' : 'bg-[#a5483a]'}`} style={{ width: `${hpPct}%` }} />
                  </div>
                  <div className="mt-1.5 flex items-center gap-1.5">
                    <span className="text-[13px] phone:text-[12px] text-[#968a78] mr-auto text-left">Temporários</span>
                    <button type="button" onClick={() => update({ hpTemp: Math.max(0, hpTemp - 1) })} className={stepBtn} aria-label="−1 PV temporário"><Minus size={11} /></button>
                    {/* Igual à vida: digita o valor, ou "-7" / "+8" (não fica abaixo de 0). */}
                    <NumberField aria-label="PV temporários" title="Escreva o valor, ou -7 para tirar 7 / +8 para somar 8" relative min={0} max={9999} value={hpTemp} onCommit={(n) => update({ hpTemp: n })} className={`${bare} num w-[3.4ch] text-center text-[15px] phone:text-[13.5px] ${hpTemp > 0 ? 'text-[#7f9aa6]' : 'text-[#6f6556]'}`} />
                    <button type="button" onClick={() => update({ hpTemp: hpTemp + 1 })} className={stepBtn} aria-label="+1 PV temporário"><Plus size={11} /></button>
                  </div>
                </div>
                {/* Título no topo e centralizado (na linha do "Pontos de vida"); o número no meio do quadrado. */}
                <label className={`${box} px-2.5 py-2 flex flex-col items-center text-center`}>
                  <span className={fieldLabel}>Armadura</span>
                  <div className="flex-1 w-full flex items-center justify-center">
                    <NumberField aria-label="Armadura" min={0} max={50} value={character.armor ?? 10} onCommit={(n) => update({ armor: n })} className={`${bare} num w-full text-center text-[26px] phone:text-[22px] text-[#ddd4c4]`} />
                  </div>
                </label>
                <div className={`${box} px-2.5 py-2 flex flex-col items-center text-center`} title="Vazio = modificador de Destreza">
                  {onRoll ? (
                    <button type="button" onClick={() => onRoll('init')} className={`${fieldLabel} ${rollLabel}`} title={`Rolar iniciativa (1d20${signed(initiative)})`}>Iniciativa</button>
                  ) : (
                    <span className={fieldLabel}>Iniciativa</span>
                  )}
                  <div className="flex-1 w-full flex items-center justify-center">
                    <SignedInput label="Iniciativa" value={initiative} onChange={(n) => update({ initiative: n })} className={`${bare} num w-full text-center text-[26px] phone:text-[22px] text-[#ddd4c4]`} />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-6 gap-1.5">
                {ATTRS.map(([k, label]) => (
                  <div key={k} className={`${box} flex flex-col items-center py-1.5`}>
                    {onRoll ? (
                      <button type="button" onClick={() => onRoll(k)} className={`font-ui text-[12px] phone:text-[11.5px] text-[#968a78] ${rollLabel}`} title={`Rolar ${ATTR_NAMES[k]} (1d20${signed(modOf(attrVal(k)))})`}>{label}</button>
                    ) : (
                      <span className="font-ui text-[12px] phone:text-[11.5px] text-[#968a78]">{label}</span>
                    )}
                    <NumberField aria-label={ATTR_NAMES[k]} min={1} max={30} value={attrVal(k)} onCommit={(n) => update({ attrs: { ...attrs, [k]: n } })} className={`${bare} num w-full text-center text-[20px] phone:text-[17.5px] text-[#ddd4c4]`} />
                    <span className="num text-[12px] phone:text-[11.5px] text-[#b09a6a]">{signed(modOf(attrVal(k)))}</span>
                  </div>
                ))}
              </div>

              {/* Condições são do token nesta mesa: fora da mesa (biblioteca) não aparecem. */}
              {!libraryMode && conditionTools && (
                <ConditionsField
                  value={character.conditions ?? []}
                  onChange={(conditions) => update({ conditions })}
                  labelClass={fieldLabel}
                  tools={conditionTools}
                  dead={!!character.dead}
                  onToggleDead={() => update({ dead: !character.dead })}
                />
              )}

            </div>
          )}

          {tab === 'inventario' && (
            <div className="space-y-2">
              {inventory.length === 0 && <p className="text-[15px] phone:text-[13.5px] italic text-[#968a78]">A mochila está vazia.</p>}
              {inventory.map(item => (
                <div key={item.id} className={`${box} flex items-center gap-2 px-2.5 py-1.5`}>
                  <NumberField aria-label="Quantidade" min={0} max={9999} value={item.qty} onCommit={(n) => setItem(item.id, { qty: n })} className={`${bare} num w-[3ch] text-[17px] phone:text-[15px] text-[#b09a6a] text-right`} />
                  <span className="text-[#6f6556]">×</span>
                  <input autoFocus={!item.name} value={item.name} onChange={(e) => setItem(item.id, { name: e.target.value })} placeholder="Item" className={`${bare} flex-1 min-w-0 font-sans text-[16px] phone:text-[14.5px] text-[#ddd4c4] placeholder-[#6f6556]`} />
                  <button type="button" onClick={() => update({ inventory: inventory.filter(i => i.id !== item.id) })} className="p-1 text-[#6f6556] hover:text-[#c0705e]" aria-label={`Tirar ${item.name || 'item'}`}><X size={14} /></button>
                </div>
              ))}
              <button
                type="button"
                onClick={() => update({ inventory: [...inventory, { id: `i${Date.now()}`, name: '', qty: 1 }] })}
                className="mt-1 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm border border-[#8c7a52] text-[15px] phone:text-[13.5px] text-[#b09a6a] hover:bg-[#b09a6a]/10"
              >
                <Plus size={14} /> Adicionar item
              </button>
            </div>
          )}

          {tab === 'ajustes' && (
            <div className="space-y-4">
              <div>
                <span className={fieldLabel}>Nome</span>
                <input value={character.name || ''} maxLength={MAX_NAME} title={`Até ${MAX_NAME} letras`} onChange={(e) => update({ name: e.target.value })} className={`w-full px-2 py-1.5 font-nome text-[18px] phone:text-[16px] ${field}`} placeholder="Nome do personagem" />
              </div>
              <div>
                <span className={fieldLabel}>Classe, nível, conceito</span>
                <input value={character.classLevel || ''} onChange={(e) => update({ classLevel: e.target.value })} className={`w-full px-2 py-1.5 font-sans italic text-[16px] phone:text-[14.5px] ${field}`} placeholder="Ranger, nível 3 · meio-elfa" />
              </div>
              <div>
                <span className={fieldLabel}>Link da ficha completa</span>
                <div className="flex gap-2">
                  <input type="url" value={character.sheetUrl || ''} onChange={(e) => update({ sheetUrl: e.target.value })} className={`flex-1 min-w-0 text-[15px] phone:text-[13.5px] px-2 py-1.5 ${field}`} placeholder="https://… (Notion, Google Docs, D&D Beyond…)" />
                  {link && (
                    <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 px-3 rounded-sm border border-[#b09a6a] font-ui text-[14px] phone:text-[13px] text-[#c6b07e] hover:bg-black/30">
                      <ExternalLink size={13} /> Abrir
                    </a>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {/* Visão é do token na mesa e só o mestre muda (o servidor também barra o jogador). */}
                {isGM
                  ? <div><label className={smallLabel}>Visão (m)</label><NumberField decimals min={0} max={100} title="De 0 a 100 m" value={character.visionRange ?? 9} onCommit={(n) => update({ visionRange: n })} className={lineInput} /></div>
                  : <div title="Só o mestre muda o alcance da visão."><label className={smallLabel}>Visão (m)</label><div className={`${lineInput} opacity-70 cursor-not-allowed`}>{character.visionRange ?? 9}</div></div>}
                <div title="Altura do personagem, de 1 a 15 m."><label className={smallLabel}>Tamanho (m)</label><NumberField decimals min={1} max={15} value={Math.round((character.size || 1) * METERS_PER_CELL * 10) / 10} onCommit={(n) => update({ size: n / METERS_PER_CELL })} className={lineInput} /></div>
              </div>

              {isGM && character.libraryId && (
                <div>
                  <label className={smallLabel}>Dono da ficha</label>
                  <div className="text-[#ddd4c4] py-0.5">{character.ownerId ? ((() => { const o = members.find(m => m.id === character.ownerId); return o ? memberName(o) : 'Jogador'; })()) : 'Você (mestre)'}</div>
                  <p className="text-[13px] phone:text-[12px] text-[#968a78] italic mt-1">{character.ownerId ? 'Ficha dos Personagens do jogador: é a mesma dentro e fora da mesa.' : 'Ficha dos seus Personagens: é a mesma dentro e fora da mesa.'} O que mudar aqui muda lá.</p>
                </div>
              )}
              {isGM && !character.libraryId && (
                <div>
                  <label className={smallLabel}>Dono da ficha</label>
                  <select value={character.ownerId ?? ''} onChange={(e) => update({ ownerId: e.target.value || undefined })} className={`${lineInput} [&>option]:bg-[#1a1714]`}>
                    <option value="">Mestre (token do mestre)</option>
                    {members.filter(m => m.role === 'PLAYER' || m.id === character.ownerId).map(m => <option key={m.id} value={m.id}>{memberName(m)}</option>)}
                  </select>
                  <p className="text-[13px] phone:text-[12px] text-[#968a78] italic mt-1">O jogador dono abre a ficha e controla o token. Ela só vai para os Personagens dele se ele mesmo salvar.</p>
                </div>
              )}

              <div>
                <p className="text-[13px] phone:text-[12px] text-[#968a78] italic mb-1.5">Some do token para todo mundo, você e o mestre também. A ficha continua mostrando.</p>
                <div className="flex gap-4 flex-wrap accent-[#b09a6a]">
                  <label className="flex items-center gap-1.5 text-[15px] phone:text-[13.5px] text-[#ddd4c4]" title="Ninguém vê o nome embaixo do token, nem o mestre."><input type="checkbox" checked={!!character.hideNameOnToken} onChange={(e) => update({ hideNameOnToken: e.target.checked })} /> Ocultar nome</label>
                  <label className="flex items-center gap-1.5 text-[15px] phone:text-[13.5px] text-[#ddd4c4]" title="Ninguém vê a barra de PV em cima do token, nem o mestre. A vida continua na ficha."><input type="checkbox" checked={!!character.hideHPOnToken} onChange={(e) => update({ hideHPOnToken: e.target.checked })} /> Ocultar PV</label>
                  {isGM && !character.ownerId && <label className="flex items-center gap-1.5 text-[15px] phone:text-[13.5px] text-[#c0705e]" title="Oculto (inimigo): some da lista de tokens dos jogadores e, no mapa, só aparece quando o grupo enxerga o token. Os jogadores nunca veem o nome nem o PV dele. Desmarque para um NPC amigável, que aparece sempre."><input type="checkbox" checked={!!character.hidden} onChange={(e) => update({ hidden: e.target.checked })} /> Oculto (inimigo)</label>}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
    </>
  );
};

/** Campo de número com sinal (+3, −1), para iniciativa. Só grava se o número mudar. */
function SignedInput({ label, value, onChange, className }: { label: string; value: number; onChange: (n: number | undefined) => void; className: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const raw = draft.replace('−', '-').replace(/\s/g, '');
    setDraft(null);
    if (raw === '') return onChange(undefined); // vazio: volta a seguir a Destreza
    const n = parseInt(raw, 10);
    if (!isNaN(n) && n !== value) onChange(n);
  };
  return (
    <input
      inputMode="numeric"
      aria-label={label}
      value={draft ?? signed(value)}
      onFocus={(e) => { setDraft(signed(value)); e.target.select(); }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
      className={className}
    />
  );
}
