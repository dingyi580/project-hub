FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
# 零运行时依赖：只拷构建产物即可
COPY dist/server.js ./dist/server.js
COPY web/ ./web/
COPY web-variants/ ./web-variants/
COPY package.json ./
EXPOSE 8787
CMD ["node", "dist/server.js"]
