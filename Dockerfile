FROM node:22-alpine

WORKDIR /app

# Salin manifest paket terlebih dahulu agar layer install ter-cache
COPY package*.json ./
RUN npm install --no-audit --no-fund

# Salin seluruh kode aplikasi dan aset offline (public/data, worker MapLibre, server.ts)
COPY . .

# Bangun frontend produksi ke dist/
RUN npm run build

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/v1/health || exit 1

CMD ["npm", "start"]
