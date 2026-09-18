#!/usr/bin/env python3
"""TRAE SOLO CN 用量采集器 —— 扫应用日志里的 SoloLiteApiObservability 观测行。

Trae Solo 的模型调用都发生在云端（api.trae.cn），本地智能体库还是 SQLCipher
加密的，拿不到逐次 token 数；但每次 chat.sendMessage 在 renderer.log 里留有
结构化观测行（时间、成败、耗时）。本采集器如实落这些：
调用数/时间/耗时/成败是真的，token 记 0（未知），成本页会显示「未计价」。

与其它采集器共用同一套约定：写 OUT_DIR/events.jsonl，用 seen.txt 去重，
共用 .lock 互斥；投递交给 collect.py --upload 统一做，这里不碰网络。
"""
import glob
import hashlib
import json
import os
import re
import sys
from datetime import datetime, timezone

HOME     = os.path.expanduser("~")
LOG_ROOT = os.path.join(HOME, "Library", "Application Support", "TRAE SOLO CN", "logs")
OUT_DIR  = os.environ.get("CLAUDE_USAGE_DIR") or os.path.join(HOME, ".claude-usage")
EVENTS   = os.path.join(OUT_DIR, "events.jsonl")
STATE    = os.path.join(OUT_DIR, "state.json")
SEEN     = os.path.join(OUT_DIR, "seen.txt")

VENDOR = "trae-solo"
SOURCE = "trae-solo-log"
ID_PREFIX = "trae:"

# 观测行形如：
#   2026-09-15T13:30:11.232+08:00 [info]  [SoloLiteApiObservability] {"route":"chat.sendMessage",...}
LINE_RE = re.compile(
    r"^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}[+-]\d{2}:\d{2}).*?\[SoloLiteApiObservability\]\s*(\{.*\})\s*$"
)
# 只把「用户发消息触发一次智能体回合」记为一次调用；路由清单之外的
# （列表查询、会话提交、沙箱唤醒等）都不是模型调用，不记。
CALL_ROUTES = {"chat.sendMessage"}

try:
    import fcntl
    def _try_lock(fh):
        try:
            fcntl.flock(fh.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
            return True
        except OSError:
            return False
except ImportError:                       # Windows
    import msvcrt
    def _try_lock(fh):
        try:
            msvcrt.locking(fh.fileno(), msvcrt.LK_NBLCK, 1)
            return True
        except OSError:
            return False


def acquire():
    os.makedirs(OUT_DIR, exist_ok=True)
    fh = open(os.path.join(OUT_DIR, ".lock"), "a+")
    if not _try_lock(fh):
        fh.close()
        return None
    return fh


def load_json(path, default):
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return default


def log_files():
    """全部日志期的 renderer.log（含轮转副本）。文件只增不改，
    行内容哈希做 id，轮转副本里的重复行会被 seen.txt 自然去重。"""
    for path in sorted(glob.glob(os.path.join(LOG_ROOT, "*", "window*", "renderer.log*"))):
        yield path


def to_event(path, ts_raw, payload):
    try:
        ts = int(datetime.fromisoformat(ts_raw).timestamp() * 1000)
    except ValueError:
        return None
    status = "success" if payload.get("status") == "success" and str(payload.get("biz_code", "0")) == "0" else "error"
    session = "trae-" + os.path.basename(os.path.dirname(os.path.dirname(path)))   # logs/<期>/windowN → 期名
    digest = hashlib.md5((path.split("logs" + os.sep)[-1] + "|" + ts_raw + "|" + payload.get("route", "")).encode("utf-8")).hexdigest()[:16]
    return {
        "id": ID_PREFIX + digest,
        "sessionId": session,
        "ts": ts,
        "cwd": "",
        "workspacePath": "",
        "vendor": VENDOR,
        "model": "unknown",          # Trae Solo 不在本地留模型名；云端才有的信息不猜
        "rootSessionId": session,
        "parentSessionId": None,
        "delegationDepth": 0,
        "origin": "user",
        "inputTokens": 0,
        "outputTokens": 0,
        "cacheReadTokens": 0,
        "cacheWriteTokens": 0,
        "reasoningTokens": 0,
        "totalTokens": 0,
        "calls": 1,
        "status": status,
        "durationMs": int(float(payload.get("cost_time") or 0)),
        "ttftMs": None,
        "tokensPerSec": None,
        "contextPeakTokens": 0,
        "contextWindowTokens": 0,
        "turn": 0,
        "step": 0,
        "source": SOURCE,
        "recordedAt": datetime.now(timezone.utc).isoformat(),
    }


def collect():
    if not os.path.isdir(LOG_ROOT):
        return 0, "未安装 TRAE SOLO CN（没找到 %s）" % LOG_ROOT
    os.makedirs(OUT_DIR, exist_ok=True)
    seen = set()
    if os.path.exists(SEEN):
        with open(SEEN, "r", encoding="utf-8") as f:
            seen = {ln.strip() for ln in f if ln.strip()}

    scanned = 0
    added = 0
    with open(EVENTS, "a", encoding="utf-8", newline="\n") as out_fh, \
         open(SEEN, "a", encoding="utf-8", newline="\n") as seen_fh:
        for path in log_files():
            try:
                with open(path, "r", encoding="utf-8", errors="replace") as f:
                    for line in f:
                        m = LINE_RE.match(line)
                        if not m:
                            continue
                        try:
                            payload = json.loads(m.group(2))
                        except ValueError:
                            continue
                        if payload.get("route") not in CALL_ROUTES:
                            continue
                        scanned += 1
                        ev = to_event(path, m.group(1), payload)
                        if not ev or ev["id"] in seen:
                            continue
                        seen.add(ev["id"])
                        seen_fh.write(ev["id"] + "\n")
                        out_fh.write(json.dumps(ev, ensure_ascii=False, separators=(",", ":")) + "\n")
                        added += 1
            except OSError:
                continue                 # 日志正被轮转/占用，下轮再来

    state = load_json(STATE, {})
    state["traeRows"] = scanned
    state["traeUpdatedAt"] = datetime.now(timezone.utc).isoformat()
    tmp = STATE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(state, f, ensure_ascii=False)
    os.replace(tmp, STATE)
    return added, "日志里 %d 次发送" % scanned


if __name__ == "__main__":
    guard = acquire()
    if guard is None:
        print("另一个采集器正在运行，跳过")
        sys.exit(0)
    try:
        n, msg = collect()
        print("TRAE 新增事件 %d 条（%s） -> %s" % (n, msg, EVENTS))
    finally:
        guard.close()
