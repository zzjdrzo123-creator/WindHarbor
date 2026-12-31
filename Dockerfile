FROM node:24-bookworm-slim
WORKDIR /opt/windharbor
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8787 ROOM_DB=/var/lib/windharbor/rooms.sqlite
RUN mkdir -p /var/lib/windharbor && chown node:node /var/lib/windharbor
COPY index.html *.js *.css ./
COPY server/ ./server/
COPY drizzle/ ./drizzle/
COPY assets/ ./assets/
USER node
EXPOSE 8787
CMD ["node", "server/local.mjs"]
