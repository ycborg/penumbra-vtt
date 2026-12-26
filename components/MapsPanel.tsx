import React, { useRef, useState } from 'react';
import { BrickWall, ChevronDown, ChevronUp, Eye, EyeOff, Plus, Trash2 } from 'lucide-react';
import { MapLayer } from '../types';
import { uploadImage } from '../lib/images';
import { MAX_NAME } from '../lib/limits';
import { orderedMaps, wallsIndex } from '../lib/mapLayers';

interface MapsPanelProps {
  maps: MapLayer[];
  gridSize: number;
  onAddMap: (layer: MapLayer) => void;
  onUpdateMap: (id: string, updates: Partial<MapLayer>) => void;
  onDeleteMap: (id: string) => void;
  onReorderMap: (id: string, dir: 1 | -1) => void;
  onMoveWalls: (dir: 1 | -1) => void;
  selectedMapId: string | null;
  onSelectMap: (id: string | null) => void;
}

const MAX_MAPS = 40;

/** Lê o tamanho da imagem (em pixels) antes de enviar: o mapa precisa dele para saber onde termina. */
async function imageSize(file: Blob): Promise<{ w: number; h: number }> {
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) return { w: 0, h: 0 };
  const size = { w: bmp.width, h: bmp.height };
  bmp.close();
  return size;
}

/**
 * Aba Mestre → Mapas: os mapas da mesa (a cidade, a taberna...), lado a lado no mesmo tabuleiro.
 * A lista vai de cima para baixo (o primeiro fica por cima quando dois se encostam).
 */
