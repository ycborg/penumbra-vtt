# API do Penumbra. Build a partir da pasta server/:
#   docker build -t penumbra-api server
FROM node:22-slim

# O Prisma precisa do OpenSSL para falar com o Postgres
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*

WORKDIR /app/server
COPY package.json package-lock.json ./
RUN npm ci

COPY prisma ./prisma
RUN npx prisma generate

COPY tsconfig.json ./
COPY src ./src

ENV NODE_ENV=production \
    API_HOST=0.0.0.0 \
    API_PORT=3333 \
    TZ=America/Sao_Paulo

# Imagens enviadas (monte um volume aqui para não perdê-las)
RUN mkdir -p uploads && chown node:node uploads
USER node

EXPOSE 3333
# Aplica migrações pendentes e sobe a API. "exec" deixa o Node ser o processo principal: assim o
# SIGTERM do "docker compose down/up" chega nele e as mesas abertas são gravadas antes de sair.
CMD ["sh", "-c", "npx prisma migrate deploy && exec node --import tsx src/index.ts"]
