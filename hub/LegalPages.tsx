import React from 'react';
import type { Me } from '../lib/api';
import { navigate } from '../lib/router';
import { SiteFooter, SiteHeader } from './SiteChrome';

/**
 * Termos de uso e política de privacidade: páginas públicas (abrem sem login), exigidas pelo app do
 * Discord. O texto descreve o que o servidor faz de verdade; se o código mudar o que guardamos
 * (novo dado, novo serviço de terceiros), atualize aqui e a data.
 */
const ATUALIZADO = '7 de dezembro de 2026';
/** Usuário do Discord de quem mantém o site (contato para dúvidas e pedidos da LGPD). */
const CONTATO_DISCORD = 'ycborg';

const go = (to: string) => (e: React.MouseEvent) => { e.preventDefault(); navigate(to); };

function LegalLayout({ me, title, other, children }: { me: Me | null | undefined; title: string; other: { href: string; label: string }; children: React.ReactNode }) {
  return (
    // Mesma moldura da página inicial (cabeçalho e rodapé); rola dentro de .inicio porque o body não rola.
    <div className="inicio">
      <div className="inicio-caixa">
        <SiteHeader me={me} voltar="/">
          <a href={other.href} onClick={go(other.href)}>{other.label}</a>
        </SiteHeader>
      </div>
      <main className="max-w-2xl mx-auto px-4 sm:px-6 pt-4 sm:pt-8 text-gray-300">
        <h1 className="text-4xl sm:text-5xl">{title}</h1>
        <p className="text-sm text-gray-500 mt-3">Atualizado em {ATUALIZADO}.</p>
        <div className="mt-8 space-y-8 leading-relaxed text-[17px]">{children}</div>
        <p className="mt-12 text-[16px] text-gray-400">Dúvidas ou pedidos: fale com <strong className="text-gray-200 font-normal">{CONTATO_DISCORD}</strong> no Discord.</p>
      </main>
      <div className="inicio-caixa"><SiteFooter atual={other.href === '/termos' ? '/privacidade' : '/termos'} /></div>
    </div>
  );
}

function Secao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="text-[28px] mb-3">{titulo}</h2>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

const Lista = ({ children }: { children: React.ReactNode }) => <ul className="list-disc pl-5 space-y-1.5 marker:text-fantasy-accent">{children}</ul>;

