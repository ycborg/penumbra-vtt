# Penumbra VTT

Mesa virtual (VTT) gratuita para RPG de mesa, focada em D&D 5e e feita para jogar com os amigos.

![Prévia do Penumbra VTT](public/previa.jpg)

- Hub de mesas, com convite por link e senha opcional
- Mapa com grade, tokens e medidas
- Iluminação dinâmica, com paredes que bloqueiam a visão
- Fichas de personagem
- Dados em 3D
- Combate por iniciativa

## Jogar

Entre em **[penumbra-vtt.duckdns.org](https://penumbra-vtt.duckdns.org)** com a sua conta do Discord, crie uma mesa
e mande o link de convite para o grupo. É de graça e não precisa instalar nada.

## Tecnologias

React 18, TypeScript, Vite, Tailwind e Three.js no site. Express 5, Prisma, Postgres e WebSocket na API.

## Estrutura

- Raiz: o site.
  - `hub/`: página inicial, login, hub de mesas, convite e abertura da mesa.
  - `App.tsx` e `components/`: a mesa (mapa, ficha, dados, combate).
  - `lib/`: chamadas à API, imagens, formato da mesa, rotas, novidades.
- `server/`: a API. Contas pelo Discord, mesas, convites, uploads e tempo real.
- `deploy/`: arquivos Docker usados para publicar.

## Para desenvolvedores

Rodar o projeto no seu computador serve para mexer no código e testar mudanças antes de enviar uma sugestão.
Para jogar com o seu grupo, use o site.

Você precisa de Node.js 20+ e Docker (ou um Postgres 17 seu).

1. Suba o banco:

   ```bash
   docker run -d --name penumbra-db -e POSTGRES_USER=penumbra_app -e POSTGRES_PASSWORD=SENHA -e POSTGRES_DB=penumbra -p 127.0.0.1:5435:5432 postgres:17-alpine
   ```

2. Instale e configure a API. O `.env.example` já aponta para esse banco; troque `DEV_LOGIN` para `true` no `.env`:

   ```bash
   cd server
   npm install
   cp .env.example .env
   npx prisma generate
   npm run db:deploy
   npm run dev
   ```

3. Em outro terminal, na raiz, ligue o site e abra http://localhost:3000:

   ```bash
   npm install
   npm run dev
   ```

Com `DEV_LOGIN=true`, a tela de login mostra "Conta de teste", que dispensa o Discord no ambiente de desenvolvimento.
Para simular vários jogadores, entre com contas de teste diferentes em navegadores diferentes.

`npm run tunnel` é opcional: abre um túnel SSH quando o banco fica em um servidor remoto (`TUNNEL_HOST`).

### Testar o login com Discord

No site publicado, o login com Discord é obrigatório. No seu computador, a conta de teste o substitui; só siga
estes passos se for mexer no próprio login:

1. Em https://discord.com/developers/applications crie um aplicativo.
2. Em **OAuth2**, adicione o redirect `http://localhost:3000/api/auth/discord/callback`.
3. Copie o **Client ID** e o **Client Secret** para `DISCORD_CLIENT_ID` e `DISCORD_CLIENT_SECRET`
   no `server/.env` e reinicie a API.

## Contribuir

Sugestões são bem-vindas! Para erros e ideias, abra uma [issue](https://github.com/ycborg/penumbra-vtt/issues).
Para código, veja o [CONTRIBUTING.md](CONTRIBUTING.md).

## Licença

[PolyForm Noncommercial 1.0.0](LICENSE.md). Em resumo (vale o texto da licença):

- Pode usar, estudar, modificar e compartilhar, desde que **sem fins comerciais**.
- Quem compartilhar uma cópia ou versão modificada precisa manter a licença e o aviso de autoria.
- O nome "Penumbra VTT", o logo e a assinatura "ycborg" identificam este projeto e não fazem parte da licença: versões derivadas devem usar outro nome e não podem se apresentar como o projeto original.

Os sons gravados do site são de terceiros e não acompanham o repositório; sem eles, o site usa sons
sintetizados. Os créditos estão em [public/sons/CREDITOS.txt](public/sons/CREDITOS.txt).
Os retratos da página inicial são recortes de pinturas em domínio público (Millais, Burne-Jones e Redon).
