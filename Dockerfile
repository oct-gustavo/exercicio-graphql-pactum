FROM node:22-bookworm-slim

WORKDIR /home/node/app
RUN chown node:node /home/node/app
USER node

COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --include=dev --no-audit --no-fund && npm cache clean --force

COPY --chown=node:node test/ ./test/

CMD ["npm", "test"]
