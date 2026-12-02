# SPDX-License-Identifier: Apache-2.0
# Build context là repo root vì workspace tái dùng page/component apps/web.
FROM node:22-alpine AS build
WORKDIR /repo
COPY apps/workspace/package.json apps/workspace/package-lock.json ./apps/workspace/
RUN cd apps/workspace && npm ci
COPY apps/workspace ./apps/workspace
COPY apps/web ./apps/web
# File apps/web được compile từ workspace; symlink để TS/webpack tìm thấy
# dependency trong apps/workspace/node_modules mà không cài lặp.
RUN ln -s ../workspace/node_modules apps/web/node_modules
ENV WORKSPACE_ONLY=1
ENV NEXT_PUBLIC_WORKSPACE_ONLY=1
RUN cd apps/workspace && npm run build

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0
ENV PORT=3006
COPY --from=build /repo/apps/workspace/.next/standalone ./
COPY --from=build /repo/apps/workspace/.next/static ./.next/static
COPY --from=build /repo/apps/workspace/public ./public
USER node
EXPOSE 3006
CMD ["node", "server.js"]
