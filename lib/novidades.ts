import { useEffect, useState } from 'react';
import type { CenaId } from '../components/CenasNovidades';

/**
 * Aba de novidades: UMA entrada por publicação (consertos pequenos também, com uma mudança só). A cada
 * publicação, acrescente uma entrada NO TOPO, com a data e uma cena por mudança (components/CenasNovidades.tsx).
 * O texto fala com quem joga, sem números técnicos: o que mudou e por que isso ajuda.
 */
export interface Mudanca {
  titulo: string;
  /** Parágrafos curtos. */
  texto: string[];
  /** Lista curta do que mudou, se ajudar. */
  itens?: string[];
  cena: CenaId;
}
export interface Novidade {
  slug: string;
  /** Versão: "0.9" numa publicação normal, "0.9.1" num conserto rápido depois dela. O primeiro número só muda
   *  num marco grande (o 1.0 fica para quando o Penumbra estiver pronto para qualquer grupo). */
  versao: string;
  /** AAAA-MM-DD, o dia da publicação. */
  data: string;
  /** Título geral da publicação. */
  titulo: string;
  /** Uma frase, para o cartão. */
  resumo: string;
  mudancas: Mudanca[];
}

/** A cena do cartão: a da primeira mudança (a principal). */
export const cenaDaCapa = (n: Novidade) => n.mudancas[0].cena;

export const NOVIDADES: Novidade[] = [
  {
    slug: '2026-12-24',
    versao: '0.5.1',
    data: '2026-12-24',
    titulo: 'A mesa abre no seu personagem',
    resumo: 'Ao entrar numa mesa, a tela já começa onde o seu personagem está.',
    mudancas: [
      {
        titulo: 'Nada de começar perdido no escuro',
        texto: [
          'Antes, a mesa podia abrir num canto qualquer do mapa, muitas vezes no meio da penumbra, e era preciso sair procurando o próprio personagem. Agora ela já abre com ele no centro da tela, no mesmo lugar que aparece quando você passa o mouse na mesa.',
          'Também arrumamos a página Personagens no celular: os cartões passavam da largura da tela e a página escorregava para o lado. Agora cabem direitinho.',
        ],
        cena: 'entrar',
      },
    ],
  },
  {
    slug: '2026-12-17',
    versao: '0.5',
    data: '2026-12-17',
    titulo: 'Página inicial e tudo com a mesma cara',
    resumo: 'O site ganhou uma página inicial, a área das mesas ficou com o mesmo visual e colocar personagens no mapa ficou mais fácil.',
    mudancas: [
      {
        titulo: 'Uma porta de entrada para o Penumbra',
        texto: [
          'Antes, quem abria o site caía direto numa tela de login, sem saber o que ia encontrar do outro lado. Agora a mesa aparece funcionando logo de cara: a luz andando pela masmorra, os dados rolando, a iniciativa organizando a rodada.',
          'Fica bem mais fácil convidar alguém que nunca jogou numa mesa virtual. O botão de entrar leva direto ao Discord, quem sai da conta volta para esta página, e no celular ela se ajeita à tela, em pé ou deitado.',
        ],
        cena: 'inicial',
      },
      {
        titulo: 'Moldura dourada em tudo',
        texto: [
          'Os tokens agora têm uma moldura dourada, a mesma em todo lugar: no mapa, na lista de personagens e na iniciativa. Os nomes ganharam uma letra inicial ornamentada, como nos livros antigos.',
          'A área das suas mesas, dos personagens e do perfil ganhou o mesmo cabeçalho e os mesmos títulos da página inicial, então passar de uma tela para a outra não parece mais trocar de site. Lá também tem a aba Novidades: um losango dourado ao lado do nome avisa quando tem coisa nova que você ainda não viu.',
          'As trocas de tela ficaram mais suaves e a primeira rolagem de dados não demora mais para aparecer.',
        ],
        cena: 'aneis',
      },
      {
        titulo: 'Seu personagem entra onde você está olhando',
        texto: [
          'Colocar um personagem no mapa podia deixá-lo longe, num canto que ninguém estava vendo. Agora ele aparece no centro da sua tela, na casa livre mais próxima.',
          'E não é mais só o mestre: cada jogador pode tirar o próprio personagem da bancada e colocá-lo na mesa. Também dá para arrastar personagens entre a lista, o mapa e a bancada, e no celular a bancada ficou mais fácil de usar.',
        ],
        cena: 'centro',
      },
    ],
  },
  {
    slug: '2026-12-16',
    versao: '0.4',
    data: '2026-12-16',
    titulo: 'Cores, ping e dados com som',
    resumo: 'Cada jogador ganhou uma cor, dá para apontar no mapa e os dados fazem barulho de verdade.',
    mudancas: [
      {
        titulo: 'Cada jogador com sua cor, e o ping',
        texto: [
          'Agora cada jogador tem uma cor na mesa. Ela aparece no ping e nos dados, então fica fácil saber quem fez o quê.',
          'Para apontar alguma coisa no mapa, segure Alt e clique: um sinal aparece no lugar, na cor de quem chamou, para todos verem. O sinal do mestre tem outro formato, para ninguém confundir.',
        ],
        cena: 'ping',
      },
      {
        titulo: 'Dados com som de mesa',
        texto: [
          'Os dados ganharam o som de dados de verdade batendo na mesa, acompanhando cada quique. Cada jogador rola com a sua cor, e o chat mostra o total da rolagem.',
          'Quem preferir pode ajustar o volume, desligar o som ou os dados 3D na tela de perfil.',
        ],
        cena: 'dados',
      },
    ],
  },
  {
    slug: '2026-12-12',
    versao: '0.3',
    data: '2026-12-12',
    titulo: 'Desfazer, áreas coloridas e ficha mais rápida',
    resumo: 'Ctrl+Z no mapa, áreas com cor e medida, e a ficha fazendo as contas de vida.',
    mudancas: [
      {
        titulo: 'Desfazer e refazer no mapa',
        texto: [
          'Moveu o token errado? Apagou uma parede sem querer? Agora dá para desfazer com Ctrl+Z e refazer com Ctrl+Y, como em qualquer editor.',
          'Vale para tokens, paredes, áreas, mapas e marcadores. O que é mudado dentro da ficha fica de fora, para ninguém desfazer sem querer o dano que acabou de levar.',
        ],
        cena: 'desfazer',
      },
      {
        titulo: 'Áreas coloridas, com medida',
        texto: [
          'As áreas, como a de uma bola de fogo ou de uma aura, agora têm cores para escolher. Fica fácil separar uma magia da outra.',
          'Enquanto você desenha, a medida aparece em metros, e o círculo se encaixa certinho nas casas. Áreas e tokens também podem ser agrupados para andar juntos.',
        ],
        cena: 'areas',
      },
      {
        titulo: 'Ficha mais rápida de preencher',
        texto: [
          'No meio do combate, ninguém quer fazer conta de cabeça. Agora dá para escrever -7 ou +5 direto nos pontos de vida, e a ficha calcula sozinha.',
          'Os campos de número ficaram mais tranquilos de usar: dá para apagar e digitar à vontade, e o valor só é conferido quando você termina. A vida nunca passa do máximo nem fica abaixo de zero.',
        ],
        cena: 'ficha',
      },
    ],
  },
];

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
/** "2026-12-17" → "17 dez 2026". */
export function dataPorExtenso(iso: string) {
  const [a, m, d] = iso.split('-').map(Number);
  return `${d} ${MESES[m - 1]} ${a}`;
}

