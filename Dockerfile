# Stage 1: Build static HTML/PWA bundle
FROM node:24-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci --legacy-peer-deps; else npm install --legacy-peer-deps --no-audit --no-fund; fi

COPY . .
RUN npm run build

# Stage 2: Ultra-lightweight, non-root Nginx runtime (~10-15MB RAM)
FROM nginxinc/nginx-unprivileged:1.27-alpine

COPY deploy/nginx.docker.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 8080

CMD ["nginx", "-g", "daemon off;"]
