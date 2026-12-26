import React, { useCallback, useEffect, useState } from 'react';
import App from '../App';
import { api, ApiError, Me, memberName, setDevActAs, TableDetail } from '../lib/api';
import { normalizeTableState, TableState } from '../lib/campaign';
import { navigate, usePath } from '../lib/router';
import { Hub } from './Hub';
import { HubShell } from './HubShell';
import { ProfilePage } from './ProfilePage';
import { CharactersPage } from './CharactersPage';
import { JoinPage } from './JoinPage';
import { HomePage } from './HomePage';
import { NovidadePage, NovidadesNoHub, NovidadesPage } from './Novidades';
import { LoginScreen } from './LoginScreen';
import { CarregandoTela } from '../components/Carregando';
import { PrivacyPage, TermsPage } from './LegalPages';
import { btn, errorMessage } from './ui';

/** Abre uma mesa: busca os dados e o mapa no servidor e entrega para o App (a tela da mesa). */
/**
 * MODO DE TESTE (só com DEV_LOGIN ligado, nunca em produção): o mestre pode ver a própria mesa
 * "como" um dos jogadores, sem trocar de conta. A mesa continua a mesma na memória, então dá para
 * desenhar paredes como mestre e na hora ver o que cada jogador enxerga.
 */
function ViewAsBar({ members, viewAs, onChange }: { members: TableDetail['members']; viewAs: string; onChange: (v: string) => void }) {
  const players = members.filter(m => m.role === 'PLAYER');
  return (
    <div className="fixed bottom-[58px] md:bottom-3 left-1/2 -translate-x-1/2 z-[200] flex items-center gap-2 pl-3 pr-1.5 py-1.5 rounded-full border border-dashed border-amber-500/60 bg-black/80 backdrop-blur shadow-[0_8px_24px_rgba(0,0,0,0.8)] text-[11px]">
      <span className="font-bold uppercase tracking-wider text-amber-400/90">Teste</span>
      <span className="text-gray-400">ver como</span>
      <select
        value={viewAs}
        onChange={e => onChange(e.target.value)}
        className="bg-fantasy-800 border border-fantasy-600 rounded-full px-2 py-0.5 text-gray-100 outline-none focus:border-amber-500"
      >
        <option value="me">Mestre (você)</option>
        {players.map(p => <option key={p.id} value={p.id}>{memberName(p)}</option>)}
      </select>
    </div>
  );
}

function TablePage({ id, me }: { id: string; me: Me }) {
  const [data, setData] = useState<{ table: TableDetail; state: TableState } | null>(null);
  const [error, setError] = useState('');
  const [devLogin, setDevLogin] = useState(false);
  const viewKey = `penumbra:ver-como:${id}`;
  const [viewAs, setViewAsState] = useState(() => sessionStorage.getItem(viewKey) ?? 'me');
  const setViewAs = (v: string) => { setViewAsState(v); sessionStorage.setItem(viewKey, v); };

  useEffect(() => {
    api<{ devLogin: boolean }>('/auth/config').then(c => setDevLogin(c.devLogin)).catch(() => {});
    return () => setDevActAs(null);
  }, []);

  useEffect(() => {
    setData(null);
    setError('');
    Promise.all([api<TableDetail>(`/tables/${id}`, { asSelf: true }), api<unknown>(`/tables/${id}/state`, { asSelf: true })])
      .then(([table, raw]) => {
        const state = normalizeTableState(raw);
        if (!state) throw new Error('Os dados desta mesa estão corrompidos.');
        setData({ table, state });
      })
      .catch(err => setError(errorMessage(err)));
  }, [id]);

  if (error) {
    return (
      <div className="h-dvh flex flex-col items-center justify-center gap-4 bg-fantasy-900 text-center p-6">
        <p className="font-rpg text-gray-300">{error}</p>
        <button className={btn.ghost} onClick={() => navigate('/mesas')}>Voltar para suas mesas</button>
      </div>
    );
  }
  // Carregando: o nome e o D20 rolando sobre a luz (só aparecem se demorar mais que um instante).
  if (!data) return <CarregandoTela />;

  const realGM = data.table.role === 'GM';
  const testing = devLogin && realGM && viewAs !== 'me' && data.table.members.some(m => m.id === viewAs);
  // Modo de teste: chamadas da mesa (ficha, trazer personagem) vão como o jogador escolhido.
  setDevActAs(testing ? viewAs : null);

  return (
    <>
    {devLogin && realGM && <ViewAsBar members={data.table.members} viewAs={testing ? viewAs : 'me'} onChange={setViewAs} />}
    <App
      key={id}
      tableId={id}
      userId={testing ? viewAs : me.id}
      tableName={data.table.name}
      isGM={realGM && !testing}
      visionEnabled={data.table.visionEnabled}
      members={data.table.members}
      onNicknameChange={(memberId, nickname) => setData(d => d && { ...d, table: { ...d.table, members: d.table.members.map(m => (m.id === memberId ? { ...m, nickname } : m)) } })}
      onMembersChanged={() => {
        api<TableDetail>(`/tables/${id}`, { asSelf: true })
          .then(t => setData(d => d && { ...d, table: { ...d.table, members: t.members } }))
          .catch(() => {});
      }}
      initialState={data.state}
      onExit={() => navigate('/mesas')}
    />
    </>
  );
}

