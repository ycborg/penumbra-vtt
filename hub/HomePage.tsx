import React, { useEffect, useState } from 'react';
import { DadosVitrine, MesaViva } from '../components/MesaViva';
import { Nome } from '../components/Nome';
import type { Me } from '../lib/api';
import { useTemNovidade } from '../lib/novidades';
import { NovidadesCarrossel } from './Novidades';
import { SiteFooter, SiteHeader, useEntrar } from './SiteChrome';

/**
 * Página inicial (a raiz do site, para todos): topo com a mesa animada, os recursos, como começar e o convite.
 * Os três botões de entrar fazem a mesma coisa (useEntrar): direto para o Discord, ou para as mesas de quem
 * já entrou ("Minhas mesas" / "Abrir minhas mesas").
 */
export function HomePage({ me }: { me: Me | null | undefined }) {
  const entrar = useEntrar(me);
  const novo = useTemNovidade(!!me);
  const textoEntrar = entrar.logado ? 'Abrir minhas mesas' : 'Entrar com Discord';
  const rolar = (id: string) => (e: React.MouseEvent) => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' }); };
  const retrato = (f: string, size: number) => (
    <span className="anel-ouro inline-block shrink-0 rounded-full" style={{ width: size, height: size, padding: size > 32 ? 3 : 2 }}>
      <img src={`/inicio/token-${f}.jpg`} alt="" className="w-full h-full rounded-full object-cover block" />
    </span>
  );

  return (
    <div className="inicio">
      <div className="inicio-topo">
        <div className="inicio-caixa">
          <SiteHeader me={me}>
            <a href="#recursos" onClick={rolar('recursos')}>Recursos</a>
            <a href="#novidades" onClick={rolar('novidades')}><span className="relative">Novidades{novo && <span className="selo-novo"><span className="sr-only"> (há novidades)</span></span>}</span></a>
            <a href="#comecar" onClick={rolar('comecar')}>Como começar</a>
          </SiteHeader>
          <div className="inicio-heroi">
            <div>
              <div className="inicio-rotulo">Mesa virtual de RPG · gratuita</div>
              <h1>A aventura acontece na penumbra</h1>
              <p>Mapa com luz e névoa, dados que rolam na tela e seus personagens indo de mesa em mesa. No computador ou no celular, sem pagar nada.</p>
              <div className="inicio-acoes">
                <a className="inicio-botao" href={entrar.href} onClick={entrar.onClick}>{textoEntrar}</a>
                <a className="inicio-botao vazado" href="#recursos" onClick={rolar('recursos')}>Ver o que dá para fazer</a>
              </div>
            </div>
            <div className="inicio-moldura">
              <MesaViva className="aspect-[62/45]" titulo="Tabuleiro animado: a luz da paladina para nas paredes e um d20 decide o ataque ao Ciclope" />
            </div>
          </div>
        </div>
      </div>

      <div className="inicio-faixa">
        <ul className="inicio-caixa">
          <li>Grátis, sem plano pago</li><li>Nada para instalar</li><li>Entra com Discord</li><li>Funciona no celular</li>
        </ul>
      </div>

      <main className="inicio-caixa">
        <section id="recursos">
          <div className="inicio-titulo">
            <div className="inicio-rotulo">O que tem na mesa</div>
            <h2>Feita para a sessão andar sozinha</h2>
          </div>
          <div className="inicio-cartoes">
            <article>
              <MesaViva cena="visao" className="inicio-cena" titulo="A luz dos personagens parando nas paredes da masmorra" />
              <div className="texto"><h3>Visão e névoa</h3><p>Paredes bloqueiam a luz e cada jogador só vê o que o personagem dele enxerga. O mestre cobre salas inteiras com névoa e revela na hora certa.</p></div>
            </article>
            <article>
              <div className="inicio-cena inicio-dados">
                {/* A mesa dos dados acaba no meio da iniciativa: a maioria para à vista, alguns ainda passam por trás. */}
                <DadosVitrine className="inicio-dados-mesa" />
                <div className="inicio-inic" aria-label="Exemplo de iniciativa">
                  <div className="inicio-rotulo">Iniciativa · rodada 2</div>
                  <div className="l vez"><b>18</b>{retrato('aria', 28)}<Nome texto="Aria" /></div>
                  <div className="l"><b>12</b>{retrato('ogro', 28)}<Nome texto="Ciclope" /></div>
                  <div className="l"><b>7</b>{retrato('borin', 28)}<Nome texto="Borin" /></div>
                </div>
              </div>
              <div className="texto"><h3>Dados 3D e iniciativa</h3><p>Os dados rolam na tela de todo mundo e o resultado vai para o chat. A iniciativa organiza os turnos e avisa de quem é a vez.</p></div>
            </article>
            <article>
              <div className="inicio-cena inicio-viagem" aria-hidden="true">
                <div className="ficha">{retrato('aria', 46)}Seus personagens</div>
                <svg width="56" height="40" viewBox="0 0 70 60"><path d="M4 30 H52 M40 14 58 30 40 46" stroke="#b09a6a" strokeWidth="2" fill="none" /></svg>
                <div className="mesas">
                  <div className="inicio-grade">{retrato('aria', 38)}<Nome texto="A cripta" /></div>
                  <div className="inicio-grade">{retrato('aria', 38)}<Nome texto="O porto" /></div>
                </div>
              </div>
              <div className="texto"><h3>Personagens que viajam</h3><p>Crie o personagem uma vez e leve para qualquer mesa. Subiu de nível numa campanha, ele chega assim na próxima.</p></div>
            </article>
            <article>
              <div className="inicio-cena inicio-celular" aria-hidden="true">
                <div className="aparelho">
                  <Nome texto="Penumbra" className="text-[15px] text-center block" />
                  <div className="inicio-grade flex-1 rounded-md relative"><span className="absolute left-[34px] top-[52px]">{retrato('aria', 38)}</span></div>
                </div>
              </div>
              <div className="texto"><h3>Grátis e no celular</h3><p>Sem assinatura e sem instalar nada. Quem joga pelo celular move o token com o dedo, mede distâncias e rola os dados.</p></div>
            </article>
          </div>
        </section>

        <NovidadesCarrossel />

        <section id="comecar">
          <div className="inicio-titulo"><h2>Como começar</h2></div>
          <ol className="inicio-passos">
            <li><span className="n">I</span><h3>Entre com o Discord</h3><p>Sem cadastro novo nem senha para lembrar.</p></li>
            <li><span className="n">II</span><h3>Crie a mesa</h3><p>Suba o mapa, desenhe as paredes e prepare os inimigos.</p></li>
            <li><span className="n">III</span><h3>Mande o convite</h3><p>Um link no grupo e os amigos entram direto na mesa.</p></li>
          </ol>
        </section>

        <div className="inicio-convite">
          <h2>A próxima sessão pode ser aqui</h2>
          <a className="inicio-botao" href={entrar.href} onClick={entrar.onClick}>{textoEntrar}</a>
        </div>

        <SiteFooter creditos />
      </main>
    </div>
  );
}
