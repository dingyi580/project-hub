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

import collect as cc                      # noqa: E402  Claude Code —— 锁、配置、投递都在它身上，必须有

# 其余各家动态导入：模块文件没铺到（插件的 SCRIPTS 清单漏了、用户删了）时记一笔跳过，
# **不能让整个入口起不来**——顶层 import 崩掉会把四家一起停采，而且静悄悄的，
# 账本只是不再增长，没有任何报错能被看到（2026-09-20 → 11-03 就这么丢了六周）。
OPTIONAL = (
    ("codex", "collect_codex"),
    ("zcode", "collect_zcode"),
    ("kimi-app", "collect_kimi"),
    ("trae", "collect_trae"),
    ("antigravity", "collect_antigravity"),
    ("devin", "collect_devin"),
    ("direct-api", "collect_direct_api"),
    ("codebuddy", "collect_codebuddy"),
    ("qoder", "collect_qoder"),
)


def _load(mod):
    try:
        return __import__(mod), None
    except Exception as e:                # 缺文件、语法错、依赖缺失，一律降级为跳过这一家
        return None, "%s: %s" % (type(e).__name__, str(e)[:160])


def main():
    guard = cc.acquire()
    if guard is None:
        print(json.dumps({"ok": True, "skipped": "另一个采集器正在运行"}, ensure_ascii=False))
        return 0
    started = time.time()
    out = {"ok": True, "collected": {}, "errors": {}}
    try:
        sources = [("claude-code", cc.collect)]
        for key, mod in OPTIONAL:
            m, err = _load(mod)
            if m is None:
                out["collected"][key] = 0
                out["errors"][key] = "未加载 %s（%s）" % (mod, err)
                continue
            sources.append((key, m.collect))
        for key, fn in sources:
            try:
                r = fn()
                out["collected"][key] = r[0] if isinstance(r, tuple) else r
            except Exception as e:         # 一家挂了不能带塌其它几家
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