export function PrivacyPage({ me }: { me: Me | null | undefined }) {
  return (
    <LegalLayout me={me} title="Política de privacidade" other={{ href: '/termos', label: 'Termos de uso' }}>
      <p>
        O Penumbra é uma mesa virtual gratuita para jogar RPG com amigos, mantida como projeto pessoal, sem
        anúncios e sem fins lucrativos. Esta página explica quais dados guardamos, para quê e o que você pode
        pedir sobre eles, de acordo com a Lei Geral de Proteção de Dados (LGPD, Lei 13.709/2018).
      </p>

      <Secao titulo="O que recebemos do Discord">
        <p>
          A entrada no site é feita pelo Discord, com a permissão mais básica que ele oferece ("identify"). Com ela
          recebemos só:
        </p>
        <Lista>
          <li>o número de identificação da sua conta do Discord;</li>
          <li>seu nome de exibição;</li>
          <li>sua foto de perfil.</li>
        </Lista>
        <p>
          Não recebemos seu e-mail, sua senha, seus servidores, seus amigos nem suas mensagens do Discord. Depois de
          confirmar quem você é, descartamos a autorização do Discord; ela não fica guardada.
        </p>
      </Secao>

      <Secao titulo="O que você cria no site">
        <Lista>
          <li>mesas, mapas, paredes, áreas desenhadas e marcadores;</li>
          <li>fichas de personagem;</li>
          <li>imagens que você envia (fotos de perfil, retratos, mapas e capas);</li>
          <li>mensagens e rolagens de dados no chat das mesas;</li>
          <li>o apelido que você usa em cada mesa e as alterações que fizer no seu perfil.</li>
        </Lista>
        <p>Senhas de mesa são guardadas de forma cifrada (hash): nem nós conseguimos lê-las.</p>
      </Secao>

      <Secao titulo="Dados técnicos e cookies">
        <Lista>
          <li>
            <strong className="text-gray-200">Cookie de sessão</strong>: mantém você conectado por até 30 dias. Ao sair
            da conta, a sessão é apagada.
          </li>
          <li>
            <strong className="text-gray-200">Cookie do login</strong>: existe só durante os 10 minutos da ida ao
            Discord e protege o login contra fraude.
          </li>
          <li>
            <strong className="text-gray-200">Endereço IP</strong>: usado só na memória do servidor, para limitar
            tentativas repetidas (proteção contra abuso). Não é gravado no banco de dados.
          </li>
        </Lista>
        <p>Não usamos cookies de publicidade, ferramentas de análise de audiência nem rastreadores.</p>
      </Secao>

      <Secao titulo="Para que usamos">
        <p>
          Só para o site funcionar: identificar você, mostrar seu nome e sua foto nas mesas, guardar o que você criou
          e proteger o serviço contra abuso. Não vendemos, não alugamos e não compartilhamos seus dados para
          publicidade.
        </p>
      </Secao>

      <Secao titulo="Quem vê o quê">
        <Lista>
          <li>
            Quem está nas mesmas mesas que você vê seu nome, sua foto, suas mensagens e rolagens públicas e os
            personagens que você colocar na mesa.
          </li>
          <li>O mestre de uma mesa vê tudo o que acontece nela.</li>
          <li>Os personagens guardados na sua aba Personagens só aparecem para os outros se você levá-los a uma mesa.</li>
          <li>
            O responsável pelo Penumbra tem acesso técnico ao banco de dados e só o consulta para manter o serviço,
            resolver problemas ou atender a pedidos seus.
          </li>
        </Lista>
      </Secao>

      <Secao titulo="Serviços de terceiros">
        <Lista>
          <li><strong className="text-gray-200">Discord</strong>: faz o login; as fotos de perfil vindas de lá são carregadas dos servidores do Discord.</li>
          <li><strong className="text-gray-200">Google Fonts</strong>: fornece as fontes do site; seu navegador as baixa dos servidores do Google.</li>
          <li><strong className="text-gray-200">Oracle Cloud</strong>: hospeda o servidor e o banco de dados.</li>
        </Lista>
        <p>Cada um desses serviços tem a própria política de privacidade.</p>
      </Secao>

      <Secao titulo="Por quanto tempo guardamos">
        <p>
          Enquanto sua conta existir. Apagar uma mesa apaga tudo o que estava nela. Ao pedir a exclusão da conta,
          apagamos seu perfil, suas sessões, seus personagens e as mesas que você mestra. Mensagens que você
          escreveu no chat de mesas de outras pessoas podem continuar no histórico dessas mesas, com o nome que
          aparecia na época.
        </p>
      </Secao>

      <Secao titulo="Seus direitos">
        <p>Pela LGPD, você pode a qualquer momento:</p>
        <Lista>
          <li>saber quais dados seus temos e receber uma cópia deles;</li>
          <li>corrigir seu nome e sua foto (na página Seu perfil);</li>
          <li>pedir a exclusão da sua conta e dos seus dados;</li>
          <li>
            tirar o acesso do Penumbra à sua conta do Discord, em Configurações do Discord → Aplicativos autorizados.
          </li>
        </Lista>
        <p>Para os pedidos que não dá para fazer direto no site, use o contato no fim desta página.</p>
      </Secao>

      <Secao titulo="Segurança">
        <p>
          O site usa conexão cifrada (HTTPS), o cookie de sessão não pode ser lido por scripts da página e não
          guardamos senhas de contas. Nenhum sistema é infalível; se percebermos um incidente que afete seus dados,
          avisaremos.
        </p>
      </Secao>

      <Secao titulo="Idade mínima">
        <p>É preciso ter a idade mínima exigida pelo Discord no seu país para criar uma conta.</p>
      </Secao>

      <Secao titulo="Mudanças">
        <p>
          Se esta política mudar, a data no topo será atualizada. Mudanças importantes serão avisadas no próprio
          site.
        </p>
      </Secao>
    </LegalLayout>
  );
}