export function Root() {
  const path = usePath();
  // undefined = ainda verificando; null = não logado
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [fatal, setFatal] = useState('');

  const loadMe = useCallback(() => {
    api<Me>('/auth/me')
      .then(setMe)
      .catch(err => {
        if (err instanceof ApiError && err.status === 401) setMe(null);
        else setFatal('Não foi possível falar com o servidor. Ele está ligado?');
      });
  }, []);
  useEffect(loadMe, [loadMe]);

  // Páginas públicas: abrem sem login (o Discord e quem ainda não entrou precisam ler). A raiz é a página
  // inicial para todos; quem já entrou tem as mesas em /mesas (o cabeçalho troca "Entrar" por "Minhas mesas").
  if (path === '/termos') return <TermsPage me={me} />;
  if (path === '/privacidade') return <PrivacyPage me={me} />;
  // Quem sai da conta (ou apaga a conta) volta para a página inicial, não para a tela de entrada.
  const sair = () => { navigate('/', true); setMe(null); };
  // Novidades: para quem entrou é uma aba do hub; para quem não entrou, página pública do site.
  // Novidades: /novidades é a do site (para todos, vinda da página inicial); /hub/novidades é a aba do hub.
  const novidade = /^\/novidades(?:\/([\w-]+))?\/?$/.exec(path);
  if (novidade) return novidade[1] ? <NovidadePage key={novidade[1]} me={me} slug={novidade[1]} /> : <NovidadesPage me={me} />;
  const novidadeHub = /^\/hub\/novidades(?:\/([\w-]+))?\/?$/.exec(path);
  if (novidadeHub) {
    const slug = novidadeHub[1];
    if (fatal) return <div className="h-dvh flex items-center justify-center bg-fantasy-900 text-sm text-gray-400">{fatal}</div>;
    if (me === undefined) return <CarregandoTela />;
    if (me === null) { navigate(slug ? `/novidades/${slug}` : '/novidades', true); return null; }
    return <HubShell me={me} onLogout={sair}><NovidadesNoHub key={slug ?? 'lista'} slug={slug} /></HubShell>;
  }
  if (path === '/' && !window.location.search.includes('erro=')) return <HomePage me={me} />;
  if (fatal) return <div className="h-dvh flex items-center justify-center bg-fantasy-900 text-sm text-gray-400">{fatal}</div>;
  if (me === undefined) return <CarregandoTela />;
  if (me === null) {
    // /entrar, convites e mesas abertos sem login (e erros do Discord) pedem a entrada; depois volta para onde ia.
    const next = path === '/entrar' || path === '/' ? '/mesas' : path;
    return <LoginScreen next={next} onLoggedIn={() => { if (path === '/entrar' || path === '/') navigate('/mesas', true); loadMe(); }} />;
  }

  const table = /^\/mesa\/([0-9a-f-]{36})\/?$/.exec(path);
  if (table) return <TablePage id={table[1]} me={me} />;
  const invite = /^\/convite\/([\w-]{8,64})\/?$/.exec(path);
  if (invite) return <HubShell me={me} onLogout={sair}><JoinPage code={invite[1]} me={me} /></HubShell>;
  if (path === '/perfil') return <HubShell me={me} onLogout={sair}><ProfilePage me={me} onSaved={setMe} onGone={sair} /></HubShell>;
  if (path === '/personagens') return <HubShell me={me} onLogout={sair}><CharactersPage /></HubShell>;
  if (path !== '/mesas') navigate('/mesas', true);
  return <Hub me={me} onLogout={sair} />;
}
