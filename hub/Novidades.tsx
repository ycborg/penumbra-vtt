import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react';
import { CenaNovidade } from '../components/CenasNovidades';
import type { Me } from '../lib/api';
import { cenaDaCapa, dataPorExtenso, guardarOrigem, marcarNovidadesVistas, Novidade, NOVIDADES, origemDe } from '../lib/novidades';
import { navigate } from '../lib/router';
import { SiteFooter, SiteHeader } from './SiteChrome';

/**
 * Aba de novidades: o carrossel da página inicial, a lista e a página de cada uma. Dois endereços: /novidades é
 * a do site (vinda da página inicial, logado ou não); /hub/novidades é a aba do hub (vinda do hub).
 */
export const NOVIDADES_SITE = '/novidades', NOVIDADES_HUB = '/hub/novidades';

const ir = (to: string) => (e: React.MouseEvent) => { e.preventDefault(); navigate(to); };

/** de: a página onde o cartão está, para onde o Voltar da novidade leva. base: site ou hub. */
function Cartao({ n, de, base = NOVIDADES_SITE }: { n: Novidade; de: string; base?: string }) {
  const href = `${base}/${n.slug}`;
  return (
    <a className="inicio-novidade" href={href} onClick={e => { guardarOrigem('item', de); ir(href)(e); }}>
      <CenaNovidade id={cenaDaCapa(n)} titulo={`Animação: ${n.mudancas[0].titulo}`} className="cena" />
      <div className="texto">
        <time dateTime={n.data}>Versão {n.versao} · {dataPorExtenso(n.data)}</time>
        <h3>{n.titulo}</h3>
        <p>{n.resumo}</p>
        <span className="mais">Ver detalhes <ChevronRight size={16} aria-hidden /></span>
      </div>
    </a>
  );
}

