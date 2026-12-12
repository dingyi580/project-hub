FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
# 零运行时依赖：只拷构建产物即可
COPY dist/server.js ./dist/server.js
COPY web/ ./web/
# 服务端按 web-variants/<id>/index.html 挂载各款 UI（见 server/index.ts），
# 仓库里 variants/<id>/web/ 就是每款的构建产物，按服务端的目录约定归位
COPY variants/ui-stellar/web/ ./web-variants/ui-stellar/
COPY package.json ./
EXPOSE 8787
CMD ["node", "dist/server.js"]
