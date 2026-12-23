# StudySpace backend (NestJS). Build context: backend/
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
# --legacy-peer-deps: lock file có optional peer gcp-metadata@^7 (mongodb) lệch với gcp-metadata@9
# (google-auth-library); npm 10.9.9 trong image báo thiếu gói nếu không bỏ qua peer.
RUN npm ci --legacy-peer-deps
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev --legacy-peer-deps

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
# Logo dùng trong email (GET /api/v1/mail-assets/:file).
COPY assets ./assets
RUN mkdir -p /app/.uploads && chown -R node:node /app/.uploads
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
