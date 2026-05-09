FROM node:20-bookworm-slim

WORKDIR /app

COPY package*.json ./
COPY server/package*.json ./server/
COPY client/package*.json ./client/

RUN npm install && npm install --prefix server && npm install --prefix client

COPY . .

RUN npm run build --prefix client

EXPOSE 3000

CMD ["npm", "run", "start", "--prefix", "server"]
