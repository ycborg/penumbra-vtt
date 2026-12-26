import React, { useRef, useState } from 'react';

/**
 * Campo de número da ficha. Enquanto a pessoa digita, aceita qualquer coisa (dá para apagar o "9"
 * e escrever "18", mesmo que o vazio ou o "1" estejam fora do limite). O valor só é corrigido para
 * dentro de min/max ao sair do campo ou apertar Enter; Esc desiste. No meio do caminho, se o que
 * está escrito já é um número válido, ele vale na hora (a barra de vida acompanha, por exemplo).
 *
 * `relative`: como no Roll20, "-7" tira 7 e "+5" soma 5 ao valor atual (para dano e cura).
 */
interface Props {
  value: number;
  onCommit: (n: number) => void;
  min?: number;
  max?: number;
  /** Aceita casas decimais (com vírgula ou ponto). */
  decimals?: boolean;
  relative?: boolean;
  /** Largura do próprio texto (para centralizar de verdade números de tamanhos diferentes lado a lado). */
  autoWidth?: boolean;
  className?: string;
  'aria-label'?: string;
  title?: string;
}

export const parse = (raw: string, decimals: boolean) => {
  const t = raw.trim().replace(',', '.').replace('−', '-');
  if (!/^[-+]?\d*([.]\d*)?$/.test(t) || !/\d/.test(t)) return NaN;
  return decimals ? parseFloat(t) : parseInt(t, 10);
};

export const show = (n: number) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10).replace('.', ','));

interface Rules { min?: number; max?: number; decimals?: boolean; relative?: boolean }
const isRel = (t: string, relative: boolean) => relative && /^\s*[-+−]/.test(t);

/** Enquanto digita: número completo, dentro do limite e diferente do atual vale na hora (relativo só ao sair). */
export function liveValue(t: string, value: number, { min = -Infinity, max = Infinity, decimals = false, relative = false }: Rules = {}): number | null {
  if (isRel(t, relative)) return null;
  const n = parse(t, decimals);
  return !Number.isNaN(n) && n >= min && n <= max && n !== value ? n : null;
}

/**
 * Ao sair do campo. `dirty`: a pessoa digitou algo neste foco; `wrote`: este campo gravou algo neste foco;
 * `cancelled`: saída pelo Esc. Devolve o valor a gravar, ou null para não gravar nada
 * (sem edição, não pisa em mudança feita por outra pessoa enquanto o campo estava focado).
 */
export function blurValue(
  text: string | null, value: number, start: number,
  st: { dirty: boolean; wrote: boolean; cancelled: boolean },
  { min = -Infinity, max = Infinity, decimals = false, relative = false }: Rules = {},
): number | null {
  if (st.cancelled) return st.wrote && value !== start ? start : null;
  if (!st.dirty || text === null) return null;
  const n = parse(text, decimals);
  if (Number.isNaN(n)) return null; // vazio ou inválido: volta ao que era
  const next = Math.min(max, Math.max(min, isRel(text, relative) ? value + n : n));
  return next !== value ? next : null;
}

export function NumberField({ value, onCommit, min = -Infinity, max = Infinity, decimals = false, relative = false, autoWidth = false, className, title, ...rest }: Props) {
  /** Rascunho: null até a primeira digitação (aí o texto acompanha `value`, mesmo que mude de fora). */
  const [draft, setDraft] = useState<string | null>(null);
  /** Valor ao entrar no campo (Esc volta a ele), se digitou, se gravou algo neste foco e se saiu pelo Esc. */
  const start = useRef(value);
  const dirty = useRef(false);
  const wrote = useRef(false);
  const cancelled = useRef(false);
  const rules = { min, max, decimals, relative };

  const commit = () => {
    const out = blurValue(draft, value, start.current, { dirty: dirty.current, wrote: wrote.current, cancelled: cancelled.current }, rules);
    cancelled.current = false; dirty.current = false; wrote.current = false;
    setDraft(null);
    if (out !== null) onCommit(out);
  };

  const text = draft ?? show(value);
  return (
    <input
      type="text"
      inputMode={decimals ? 'decimal' : 'numeric'}
      value={text}
      style={autoWidth ? { width: `${Math.max(1, text.length) + 0.4}ch` } : undefined}
      onFocus={(e) => { start.current = value; dirty.current = false; wrote.current = false; cancelled.current = false; e.target.select(); }}
      onChange={(e) => {
        const t = e.target.value;
        setDraft(t);
        dirty.current = true;
        const n = liveValue(t, value, rules);
        if (n !== null) { wrote.current = true; onCommit(n); }
      }}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        else if (e.key === 'Escape') { e.stopPropagation(); cancelled.current = true; (e.target as HTMLInputElement).blur(); }
      }}
      title={title}
      className={className}
      {...rest}
    />
  );
}
