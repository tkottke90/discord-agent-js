FROM node:22-slim

ENV NODE_ENV=production

WORKDIR /app

COPY ./package*.json ./
RUN npm ci

COPY README.md /app/dist
COPY ./dist /app/dist

RUN mkdir -p /app/dist/config
RUN mkdir -p /app/dist/statecharts

CMD ["node", "dist/index.js"]