export const MapsPanel: React.FC<MapsPanelProps> = ({
  maps, gridSize, onAddMap, onUpdateMap, onDeleteMap, onReorderMap, onMoveWalls, selectedMapId, onSelectMap,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const addFromFile = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setUploading(true);
    try {
      const [{ w, h }, url] = await Promise.all([imageSize(file), uploadImage(file)]);
      const g = Math.max(1, gridSize);
      // Entra à direita do último mapa, com duas casas de folga (ou no começo, se for o primeiro).
      const right = maps.reduce((acc, m) => Math.max(acc, m.x + (m.w || 0) / m.cellPx), -Infinity);
      const top = maps.length ? Math.min(...maps.map(m => m.y)) : 0;
      onAddMap({
        id: `mapa-${Date.now()}`,
        name: file.name.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ').trim().slice(0, MAX_NAME).trim() || 'Mapa',
        image: url,
        x: maps.length ? Math.ceil(right) + 2 : 0,
        y: Math.round(top),
        cellPx: g,
        w, h,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao enviar o mapa.');
    } finally {
      setUploading(false);
    }
  };

  const iconBtn = 'p-1 rounded text-gray-500 hover:text-white hover:bg-fantasy-700 disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-gray-500';
  // Lista de cima para baixo: o último do array é o que fica por cima. As paredes entram no meio,
  // depois dos mapas que estão acima delas.
  const list = orderedMaps(maps).reverse();
  const aboveCount = list.length - wallsIndex(maps);
  // A linha das paredes conta como um item: os botões dos mapas passam por ela.
  const wallsRow = (
    <div key="__paredes" className="rounded-sm border border-dashed border-[#7a4a2a] bg-black/20 p-2">
      <div className="flex items-center gap-2">
        <div className="w-12 h-9 rounded border border-fantasy-700 shrink-0 flex items-center justify-center text-[#f97316]"><BrickWall size={18} /></div>
        <div className="min-w-0 flex-1">
          <div className="font-nome text-[15px] phone:text-[13.5px] text-gray-200">Paredes</div>
          <div className="text-[12.5px] phone:text-[11.5px] text-gray-500 leading-snug">{aboveCount ? 'Os mapas acima cobrem as paredes e aparecem sem penumbra.' : 'Acima de todos os mapas.'}</div>
        </div>
      </div>
      <div className="flex items-center mt-1.5">
        <button type="button" className={iconBtn} title="Subir as paredes (o mapa de cima passa para baixo delas)" disabled={aboveCount === 0} onClick={() => onMoveWalls(1)}><ChevronUp size={14} /></button>
        <button type="button" className={iconBtn} title="Descer as paredes (o mapa de baixo passa a cobri-las)" disabled={aboveCount === list.length} onClick={() => onMoveWalls(-1)}><ChevronDown size={14} /></button>
      </div>
    </div>
  );

  return (
    <div className="space-y-2">
      {list.length === 0 && (
        <p className="text-[13.5px] phone:text-[12.5px] text-gray-500">Nenhum mapa ainda. Adicione a imagem do mapa principal; depois dá para colocar outros ao lado (uma taberna, um esgoto...).</p>
      )}
      {list.length > 0 && aboveCount === 0 && wallsRow}
      {list.map((m, i) => {
        const selected = m.id === selectedMapId;
        return (
          <React.Fragment key={m.id}>
          <div
            onClick={() => onSelectMap(m.id)}
            className={`rounded-sm border p-2 cursor-pointer transition-colors ${selected ? 'border-fantasy-accent/70 bg-black/30' : 'border-fantasy-700 bg-fantasy-900/60 hover:border-fantasy-600'}`}
          >
            <div className="flex items-center gap-2">
              <img src={m.image} alt="" className={`w-12 h-9 rounded object-cover border border-fantasy-700 shrink-0 ${m.hidden ? 'opacity-40' : ''}`} />
              <div className="min-w-0 flex-1">
                <input
                  value={m.name}
                  maxLength={MAX_NAME}
                  onChange={e => onUpdateMap(m.id, { name: e.target.value.slice(0, MAX_NAME) })}
                  onClick={e => e.stopPropagation()}
                  className="w-full bg-transparent font-nome text-[15px] phone:text-[13.5px] text-gray-200 border-b border-transparent hover:border-fantasy-700 focus:border-fantasy-accent focus:outline-none truncate"
                  aria-label="Nome do mapa"
                />
                <div className="text-[12.5px] phone:text-[11.5px] text-gray-500 truncate">
                  {m.hidden ? <span className="text-amber-400/80">Escondido dos jogadores</span> : 'Visível para todos'}
                </div>
              </div>
            </div>
            <div className="flex items-center justify-between mt-1.5" onClick={e => e.stopPropagation()}>
              <div className="flex items-center">
                <button type="button" className={iconBtn} title={m.hidden ? 'Mostrar aos jogadores' : 'Esconder dos jogadores'} onClick={() => onUpdateMap(m.id, { hidden: !m.hidden })}>
                  {m.hidden ? <EyeOff size={14} className="text-amber-400/80" /> : <Eye size={14} />}
                </button>
                <button type="button" className={iconBtn} title={i === aboveCount ? 'Trazer para cima das paredes' : 'Trazer para cima'} disabled={i === 0 && aboveCount > 0} onClick={() => onReorderMap(m.id, 1)}><ChevronUp size={14} /></button>
                <button type="button" className={iconBtn} title={i === aboveCount - 1 ? 'Mandar para baixo das paredes' : 'Mandar para baixo'} disabled={i === list.length - 1 && aboveCount < list.length} onClick={() => onReorderMap(m.id, -1)}><ChevronDown size={14} /></button>
              </div>
              {confirmDelete === m.id ? (
                <div className="flex items-center gap-2 text-[12.5px] phone:text-[11.5px]">
                  <button type="button" className="text-gray-400 hover:text-white" onClick={() => setConfirmDelete(null)}>Cancelar</button>
                  <button type="button" className="text-fantasy-danger font-bold hover:underline" onClick={() => { onDeleteMap(m.id); setConfirmDelete(null); }}>Tirar mapa</button>
                </div>
              ) : (
                <button type="button" className={`${iconBtn} hover:!text-fantasy-danger`} title="Tirar este mapa da mesa" onClick={() => setConfirmDelete(m.id)}><Trash2 size={14} /></button>
              )}
            </div>
            {selected && (
              <div className="mt-2 pt-2 border-t border-fantasy-700 space-y-1.5" onClick={e => e.stopPropagation()}>
                {m.w > 0 && (
                  <label className="flex items-center justify-between gap-2 text-[12.5px] phone:text-[11.5px] text-gray-500">
                    Largura
                    <span className="flex items-center gap-1">
                      <input
                        type="number" min={1} max={500} step={1}
                        value={Math.round((m.w / m.cellPx) * 10) / 10}
                        onChange={e => { const v = Number(e.target.value); if (v >= 0.5 && v <= 500) onUpdateMap(m.id, { cellPx: m.w / v }); }}
                        className="w-16 bg-fantasy-800 border border-fantasy-700 rounded px-2 py-0.5 text-gray-200 text-right"
                      />
                      casas
                    </span>
                  </label>
                )}
                <p className="text-[12.5px] phone:text-[11.5px] text-gray-500 leading-snug">Na ferramenta Mapas (barra da esquerda), arraste o mapa para mudar de lugar e os cantos dourados para mudar o tamanho. Tudo encaixa na grade; segure Alt para mexer livre.</p>
              </div>
            )}
          </div>
          {i === aboveCount - 1 && wallsRow}
          </React.Fragment>
        );
      })}
      <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={e => { addFromFile(e.target.files?.[0]); e.target.value = ''; }} />
      <button
        type="button"
        disabled={uploading || maps.length >= MAX_MAPS}
        onClick={() => fileRef.current?.click()}
        className="w-full flex items-center justify-center gap-1.5 py-2 rounded-sm border border-dashed border-fantasy-700 text-xs phone:text-[12.5px] text-gray-400 hover:text-white hover:border-fantasy-600 disabled:opacity-50"
      >
        <Plus size={14} /> {uploading ? 'Enviando mapa…' : maps.length ? 'Adicionar outro mapa' : 'Adicionar mapa'}
      </button>
      {error && <p className="text-[13.5px] phone:text-[12.5px] text-fantasy-danger">{error}</p>}
    </div>
  );
};
