import { MAX_DICE, type DiceGroup } from './api';

/**
 * O que vem depois de /rolar (ou /r): uma conta com dados e números, depois um comentário.
 *   /r 1d20+5 ataque          /r 2d6 + 1d8 - 1        /r 4d6k3 (fica com os 3 maiores)
 *   /r 2d20kl1 (o menor)      /r 1d20+3 vantagem      /r d% (o mesmo que 1d100)
 * Quem sorteia e soma é o servidor; aqui só se lê o que a pessoa pediu.
 */
export interface RollCommand {
  groups: DiceGroup[];
  bonus: number;
  mode: 'normal' | 'advantage' | 'disadvantage';
  label?: string;
}

export const ROLL_SIDES = [4, 6, 8, 10, 12, 20, 100];

export const ROLL_HELP =
  'Exemplos: /r 1d20+5 ataque · /r 2d6+1d8-1 · /r 4d6k3 (3 maiores) · /r 2d20kl1 (o menor) · /r 1d20+2 vantagem · /r 1d20 desvantagem. Dados: d4, d6, d8, d10, d12, d20 e d100 (ou d%).';

const MODES: Record<string, RollCommand['mode']> = {
  vantagem: 'advantage', vant: 'advantage', vtg: 'advantage', adv: 'advantage',
  desvantagem: 'disadvantage', desv: 'disadvantage', dis: 'disadvantage',
};

/** Lê a rolagem. Devolve a rolagem ou a mensagem de erro para a pessoa. */
export function parseRollCommand(input: string): RollCommand | string {
  let s = input.trim();
  if (!s) return ROLL_HELP;
  const groups: DiceGroup[] = [];
  let bonus = 0;
  let first = true;
  for (;;) {
    let sign = 1;
    const op = /^\s*([+-])\s*/.exec(s);
    if (op) { sign = op[1] === '-' ? -1 : 1; s = s.slice(op[0].length); }
    else if (!first) break; // sem + ou -: acabou a conta, o resto é comentário
    else s = s.trimStart();

    const die = /^(\d*)d(\d+|%)(?:(kh|kl|k)(\d+))?(?![\p{L}\d])/iu.exec(s);
    const num = die ? null : /^(\d+)(?![\p{L}\d])/u.exec(s);
    if (die) {
      const count = die[1] ? parseInt(die[1], 10) : 1;
      const sides = die[2] === '%' ? 100 : parseInt(die[2], 10);
      if (!ROLL_SIDES.includes(sides)) return `Não existe d${die[2]} na mesa. ${ROLL_HELP}`;
      if (count < 1) return `Role ao menos 1 dado. ${ROLL_HELP}`;
      const g: DiceGroup = { sides, count };
      if (die[3]) {
        const n = parseInt(die[4], 10);
        if (n < 1 || n > count) return `Em ${die[0]}, dá para ficar com 1 a ${count} dados.`;
        g.keep = { high: die[3].toLowerCase() !== 'kl', n };
      }
      if (sign < 0) g.sub = true;
      groups.push(g);
      s = s.slice(die[0].length);
    } else if (num) {
      bonus += sign * parseInt(num[1], 10);
      s = s.slice(num[0].length);
    } else {
      if (first) return `Não entendi a rolagem. ${ROLL_HELP}`;
      return `Faltou um dado ou número depois do ${sign < 0 ? '-' : '+'}. ${ROLL_HELP}`;
    }
    first = false;
  }

  if (!groups.length) return `Faltou o dado. ${ROLL_HELP}`;
  const total = groups.reduce((t, g) => t + g.count, 0);
  if (total > MAX_DICE) return `No máximo ${MAX_DICE} dados por rolagem.`;
  if (groups.length > 14) return 'Dados demais separados numa rolagem só: junte os iguais (ex.: 3d6 em vez de 1d6+1d6+1d6).';
  if (Math.abs(bonus) > 999) return 'O número somado passa de 999.';

  // Comentário: o que sobrou. Se começar com "vantagem"/"desvantagem", isso vale para os d20.
  let label = s.trim();
  let mode: RollCommand['mode'] = 'normal';
  const word = /^(\p{L}+)(?![\p{L}\d])\s*/u.exec(label);
  const m = word && MODES[word[1].toLowerCase()];
  if (m) {
    if (!groups.some(g => g.sides === 20)) return 'Vantagem e desvantagem valem só para o d20.';
    mode = m;
    label = label.slice(word![0].length).trim();
  }
  return { groups, bonus, mode, label: label ? label.slice(0, 80) : undefined };
}
