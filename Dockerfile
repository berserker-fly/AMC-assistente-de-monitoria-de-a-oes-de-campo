# Servidor A.M.C para nuvem/VPS. Os dados ficam no volume /dados.
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=8787 HOST=0.0.0.0 AMC_DATA_DIR=/dados
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY index.html manifest.webmanifest sw.js ./
COPY css ./css
COPY js ./js
COPY vendor ./vendor
COPY icons ./icons
COPY data ./data
COPY server ./server
RUN mkdir -p /dados && chown node:node /dados
USER node
VOLUME ["/dados"]
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:8787/api/health || exit 1
CMD ["node", "server/server.js"]
