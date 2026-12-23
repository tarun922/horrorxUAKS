FROM node:22-alpine
WORKDIR /app
COPY package.json pnpm-lock.yaml* ./
RUN corepack enable && pnpm install --prod --frozen-lockfile || npm install --omit=dev
COPY . .
# inside a container UAKS must listen on all interfaces; docker-compose.yml only publishes it on this computer
ENV UAKS_HOST=0.0.0.0 UAKS_DATA_DIR=/data
RUN mkdir -p /data && chown node:node /data
VOLUME /data
EXPOSE 8787
USER node
CMD ["node", "bin/uaks.js", "start"]
