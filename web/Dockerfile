# Sanskrit–Malayalam nighantu: web app + static API + query server in one container.
# Build from the repository root (the build needs ../data):
#   docker build -f web/Dockerfile -t nighantu .
#   docker run -p 8787:8787 nighantu          # UI at http://localhost:8787/ , API at /v1 and /api/v1
FROM node:22-alpine AS build
WORKDIR /repo
COPY data ./data
COPY web ./web
RUN cd web && node build.mjs

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=8787 HOST=0.0.0.0
COPY --from=build /repo/web/dist ./dist
COPY web/server.mjs web/package.json ./
COPY web/src/lib.js ./src/lib.js
USER node
EXPOSE 8787
CMD ["node", "server.mjs"]
