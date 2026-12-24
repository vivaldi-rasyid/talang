# One image, two programs: Talang (server/main.ts) and the pretend payment service (kran/main.ts).
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

FROM node:24-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY shared shared
COPY server server
COPY kran kran
COPY --from=build /app/dist/web dist/web
USER node
EXPOSE 3200
HEALTHCHECK --interval=10s --timeout=3s --start-period=15s CMD wget -qO- "http://127.0.0.1:${PORT}/healthz" || exit 1
CMD ["node", "server/main.ts"]