// ---- marquinha "novo" (para quem está logado): some depois que a pessoa vê as novidades neste navegador ----
const CHAVE = 'penumbra:novidades-vistas';
const EVENTO = 'penumbra:novidades';
const ultima = () => NOVIDADES[0]?.slug ?? '';

export function marcarNovidadesVistas() {
  try {
    if (localStorage.getItem(CHAVE) === ultima()) return;
    localStorage.setItem(CHAVE, ultima());
  } catch { return; }
  window.dispatchEvent(new Event(EVENTO));
}

/** true quando há novidade que esta pessoa ainda não viu (só conta para quem está logado). */
export function useTemNovidade(logado: boolean) {
  const ler = () => { try { return localStorage.getItem(CHAVE) !== ultima(); } catch { return false; } };
  const [tem, setTem] = useState(ler);
  useEffect(() => {
    const at = () => setTem(ler());
    window.addEventListener(EVENTO, at);
    window.addEventListener('storage', at);
    return () => { window.removeEventListener(EVENTO, at); window.removeEventListener('storage', at); };
  }, []);
  return logado && tem;
}

// ---- para onde o "Voltar" leva: de onde a pessoa entrou na aba (página inicial, hub ou a lista) ----
// Pular entre novidades (anterior/mais recente) não muda isso. Fica na aba do navegador (sessionStorage).
const ORIGEM = 'penumbra:novidades-origem';
type Origens = { lista?: string; item?: string };
const lerOrigens = (): Origens => {
  try {
    const v: unknown = JSON.parse(sessionStorage.getItem(ORIGEM) ?? '{}');
    return v && typeof v === 'object' ? (v as Origens) : {};
  } catch { return {}; }
};

/** Guarda de onde se abriu a lista ("lista") ou uma novidade ("item"). */
export function guardarOrigem(qual: keyof Origens, de: string) {
  try { sessionStorage.setItem(ORIGEM, JSON.stringify({ ...lerOrigens(), [qual]: de })); } catch { /* sem armazenamento: volta para o início */ }
}

/** Para onde o Voltar leva; sem registro (link aberto direto), a página inicial. */
export function origemDe(qual: keyof Origens) {
  const de = lerOrigens()[qual];
  // Só caminhos do próprio site (letras, números, - e /); nada de "//" ou "\" que o navegador leria como outro site.
  return typeof de === 'string' && de.length <= 200 && /^\/(?!\/)[\w\-/]*$/.test(de) ? de : '/';
}