/** Seção da página inicial. Sem passar sozinho: a pessoa arrasta ou usa as setas. */
export function NovidadesCarrossel() {
  const trilho = useRef<HTMLDivElement>(null), secao = useRef<HTMLElement>(null);
  // Setas só quando há cartões fora da tela; cada uma apagada quando não há mais para aquele lado.
  const [lado, setLado] = useState({ voltar: false, avancar: false });
  useEffect(() => {
    const el = trilho.current; if (!el) return;
    const medir = () => setLado({ voltar: el.scrollLeft > 4, avancar: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
    medir();
    el.addEventListener('scroll', medir, { passive: true });
    const ro = new ResizeObserver(medir); ro.observe(el);
    return () => { el.removeEventListener('scroll', medir); ro.disconnect(); };
  }, []);
  const passo = (dir: number) => {
    const el = trilho.current; if (!el) return;
    const cartao = el.querySelector<HTMLElement>('.inicio-novidade');
    el.scrollBy({ left: dir * ((cartao?.offsetWidth ?? 320) + 24), behavior: 'smooth' });
  };
  // Viu a seção, viu as novidades: a marquinha "novo" some.
  useEffect(() => {
    const el = secao.current; if (!el) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { marcarNovidadesVistas(); io.disconnect(); } }, { threshold: 0.4 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <section id="novidades" ref={secao}>
      <div className="inicio-titulo-linha">
        <div className="inicio-titulo">
          <span className="inicio-rotulo">Novidades</span>
          <h2>O que mudou por aqui</h2>
        </div>
        <div className="controles">
          <a href="/novidades" onClick={e => { guardarOrigem('lista', '/'); ir('/novidades')(e); }}>Ver todas</a>
          {(lado.voltar || lado.avancar) && (
            <>
              <button type="button" className="seta" onClick={() => passo(-1)} disabled={!lado.voltar} aria-label="Novidades anteriores"><ChevronLeft size={20} /></button>
              <button type="button" className="seta" onClick={() => passo(1)} disabled={!lado.avancar} aria-label="Próximas novidades"><ChevronRight size={20} /></button>
            </>
          )}
        </div>
      </div>
      <div ref={trilho} className="inicio-carrossel" tabIndex={0} aria-label="Últimas novidades">
        {NOVIDADES.slice(0, 8).map(n => <Cartao key={n.slug} n={n} de="/" />)}
      </div>
    </section>
  );
}

function Moldura({ me, voltar, children }: { me: Me | null | undefined; voltar: string; children: React.ReactNode }) {
  useEffect(() => { marcarNovidadesVistas(); }, []);
  return (
    <div className="inicio">
      <div className="inicio-caixa"><SiteHeader me={me} voltar={voltar} /></div>
      {children}
      <div className="inicio-caixa"><SiteFooter creditos /></div>
    </div>
  );
}

function Grade({ base = NOVIDADES_SITE }: { base?: string }) {
  return <div className="inicio-novidades-grade">{NOVIDADES.map(n => <Cartao key={n.slug} n={n} de={base} base={base} />)}</div>;
}

/** Conteúdo de uma novidade (sem cabeçalho nem rodapé), usado no site e no hub. */
function Detalhe({ n, i, base = NOVIDADES_SITE }: { n: Novidade; i: number; base?: string }) {
  const mais = NOVIDADES[i - 1], menos = NOVIDADES[i + 1];
  // "Ver todas" a partir daqui: o Voltar da lista leva para onde a pessoa estava antes de abrir esta novidade.
  const verTodas = (e: React.MouseEvent) => {
    if (base === NOVIDADES_SITE) { const de = origemDe('item'); if (de !== NOVIDADES_SITE) guardarOrigem('lista', de); }
    ir(base)(e);
  };
  return (
    <>
      <time dateTime={n.data}>Versão {n.versao} · {dataPorExtenso(n.data)}</time>
      <h1>{n.titulo}</h1>
      <p className="resumo">{n.resumo}</p>
      {n.mudancas.map(m => (
        <section key={m.titulo} className="mudanca">
          {n.mudancas.length > 1 && <h2>{m.titulo}</h2>}
          <div className="inicio-moldura"><CenaNovidade id={m.cena} titulo={`Animação: ${m.titulo}`} className="aspect-video" /></div>
          <div className="corpo">
            {m.texto.map((p, k) => <p key={k}>{p}</p>)}
            {m.itens && <ul>{m.itens.map(it => <li key={it}>{it}</li>)}</ul>}
          </div>
        </section>
      ))}
      <nav className="vizinhas" aria-label="Outras novidades">
        {menos ? <a href={`${base}/${menos.slug}`} onClick={ir(`${base}/${menos.slug}`)}><span>Anterior · {menos.versao}</span>{menos.titulo}</a> : <span />}
        {mais && <a className="prox" href={`${base}/${mais.slug}`} onClick={ir(`${base}/${mais.slug}`)}><span>Mais recente · {mais.versao}</span>{mais.titulo}</a>}
      </nav>
      <p className="todas"><a href={base} onClick={verTodas}>Ver todas as novidades</a></p>
    </>
  );
}

/** Site público (quem não entrou): moldura da página inicial, com o Voltar no topo. */
export function NovidadesPage({ me }: { me: Me | null | undefined }) {
  return (
    <Moldura me={me} voltar={origemDe('lista')}>
      <main className="inicio-caixa pt-4 sm:pt-8">
        <div className="inicio-titulo">
          <span className="inicio-rotulo">Novidades</span>
          <h1 className="text-[clamp(36px,5vw,58px)]">O que mudou por aqui</h1>
        </div>
        <Grade />
      </main>
    </Moldura>
  );
}

export function NovidadePage({ me, slug }: { me: Me | null | undefined; slug: string }) {
  const i = NOVIDADES.findIndex(n => n.slug === slug);
  if (i < 0) return <NovidadesPage me={me} />;
  return (
    <Moldura me={me} voltar={origemDe('item')}>
      <main className="max-w-3xl mx-auto px-4 sm:px-6 pt-4 sm:pt-8 inicio-novidade-pagina"><Detalhe n={NOVIDADES[i]} i={i} /></main>
    </Moldura>
  );
}

/** Dentro do hub (quem entrou): Novidades é uma aba como Mesas e Personagens. slug: uma novidade aberta. */
export function NovidadesNoHub({ slug }: { slug?: string }) {
  useEffect(() => { marcarNovidadesVistas(); }, []);
  const i = slug ? NOVIDADES.findIndex(n => n.slug === slug) : -1;
  if (i >= 0) {
    const voltar = origemDe('item').startsWith(NOVIDADES_HUB) ? NOVIDADES_HUB : origemDe('item');
    return (
      <main className="max-w-3xl mx-auto px-6 py-8 phone:px-4 phone:py-5 inicio-novidade-pagina">
        <a href={voltar} onClick={ir(voltar)} className="hub-voltar"><ArrowLeft size={17} aria-hidden /> Voltar</a>
        <Detalhe n={NOVIDADES[i]} i={i} base={NOVIDADES_HUB} />
      </main>
    );
  }
  return (
    <main className="inicio-caixa py-10 phone:py-5">
      <h1 className="hub-titulo">Novidades</h1>
      <p className="hub-sub">O que mudou no Penumbra a cada atualização.</p>
      <Grade base={NOVIDADES_HUB} />
    </main>
  );
}
