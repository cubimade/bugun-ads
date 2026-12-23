FROM oven/bun:1-alpine
WORKDIR /app
COPY server.ts ./
COPY public ./public
ENV DATA_DIR=/data
CMD ["bun", "server.ts"]
