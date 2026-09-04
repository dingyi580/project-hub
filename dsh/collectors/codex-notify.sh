#!/bin/sh
# Codex 的 turn 结束回调。Codex 自己调用，不需要任何外部触发、不驻留后台。
# 调用形式：<本脚本> <config.toml 里配置的固定参数...> <事件 JSON>
#
# 顺序：先记账（增量约 0.06s，无感），再把参数原样转发给原来的 notify 目标，
# 转发目标写在同目录的 codex-notify-chain 里；没有该文件就只记账。
DIR=$(cd "$(dirname "$0")" && pwd)

PY=$(command -v python3 2>/dev/null)
[ -z "$PY" ] && [ -x /usr/bin/python3 ] && PY=/usr/bin/python3
if [ -n "$PY" ]; then
  "$PY" "$DIR/collect_codex.py" >/dev/null 2>&1   # 采集
  "$PY" "$DIR/collect.py" --upload >/dev/null 2>&1 # 投递 DSH（config.json 未启用则空转）
fi

CHAIN_FILE="$DIR/codex-notify-chain"
if [ -f "$CHAIN_FILE" ]; then
  CHAIN=$(cat "$CHAIN_FILE")
  if [ -n "$CHAIN" ] && [ -x "$CHAIN" ]; then
    exec "$CHAIN" "$@"
  fi
fi
exit 0