export function TermsPage({ me }: { me: Me | null | undefined }) {
  return (
    <LegalLayout me={me} title="Termos de uso" other={{ href: '/privacidade', label: 'Política de privacidade' }}>
      <p>
        Ao entrar no Penumbra você concorda com estes termos. Eles são curtos porque o serviço é simples: uma mesa
        virtual gratuita para jogar RPG com amigos.
      </p>

      <Secao titulo="O serviço">
        <Lista>
          <li>O Penumbra é gratuito, mantido como projeto pessoal e oferecido "como está".</li>
          <li>
            Pode ficar fora do ar, mudar ou ser encerrado. Fazemos o possível para não perder nada, mas não há
            garantia: guarde cópias do que for importante (a mesa e as fichas podem ser exportadas em arquivo).
          </li>
          <li>Para entrar é preciso uma conta do Discord, e você também precisa seguir os termos do Discord.</li>
        </Lista>
      </Secao>

      <Secao titulo="Sua conta">
        <p>
          Você é responsável pelo que é feito com a sua conta. Se achar que alguém entrou nela, saia da conta e tire o
          acesso do Penumbra nas configurações do Discord.
        </p>
      </Secao>

      <Secao titulo="O que não é permitido">
        <Lista>
          <li>enviar conteúdo ilegal, incluindo qualquer conteúdo sexual envolvendo menores;</li>
          <li>enviar imagens ou textos de outras pessoas sem ter o direito de usá-los;</li>
          <li>assediar, ameaçar ou espalhar ódio contra outros jogadores;</li>
          <li>tentar invadir o site, acessar mesas ou contas de outras pessoas ou burlar os limites do sistema;</li>
          <li>sobrecarregar o serviço de propósito ou usar o site para guardar arquivos que não são do jogo.</li>
        </Lista>
      </Secao>

      <Secao titulo="Seu conteúdo">
        <p>
          O que você cria (fichas, mapas, textos, imagens) continua sendo seu. Você nos autoriza apenas a guardar esse
          conteúdo e mostrá-lo às pessoas das mesas em que você o usar, que é o necessário para o site funcionar.
        </p>
        <p>
          O mestre de cada mesa decide quem entra nela e o que acontece ali, e responde pelo conteúdo que coloca
          na mesa.
        </p>
      </Secao>

      <Secao titulo="Limites">
        <p>
          Para manter o serviço gratuito, há limites de uso, como a quantidade de imagens enviadas por dia. Eles podem
          mudar conforme a necessidade.
        </p>
      </Secao>

      <Secao titulo="Remoção de conteúdo e contas">
        <p>
          Podemos remover conteúdo ou suspender contas que violem estes termos ou a lei, de preferência avisando
          antes, quando possível.
        </p>
      </Secao>

      <Secao titulo="Responsabilidade">
        <p>
          Na medida permitida pela lei, não nos responsabilizamos por perdas causadas por indisponibilidade, falhas
          ou perda de dados do serviço, nem pelo conteúdo que os usuários colocam nas mesas.
        </p>
      </Secao>

      <Secao titulo="Lei aplicável e mudanças">
        <p>
          Estes termos seguem a lei brasileira. Se mudarem, a data no topo será atualizada. Mudanças importantes serão
          avisadas no próprio site. O tratamento dos seus dados está na{' '}
          <a href="/privacidade" onClick={go('/privacidade')} className="text-fantasy-accent hover:underline">política de privacidade</a>.
        </p>
      </Secao>
    </LegalLayout>
  );
}
