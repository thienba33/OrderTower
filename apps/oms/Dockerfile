# SPDX-License-Identifier: Apache-2.0
# Build context là repo root vì OMS UI tái dùng page/component apps/web.
FROM node:22-bookworm-slim AS build
WORKDIR /repo
COPY apps/oms/package.json apps/oms/package-lock.json ./apps/oms/
RUN cd apps/oms && npm ci
COPY apps/oms ./apps/oms
COPY apps/web ./apps/web
RUN ln -s ../oms/node_modules apps/web/node_modules
ENV OMS_ONLY=1
ENV NEXT_PUBLIC_OMS_ONLY=1
RUN cd apps/oms && npm run build

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0
ENV PORT=3007
COPY --from=build /repo/apps/oms/.next/standalone ./
COPY --from=build /repo/apps/oms/.next/static ./.next/static
COPY --from=build /repo/apps/oms/public ./public
USER node
EXPOSE 3007
CMD ["node", "server.js"]
