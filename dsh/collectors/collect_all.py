#!/usr/bin/env python3
"""各家采集器的统一入口。

Claude Code 的 hook、Codex 的 notify、DSH 插件的定时器都调这一个，
省得每加一家就要去改三处触发配置。锁只在这里拿一次，各家的 collect()
直接调函数而不是起子进程——并发触发时后来者拿不到锁就干脆退出。

某一家没装（没有 ~/.codex、没有 ZCode 的 sqlite、没有 Kimi 桌面端）就跳过它，不算失败。
"""
import json
import os
import sys
import time

DIR = os.path.dirname(os.path.abspath(__file__))
if DIR not in sys.path:
    sys.path.insert(0, DIR)

import collect as cc                      # noqa: E402  Claude Code
import collect_codex as cx                # noqa: E402  Codex
import collect_zcode as zc                # noqa: E402  ZCode
import collect_kimi as km                 # noqa: E402  Kimi 桌面 App
import collect_trae as tr                 # noqa: E402  TRAE SOLO CN


def main():
    guard = cc.acquire()
    if guard is None:
        print(json.dumps({"ok": True, "skipped": "另一个采集器正在运行"}, ensure_ascii=False))
        return 0
    started = time.time()
    out = {"ok": True, "collected": {}, "errors": {}}
    try:
        for key, fn in (("claude-code", cc.collect), ("codex", cx.collect),
                        ("zcode", zc.collect), ("kimi-app", km.collect),
                        ("trae-solo", tr.collect)):
            try:
                r = fn()
                out["collected"][key] = r[0] if isinstance(r, tuple) else r
            except Exception as e:         # 一家挂了不能带塌另外两家
                out["collected"][key] = 0
                out["errors"][key] = str(e)[:200]
        try:
            if cc.load_json(cc.CONFIG, {}).get("enabled"):
                n, msg = cc.upload()
                out["uploaded"] = n
                out["uploadMessage"] = msg
            else:
                out["uploaded"] = 0
                out["uploadMessage"] = "投递未启用"
        except Exception as e:
            out["uploaded"] = 0
            out["errors"]["upload"] = str(e)[:200]
    finally:
        guard.close()
    out["elapsedMs"] = int((time.time() - started) * 1000)
    print(json.dumps(out, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
