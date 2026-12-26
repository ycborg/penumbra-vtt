
import React, { useState, useRef, useEffect } from 'react';
import {
  MousePointer2, Ruler, BrickWall,
  Eraser, Shapes, Circle, Square, CloudFog,
  Dices, Map as MapIcon, Swords, EyeOff, Hammer
} from 'lucide-react';
import { ToolMode } from '../types';
import { useFloatingDrag } from './useFloatingDrag';
import { MAX_DICE } from '../lib/api';
import { SHAPE_COLORS } from '../lib/shapeColors';

interface DicePool {
  d4: number;
  d6: number;
  d8: number;
  d10: number;
  d12: number;
  d20: number;
  d100: number;
}

type RollMode = 'normal' | 'advantage' | 'disadvantage';

interface ToolbarProps {
  /** Jogadores não veem ferramentas de mestre (áreas, paredes, borracha, arquivo, névoa). */
  isGM: boolean;
  currentMode: ToolMode;
  setMode: (mode: ToolMode) => void;
  shapeType: 'circle' | 'rectangle';
  setShapeType: (type: 'circle' | 'rectangle') => void;
  /** Cor das áreas novas. */
  shapeColor: string;
  setShapeColor: (hex: string) => void;
  onRoll: (details: {
    pool: DicePool;
    modifier: number;
    mode: RollMode;
    results: any[];
    total: number;
    description: string;
  }) => void;
  /** Painel de iniciativa aberto (o botão fica aceso). */
  initiativeOpen: boolean;
  onToggleInitiative: () => void;
  /** Mestre: rolagem oculta ligada (só ele vê o resultado). */
  secretRolls: boolean;
  onToggleSecret: () => void;
  /** Sorteio no servidor: valores por grupo, ou null se falhou (o App já avisou no chat). */
  /** Sorteio no servidor. `count` é o que está na bandeja: com vantagem/desvantagem o servidor rola cada d20 duas vezes. */
  drawDice: (dice: { sides: number; count: number }[], opts: { mode: 'normal' | 'advantage' | 'disadvantage'; bonus: number }) => Promise<number[][] | null>;
  /** Celular: uma fileira no topo com o essencial e "mais" para o resto. */
  compact?: boolean;
}

