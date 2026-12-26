# Site do Penumbra (React + Vite) servido por um Caddy pequeno. Build a partir da RAIZ do repositório:
#   docker build -f deploy/site.Dockerfile -t penumbra-site .
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM caddy:2-alpine
COPY deploy/site.Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist /srv
