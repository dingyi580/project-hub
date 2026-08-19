#!/bin/bash
# Host-only build. 客户端 UI 已并入 @dsh-external/dsh-project-hub 的档案馆面板（左栏「典藏计量司」），
# 本包只提供 /usage-analytics HTTP API，不注册任何 slot。
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
mkdir -p lib
cp src/index.js lib/index.js
node --check lib/index.js
printf '%s\n' '=== usage-analytics host build complete (client 由 project-hub 提供) ==='