export const Toolbar: React.FC<ToolbarProps> = ({
  isGM, currentMode, setMode,
  shapeType, setShapeType, shapeColor, setShapeColor,
  onRoll, initiativeOpen, onToggleInitiative, secretRolls, onToggleSecret, drawDice, compact,
}) => {
  /** Celular: a coluna rola, então os menus de áreas e névoa abrem fixos ao lado do botão. */
  const [subPos, setSubPos] = useState<{ x: number; y: number } | null>(null);
  const placeSub = (e: React.MouseEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    setSubPos({ x: r.right + 10, y: Math.min(r.top, window.innerHeight - 220) });
  };
  /** Tamanho dos ícones: menores no celular. */
  const ic = compact ? 18 : 20;
  /** Esperando o servidor sortear (evita rolar duas vezes com clique duplo). */
  const [drawing, setDrawing] = useState(false);
  const [isShapeMenuOpen, setShapeMenuOpen] = useState(false);
  /** Menu "Construir" (mestre): névoa, mapas e paredes num botão só. */
  const [isBuildMenuOpen, setBuildMenuOpen] = useState(false);
  const [isDiceMenuOpen, setDiceMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  /** Bandeja arrastada pela tela (pos null = presa ao lado do botão). Guarda o lugar entre aberturas. */
  const { ref: trayRef, pos: trayPos, startDrag: startTrayDrag, z: trayZ, front: trayFront } = useFloatingDrag('dados');
  // Bandeja aberta agora: fica por cima da iniciativa (e vice-versa, quem mexeu por último ganha).
  useEffect(() => { if (isDiceMenuOpen) trayFront(); }, [isDiceMenuOpen]);

  // Dice Tray State within Toolbar
  const [pool, setPool] = useState<DicePool>({
    d4: 0, d6: 0, d8: 0, d10: 0, d12: 0, d20: 0, d100: 0
  });
  // O texto do campo fica separado do número: assim dá para digitar "-" antes do valor (ex.: -2).
  const [modText, setModText] = useState('0');
  const parsedMod = parseInt(modText, 10);
  const modifier = Number.isFinite(parsedMod) ? Math.max(-99, Math.min(99, parsedMod)) : 0;
  const setModifier = (n: number) => setModText(String(Math.max(-99, Math.min(99, n))));
  const [rollMode, setRollMode] = useState<RollMode>('normal');

  const diceTypes: (keyof DicePool)[] = ['d4', 'd6', 'd8', 'd10', 'd12', 'd20', 'd100'];

  const btnClass = (active: boolean) =>
    `${compact ? 'p-2 mb-1' : 'p-2.5 mb-1.5'} rounded-sm border transition-colors duration-200 flex items-center justify-center ${
      active
        ? 'bg-fantasy-accent/10 border-fantasy-accent/60 text-fantasy-accent'
        : 'border-transparent text-gray-500 hover:bg-black/20 hover:text-gray-200'
    }`;

  // Clicar fora fecha o menu de áreas. A bandeja de dados não: ela fica aberta (e móvel) até clicar no botão de novo.
  useEffect(() => {
    const handleClickOutside = (event: Event) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) { setShapeMenuOpen(false); setBuildMenuOpen(false); }
    };
    // pointerdown: vale para o mouse e para o dedo.
    if (isShapeMenuOpen || isBuildMenuOpen) document.addEventListener('pointerdown', handleClickOutside);
    return () => document.removeEventListener('pointerdown', handleClickOutside);
  }, [isShapeMenuOpen, isBuildMenuOpen]);

  // Close popups when current tool changes to a different one
  useEffect(() => {
    if (currentMode !== ToolMode.SHAPE) setShapeMenuOpen(false);
    if (currentMode !== ToolMode.FOG) setBuildMenuOpen(false);
  }, [currentMode]);

  /** Quantos dados vão de fato rolar (com vantagem/desvantagem, cada d20 conta dois). */
  const diceCount = (p: DicePool, mode: RollMode) =>
    (Object.keys(p) as (keyof DicePool)[]).reduce((t, k) => t + p[k] * (k === 'd20' && mode !== 'normal' ? 2 : 1), 0);

  const updatePool = (type: keyof DicePool, delta: number) => {
    setPool(prev => {
      const next = { ...prev, [type]: Math.max(0, prev[type] + delta) };
      return delta > 0 && diceCount(next, rollMode) > MAX_DICE ? prev : next;
    });
  };

  const handleClearPool = () => {
    setPool({ d4: 0, d6: 0, d8: 0, d10: 0, d12: 0, d20: 0, d100: 0 });
    setModifier(0);
    setRollMode('normal');
  };

  const handleToolSelection = (mode: ToolMode) => {
    setMode(mode);
    // setShapeMenuOpen is handled by the useEffect or manually below for the SHAPE tool
  };

  const handleRollClick = async () => {
    if (drawing) return;
    const used = diceTypes.filter(type => pool[type] > 0);
    if (!used.length) return;
    // O servidor sorteia (com vantagem/desvantagem, cada d20 vem duas vezes) e escreve o resultado no chat.
    const groups = used.map(type => ({ sides: parseInt(type.substring(1)), count: pool[type] }));
    setDrawing(true);
    const drawn = await drawDice(groups, { mode: rollMode, bonus: modifier }).finally(() => setDrawing(false));
    if (!drawn) return;
    const results: any[] = [];
    let grandTotal = 0;
    let descParts: string[] = [];

    used.forEach((type, gi) => {
      const count = pool[type];
      const values = drawn[gi];
      let k = 0;
      const next = () => values[k++];

      const subParts: string[] = [];
      for (let i = 0; i < count; i++) {
        if (type === 'd20' && rollMode !== 'normal') {
          const r1 = next();
          const r2 = next();
          const final = rollMode === 'advantage' ? Math.max(r1, r2) : Math.min(r1, r2);
          const dropped = rollMode === 'advantage' ? Math.min(r1, r2) : Math.max(r1, r2);
          grandTotal += final;
          results.push({ type, rolls: [r1, r2], final, dropped, mode: rollMode });
          subParts.push(count === 1 ? `[${final}] · fora: ${dropped}` : `[${final} (fora ${dropped})]`);
        } else {
          const r = next();
          grandTotal += r;
          results.push({ type, rolls: [r], final: r });
          subParts.push(`[${r}]`);
        }
      }
      descParts.push(`${count}${type}: ${subParts.join(' ')}`);
    });

    if (descParts.length === 0) return;

    grandTotal += modifier;
    const modText = modifier !== 0 ? (modifier > 0 ? ` + ${modifier}` : ` - ${Math.abs(modifier)}`) : '';
    const finalDescription = descParts.join('\n') + (modText ? `\nModificador: ${modText}` : '');

    onRoll({
      pool: { ...pool },
      modifier,
      mode: rollMode,
      results,
      total: grandTotal,
      description: finalDescription
    });
    // A bandeja continua aberta: só fecha pelo botão dos dados.
  };

  const hasAnyDice = (Object.values(pool) as number[]).some(v => v > 0);
  const totalDice = diceCount(pool, rollMode);
  const atMax = totalDice >= MAX_DICE;
  // Ligar vantagem com muitos d20 pode passar do limite: aí não deixa rolar até tirar alguns.
  const overMax = totalDice > MAX_DICE;

  const trayPanel = isDiceMenuOpen ? (
            // Estilo "Grimório": couro escuro com filetes dourados foscos (o mesmo da ficha do token).
            <div
              ref={trayRef}
              onPointerDownCapture={trayFront}
              style={trayPos ? { left: trayPos.x, top: trayPos.y } : undefined}
              // Abre em cima do botão redondo de dados (canto de baixo do mapa); arrastável pelo título.
              className={`madeira cantos ${trayPos ? 'fixed' : 'absolute bottom-full right-0 mb-3'} ${compact
                ? 'w-[min(330px,calc(100vw-24px))] max-h-[calc(100dvh-140px)] overflow-y-auto px-3 py-3 gap-2'
                : 'w-[470px] px-5 py-4 gap-3'} border border-[#4d4337] rounded-sm shadow-[0_18px_50px_rgba(0,0,0,0.75),inset_0_0_60px_rgba(0,0,0,0.35)] animate-fade-in z-50 flex flex-col text-[#ddd4c4]`}
            >

               {/* Título: segure e arraste para mover a bandeja. */}
               <div onPointerDown={startTrayDrag} className={`relative flex justify-between items-center select-none touch-none cursor-move ${compact ? '-mx-3 -mt-3 px-3 pt-3 pb-1' : '-mx-5 -mt-4 px-5 pt-4 pb-1'}`} title="Arraste para mover">
                 <h3 className={`${compact ? 'text-[17px] phone:text-[15px]' : 'text-[19px] phone:text-[17px]'} leading-none text-[#b09a6a]`}>{compact ? 'Dados' : 'Bandeja de dados'}</h3>
                 {isGM && (
                   <button
                     onClick={onToggleSecret}
                     aria-pressed={secretRolls}
                     className={`ml-auto mr-2 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-sm border ${compact ? 'text-[13px] phone:text-[12px]' : 'text-[14px] phone:text-[13px]'} transition-colors ${secretRolls ? 'border-[#8a3d30] bg-[#8a3d30]/15 text-[#d08a78]' : 'border-transparent text-[#968a78] hover:text-[#ddd4c4]'}`}
                     title="Rolagem oculta: só você vê o resultado (vale também para as rolagens da ficha e do /rolar)"
                   >
                     <EyeOff size={13} /> {secretRolls ? 'oculta ligada' : 'oculta'}
                   </button>
                 )}
                 <button onClick={handleClearPool} className="text-[14px] phone:text-[13px] text-[#968a78] hover:text-[#c0705e] transition-colors px-1" title="Limpar seleção">
                    limpar
                 </button>
               </div>

               {/* Dados: clique soma, botão direito tira */}
               <div className={`relative grid grid-cols-7 ${compact ? 'gap-1' : 'gap-1.5'}`}>
                 {diceTypes.map(type => (
                   <button
                     key={type}
                     onClick={() => updatePool(type, 1)}
                     onContextMenu={(e) => { e.preventDefault(); updatePool(type, -1); }}
                     className={`relative ${compact ? 'h-9 text-[13px] phone:text-[12px]' : 'h-11 text-[15px] phone:text-[13.5px]'} rounded-sm border flex items-center justify-center transition-colors ${
                       pool[type] > 0
                         ? 'bg-[#b09a6a]/10 border-[#b09a6a] text-[#c6b07e]'
                         : 'bg-black/10 border-[#4d4337] text-[#968a78] hover:border-[#6b5f4e] hover:text-[#ddd4c4]'
                     }`}
                     title={atMax ? `Máximo de ${MAX_DICE} dados por rolagem (botão direito ou o número tira)` : 'Clique para somar; botão direito ou o número tira'}
                   >
                     {type}
                     {pool[type] > 0 && (
                       <span
                         onClick={(e) => { e.stopPropagation(); updatePool(type, -1); }}
                         title="Tirar um"
                         className={`num absolute bg-[#b09a6a] text-[#1a1714] font-medium px-1 rounded-full flex items-center justify-center animate-pop ${compact ? '-top-2 -right-1.5 min-w-[20px] h-[20px] text-[13px] phone:text-[12px]' : '-top-1.5 -right-1.5 min-w-[18px] h-[18px] text-[13.5px] phone:text-[12.5px]'}`}
                       >
                         {pool[type]}
                       </span>
                     )}
                   </button>
                 ))}
               </div>
               {atMax && (
                 <p className={`relative -mt-1 text-[13.5px] phone:text-[12.5px] italic ${overMax ? 'text-[#c0705e]' : 'text-[#968a78]'}`}>
                   {overMax ? `Com vantagem/desvantagem cada d20 conta dois: passou de ${MAX_DICE} dados. Tire alguns para rolar.` : `Máximo de ${MAX_DICE} dados por rolagem.`}
                 </p>
               )}

               {/* Vantagem, desvantagem, modificador e rolar: sempre numa linha só (o "mod" encolhe se faltar espaço). */}
               <div className={`relative flex items-center ${compact ? 'gap-1.5' : 'gap-2'}`}>
                 <button
                   onClick={() => setRollMode(rollMode === 'advantage' ? 'normal' : 'advantage')}
                   className={`shrink-0 ${compact ? 'px-2 h-8 text-[13px] phone:text-[12px]' : 'px-3 h-9 text-[15px] phone:text-[13.5px]'} rounded-sm border transition-colors ${rollMode === 'advantage' ? 'bg-[#b09a6a]/10 border-[#b09a6a] text-[#c6b07e]' : 'border-[#4d4337] text-[#968a78] hover:text-[#ddd4c4]'}`}
                   title="Vantagem: rola dois d20 e fica com o maior"
                 >
                   {compact ? 'Vant.' : 'Vantagem'}
                 </button>
                 <button
                   onClick={() => setRollMode(rollMode === 'disadvantage' ? 'normal' : 'disadvantage')}
                   className={`shrink-0 ${compact ? 'px-2 h-8 text-[13px] phone:text-[12px]' : 'px-3 h-9 text-[15px] phone:text-[13.5px]'} rounded-sm border transition-colors ${rollMode === 'disadvantage' ? 'bg-[#2a1712] border-[#8a3d30] text-[#c0705e]' : 'border-[#4d4337] text-[#968a78] hover:text-[#ddd4c4]'}`}
                   title="Desvantagem: rola dois d20 e fica com o menor"
                 >
                   {compact ? 'Desv.' : 'Desvantagem'}
                 </button>

                 <div className={`${compact ? 'w-24 h-8' : 'w-28 h-9'} min-w-[84px] shrink border border-[#4d4337] rounded-sm flex items-center px-1 focus-within:border-[#b09a6a] transition-colors`} title="Modificador (pode ser negativo)">
                    <span className="font-ui text-[13px] phone:text-[12px] text-[#968a78] mx-1">mod</span>
                    <button type="button" onClick={() => setModifier(modifier - 1)} className="w-5 h-6 rounded text-[#968a78] hover:text-[#ddd4c4] hover:bg-[#2a241d] text-sm phone:text-[13.5px] leading-none" aria-label="Diminuir modificador">−</button>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={modText}
                      onChange={(e) => { if (/^[-+]?\d{0,2}$/.test(e.target.value)) setModText(e.target.value); }}
                      onBlur={() => setModifier(modifier)}
                      className={`w-full min-w-0 bg-transparent outline-none text-[16px] phone:text-[14.5px] font-medium text-center ${modifier < 0 ? 'text-[#c0705e]' : 'text-[#ddd4c4]'}`}
                    />
                    <button type="button" onClick={() => setModifier(modifier + 1)} className="w-5 h-6 rounded text-[#968a78] hover:text-[#ddd4c4] hover:bg-[#2a241d] text-sm phone:text-[13.5px] leading-none" aria-label="Aumentar modificador">+</button>
                 </div>

                 <button
                   onClick={handleRollClick}
                   disabled={!hasAnyDice || drawing || overMax}
                   className={`ml-auto shrink-0 ${compact ? 'px-4 h-8 text-[15px] phone:text-[13.5px]' : 'px-5 h-9 text-[16px] phone:text-[14.5px]'} rounded-sm font-medium border transition-colors ${
                     hasAnyDice && !overMax
                       ? 'bg-[#b09a6a] border-[#b09a6a] text-[#1b160f] hover:bg-[#c6b07e]'
                       : 'border-[#332c24] text-[#6f6556] cursor-not-allowed'
                   }`}
                 >
                   Rolar
                 </button>
               </div>
            </div>
  ) : null;

  /** Ferramentas que moram no "Construir". */
  const BUILD = [
    { mode: ToolMode.FOG, label: 'Névoa', icon: CloudFog, title: 'Névoa: tapa uma região por completo para os jogadores (apaga com a borracha)' },
    { mode: ToolMode.MAP, label: 'Mapas', icon: MapIcon, title: 'Mapas: arrastar e encaixar na grade' },
    { mode: ToolMode.WALL, label: 'Paredes', icon: BrickWall, title: 'Paredes' },
  ];
  const activeBuild = BUILD.find(b => b.mode === currentMode);
  const BuildIcon = activeBuild?.icon ?? Hammer;
  /** Menu ao lado do botão: no celular fixo (a coluna rola), no computador preso ao botão. */
  const sideMenu = (children: React.ReactNode, width = 'w-36') => (
    <div style={compact && subPos ? { left: subPos.x, top: subPos.y } : undefined} className={`madeira ${compact ? 'fixed' : 'absolute left-full top-0 ml-4'} border border-fantasy-600 rounded-sm shadow-2xl p-2 ${width} animate-fade-in z-50 flex flex-col gap-1`}>
      {!compact && <div className="absolute top-4 -left-2 w-4 h-4 bg-fantasy-800 border-l border-b border-fantasy-600 transform rotate-45"></div>}
      {children}
    </div>
  );
  const shapeTypeBtn = (t: 'circle' | 'rectangle', close: () => void) => (
    <button key={t} onClick={() => { setShapeType(t); close(); }} className={`relative flex items-center gap-2 p-2 rounded-sm transition-colors text-[14px] phone:text-[13px] ${shapeType === t ? 'bg-fantasy-accent text-fantasy-900' : 'text-gray-400 hover:bg-fantasy-700'}`}>
      {t === 'circle' ? <Circle size={14} /> : <Square size={14} />} {t === 'circle' ? 'Círculo' : 'Retângulo'}
    </button>
  );

  return (
    <>
    {/* Coluna de ferramentas. Celular: menor, e rola quando não cabe na altura. */}
    <div className={compact ? 'absolute top-2 left-2 bottom-2 z-[60] flex flex-col items-start pointer-events-none' : 'absolute top-4 left-4 z-[60] flex flex-col pointer-events-auto'} ref={menuRef}>
      <div className={`madeira border border-fantasy-600 rounded-sm shadow-[0_12px_32px_rgba(0,0,0,0.6)] flex flex-col relative ${compact ? 'p-1.5 max-h-full overflow-y-auto overscroll-contain [scrollbar-width:none] pointer-events-auto' : 'p-2'}`}>

        <button onClick={onToggleInitiative} className={btnClass(initiativeOpen)} title="Iniciativa" aria-label="Iniciativa" aria-pressed={initiativeOpen}><Swords size={ic} /></button>

        <div className={`h-px bg-fantasy-700 w-full ${compact ? 'mb-1' : 'mb-1.5'}`}></div>

        <button onClick={() => handleToolSelection(ToolMode.SELECT)} className={btnClass(currentMode === ToolMode.SELECT)} title="Selecionar (arraste a tela com o botão do meio ou Ctrl + botão esquerdo)" aria-label="Selecionar"><MousePointer2 size={ic} /></button>
        <button onClick={() => handleToolSelection(ToolMode.MEASURE)} className={btnClass(currentMode === ToolMode.MEASURE)} title="Medir" aria-label="Medir"><Ruler size={ic} /></button>

        <div className="relative">
          <button
            onClick={(e) => {
              placeSub(e);
              setBuildMenuOpen(false);
              if (currentMode !== ToolMode.SHAPE) { setMode(ToolMode.SHAPE); setShapeMenuOpen(true); }
              else setShapeMenuOpen(!isShapeMenuOpen);
            }}
            className={btnClass(currentMode === ToolMode.SHAPE)}
            title="Áreas"
            aria-label="Áreas"
          >
            <Shapes size={ic} />
          </button>
          {isShapeMenuOpen && sideMenu(<>
            {shapeTypeBtn('circle', () => setShapeMenuOpen(false))}
            {shapeTypeBtn('rectangle', () => setShapeMenuOpen(false))}
            {/* Cor das próximas áreas (as já desenhadas mudam pela seleção). */}
            <div className="relative grid grid-cols-4 gap-1.5 pt-2 mt-1 border-t border-fantasy-700" title="Cor das próximas áreas">
              {SHAPE_COLORS.map(c => (
                <button key={c.hex} onClick={() => setShapeColor(c.hex)} aria-label={c.name} title={c.name}
                  className={`w-6 h-6 mx-auto rounded-full border transition-transform hover:scale-110 ${shapeColor === c.hex ? 'border-[#ddd4c4] ring-1 ring-[#ddd4c4]/50' : 'border-black/40'}`}
                  style={{ background: c.hex }} />
              ))}
            </div>
          </>)}
        </div>

        {isGM && (
          <div className="relative">
            <button
              onClick={(e) => { placeSub(e); setShapeMenuOpen(false); setBuildMenuOpen(o => !o); }}
              className={btnClass(!!activeBuild || isBuildMenuOpen)}
              title={activeBuild ? `Construir: ${activeBuild.label}` : 'Construir: névoa, mapas e paredes'}
              aria-label="Construir"
              aria-expanded={isBuildMenuOpen}
            >
              <BuildIcon size={ic} />
            </button>
            {isBuildMenuOpen && sideMenu(<>
              <div className="relative grid grid-cols-3 gap-1">
                {BUILD.map(b => (
                  <button key={b.label} onClick={() => { setMode(b.mode); if (b.mode !== ToolMode.FOG) setBuildMenuOpen(false); }} title={b.title}
                    className={`h-14 rounded-sm border flex flex-col items-center justify-center gap-1 text-[12.5px] phone:text-[11.5px] transition-colors ${currentMode === b.mode ? 'bg-fantasy-accent/10 border-fantasy-accent/60 text-fantasy-accent' : 'border-fantasy-700 text-gray-400 hover:text-gray-200 hover:border-fantasy-600'}`}>
                    <b.icon size={18} /> {b.label}
                  </button>
                ))}
              </div>
              {/* Névoa escolhida: formato dela aqui mesmo. */}
              {currentMode === ToolMode.FOG && (
                <div className="relative flex flex-col gap-1 pt-2 mt-1 border-t border-fantasy-700">
                  {shapeTypeBtn('rectangle', () => setBuildMenuOpen(false))}
                  {shapeTypeBtn('circle', () => setBuildMenuOpen(false))}
                </div>
              )}
            </>, 'w-[210px]')}
          </div>
        )}

        <button onClick={() => handleToolSelection(ToolMode.ERASER)} className={`${btnClass(currentMode === ToolMode.ERASER)} !mb-0`} title={isGM ? 'Borracha' : 'Borracha (apaga as suas áreas)'} aria-label="Borracha"><Eraser size={ic} /></button>
      </div>
    </div>

    {/* Dados: botão redondo no canto de baixo do mapa; a bandeja abre em cima dele. */}
    <div className={`absolute z-[60] pointer-events-auto ${compact ? 'right-3 bottom-3' : 'right-6 bottom-6'}`} style={isDiceMenuOpen && trayZ ? { zIndex: trayZ } : undefined}>
      {trayPanel}
      <button
        onClick={() => { setDiceMenuOpen(!isDiceMenuOpen); setShapeMenuOpen(false); setBuildMenuOpen(false); }}
        className={`madeira relative rounded-full border-2 flex items-center justify-center shadow-[0_10px_28px_rgba(0,0,0,0.7)] transition-colors ${compact ? 'w-12 h-12' : 'w-14 h-14'} ${isDiceMenuOpen ? 'border-fantasy-accent text-fantasy-accent' : 'border-fantasy-600 text-fantasy-accent/80 hover:text-fantasy-accent hover:border-fantasy-accent/70'}`}
        title="Bandeja de Dados"
        aria-label="Bandeja de Dados"
        aria-expanded={isDiceMenuOpen}
      >
        <Dices size={compact ? 22 : 26} />
        {secretRolls && <EyeOff size={12} className="absolute bottom-1.5 right-1.5 text-[#c0705e]" aria-label="rolagem oculta ligada" />}
      </button>
    </div>
    </>
  );
};
