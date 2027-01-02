FROM node:20-slim

WORKDIR /app

COPY package*.json ./
COPY apps/api/package*.json ./apps/api/
COPY apps/web/package*.json ./apps/web/

RUN npm ci

COPY apps/api ./apps/api

RUN npm run build -w @lab/api

ENV NODE_ENV=production

EXPOSE 8080

CMD ["npm", "run", "start", "-w", "@lab/api"]
