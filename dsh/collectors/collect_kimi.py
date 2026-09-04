#!/usr/bin/env python3
"""Kimi 桌面 App 用量采集器。

Kimi.app 是个 Electron 壳，聊天记录在 IndexedDB 里没有用量；真正有账的是它内嵌的
kimi-code 运行时（daimon），逐次调用写在
  ~/Library/Application Support/kimi-desktop/daimon-share/daimon/runtime/kimi-code/home/
    sessions/<工作区>/<会话>/agents/<agent>/wire.jsonl

口径（实测 821 条，别改）：
- `step.end` 与紧随其后的 `usage.record` 是同一次调用的两条记录，数值完全相同，
  两个都记就翻倍。这里只认 step.end，model 从下一行的 usage.record 取。
- `usageScope` 只有 turn（增量），没有累计值，所以不存在 Codex 那种高水位虚高。
- step.end 的 uuid 全局唯一，直接做去重键。

老版（protocol 1.10，2026-06 之前）落在另一处、格式也不同：
  ~/.kimi/sessions/<工作区哈希>/<会话>/wire.jsonl
每行是 {timestamp, message:{type, payload}}，用量在 `StatusUpdate.payload.token_usage`
（字段名与新版一致），去重键用 `message_id`。子代理的调用包在
`SubagentEvent.payload.event` 里，与顶层 StatusUpdate 的 message_id **零交集**——
是额外的真调用，不是重复，两边都要记。这版日志里没有 model 字段，记为 unknown。

与另外几个采集器共用 events.jsonl / seen.txt / .lock；投递由 collect.py --upload 统一做。
"""
import glob
import json
import os
import re
import sys
from datetime import datetime, timezone

HOME       = os.path.expanduser("~")
OUT_DIR    = os.environ.get("CLAUDE_USAGE_DIR") or os.path.join(HOME, ".claude-usage")
EVENTS     = os.path.join(OUT_DIR, "events.jsonl")
STATE      = os.path.join(OUT_DIR, "state.json")
SEEN       = os.path.join(OUT_DIR, "seen.txt")
LOCK       = os.path.join(OUT_DIR, ".lock")

def _default_roots():
    """各平台 Kimi 桌面端的数据根。装在别处就用 KIMI_DESKTOP_DIR 指。"""
    override = os.environ.get("KIMI_DESKTOP_DIR")
    if override:
        return [override]
    return [
        os.path.join(HOME, "Library", "Application Support", "kimi-desktop"),   # macOS
        os.path.join(os.environ.get("APPDATA", ""), "kimi-desktop"),            # Windows
        os.path.join(HOME, ".config", "kimi-desktop"),                          # Linux
    ]

SESSION_GLOB = os.path.join(
    "daimon-share", "daimon", "runtime", "kimi-code", "home", "sessions",
    "**", "wire.jsonl",
)

def _legacy_roots():
    """老版 kimi-code 的会话根（2026-06 之前）。"""
    override = os.environ.get("KIMI_LEGACY_DIR")
    if override:
        return [override]
    return [os.path.join(HOME, ".kimi", "sessions")]

LEGACY_GLOB = os.path.join("*", "*", "wire.jsonl")

VENDOR = "kimi-app"          # 与 DSH 网关直连的 kimi-coding 分开，不是一个渠道
SOURCE = "kimi-app-wire"
SOURCE_LEGACY = "kimi-app-wire-legacy"
ID_PREFIX = "kimi:"
OK_FINISH = {"end_turn", "tool_use", "tool_calls", "stop", "max_tokens", None, ""}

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
    fh = open(LOCK, "a+")
    if not _try_lock(fh):
        fh.close()
        return None
    return fh


def load_json(path, default):
    try:
        with open(path, "r", encoding="utf-8") as fh:
            return json.load(fh)
    except Exception:
        return default


def wire_files():
    for root in _default_roots():
        if not root or not os.path.isdir(root):
            continue
        for p in glob.glob(os.path.join(root, SESSION_GLOB), recursive=True):
            yield p


def legacy_files():
    for root in _legacy_roots():
        if not root or not os.path.isdir(root):
            continue
        for p in glob.glob(os.path.join(root, LEGACY_GLOB)):
            yield p


WD_RE = re.compile(r"^wd_(.+)_[0-9a-f]{8,}$")


def parse_path(path):
    """从 .../sessions/<工作区>/<会话>/agents/<agent>/wire.jsonl 反推归属。"""
    parts = path.replace("\\", "/").split("/")
    try:
        i = len(parts) - 1 - parts[::-1].index("sessions")
    except ValueError:
        return "", "", "main"
    tail = parts[i + 1:]
    wd = tail[0] if len(tail) > 0 else ""
    conv = tail[1] if len(tail) > 1 else ""
    agent = tail[3] if len(tail) > 3 else "main"
    m = WD_RE.match(wd)
    return (m.group(1) if m else wd), conv, agent


def iter_events(path, start):
    """从 start 字节起增量读。只认完整行，半行留给下轮。"""
    size = os.path.getsize(path)
    if start > size:                      # 文件被换掉了，从头来
        start = 0
    if start >= size:
        return [], size
    out = []
    with open(path, "r", encoding="utf-8", errors="replace") as fh:
        fh.seek(start)
        text = fh.read()
    consumed = start
    lines = text.split("\n")
    keep_last = not text.endswith("\n")
    if keep_last:
        lines = lines[:-1] if len(lines) > 1 else []
    for ln in lines:
        consumed += len(ln.encode("utf-8")) + 1
        if not ln.strip():
            continue
        try:
            out.append(json.loads(ln))
        except Exception:
            continue
    return out, consumed


def to_event(step, model, workspace, conv, agent):
    u = step.get("usage") or {}
    inp = int(u.get("inputOther") or 0)
    outp = int(u.get("output") or 0)
    cr = int(u.get("inputCacheRead") or 0)
    cw = int(u.get("inputCacheCreation") or 0)
    ttft = step.get("llmFirstTokenLatencyMs")
    stream = int(step.get("llmStreamDurationMs") or 0)
    dur = int(ttft or 0) + stream
    tps = round(outp / (stream / 1000), 4) if stream > 0 and outp else 0
    finish = step.get("finishReason")
    sid = "kimi-" + (conv or "unknown")
    is_sub = bool(agent) and agent != "main"
    return {
        "id": ID_PREFIX + str(step.get("uuid")),
        "sessionId": sid + ("-" + agent if is_sub else ""),
        "ts": int(step.get("_time") or 0),
        "cwd": workspace,
        "workspacePath": workspace,
        "vendor": VENDOR,
        "model": model or "unknown",
        "rootSessionId": sid,
        "parentSessionId": sid if is_sub else None,
        "delegationDepth": 1 if is_sub else 0,
        "origin": "subagent" if is_sub else "main",
        "inputTokens": inp,
        "outputTokens": outp,
        "cacheReadTokens": cr,
        "cacheWriteTokens": cw,
        "reasoningTokens": 0,             # kimi-code 不单列思考 token
        "totalTokens": inp + outp + cr + cw,
        "calls": 1,
        "status": "success" if finish in OK_FINISH else "error",
        "durationMs": dur,
        "ttftMs": ttft,
        "tokensPerSec": tps,
        "contextPeakTokens": inp + cr + cw,
        "contextWindowTokens": 0,
        "turn": int(step.get("turnId") or 0) if str(step.get("turnId") or "0").isdigit() else 0,
        "step": int(step.get("step") or 0),
        "source": SOURCE,
        "recordedAt": datetime.now(timezone.utc).isoformat(),
    }


def legacy_to_event(payload, ts_sec, workspace, conv, agent):
    """老版 StatusUpdate → 事件。字段名和新版一致，只是包了一层。"""
    u = payload.get("token_usage") or {}
    inp = int(u.get("input_other") or 0)
    outp = int(u.get("output") or 0)
    cr = int(u.get("input_cache_read") or 0)
    cw = int(u.get("input_cache_creation") or 0)
    sid = "kimi-" + (conv or "unknown")
    is_sub = bool(agent) and agent != "main"
    return {
        "id": ID_PREFIX + str(payload.get("message_id")),
        "sessionId": sid + ("-" + agent if is_sub else ""),
        "ts": int(float(ts_sec or 0) * 1000),
        "cwd": workspace,
        "workspacePath": workspace,
        "vendor": VENDOR,
        "model": "unknown",               # 这版日志不写 model
        "rootSessionId": sid,
        "parentSessionId": sid if is_sub else None,
        "delegationDepth": 1 if is_sub else 0,
        "origin": "subagent" if is_sub else "main",
        "inputTokens": inp,
        "outputTokens": outp,
        "cacheReadTokens": cr,
        "cacheWriteTokens": cw,
        "reasoningTokens": 0,
        "totalTokens": inp + outp + cr + cw,
        "calls": 1,
        "status": "success",              # 老版没有 finishReason
        "durationMs": 0,
        "ttftMs": None,
        "tokensPerSec": 0,
        "contextPeakTokens": int(payload.get("context_tokens") or (inp + cr + cw)),
        "contextWindowTokens": int(payload.get("max_context_tokens") or 0),
        "turn": 0,
        "step": 0,
        "source": SOURCE_LEGACY,
        "recordedAt": datetime.now(timezone.utc).isoformat(),
    }


def legacy_rows(rows, workspace, conv):
    """顶层 StatusUpdate + SubagentEvent 里内嵌的那些，都要。"""
    for d in rows:
        m = d.get("message")
        if not isinstance(m, dict):
            continue
        ts = d.get("timestamp")
        t = m.get("type")
        if t == "StatusUpdate":
            pl = m.get("payload") or {}
            if pl.get("token_usage"):
                yield legacy_to_event(pl, ts, workspace, conv, "main")
        elif t == "SubagentEvent":
            outer = m.get("payload") or {}
            ev = outer.get("event") or {}
            if ev.get("type") != "StatusUpdate":
                continue
            pl = ev.get("payload") or {}
            if pl.get("token_usage"):
                yield legacy_to_event(pl, ts, workspace, conv, outer.get("agent_id") or "sub")


def collect(rebuild=False):
    files = list(wire_files())
    legacy = list(legacy_files())
    if not files and not legacy:
        return 0
    os.makedirs(OUT_DIR, exist_ok=True)
    state = load_json(STATE, {})
    marks = {} if rebuild else dict(state.get("kimiMarks") or {})
    seen = set()
    if os.path.exists(SEEN):
        with open(SEEN, "r", encoding="utf-8") as fh:
            seen = {ln.strip() for ln in fh if ln.strip()}

    added = 0
    with open(EVENTS, "a", encoding="utf-8", newline="\n") as out_fh, \
         open(SEEN, "a", encoding="utf-8", newline="\n") as seen_fh:
        for path in files:
            workspace, conv, agent = parse_path(path)
            try:
                rows, mark = iter_events(path, int(marks.get(path) or 0))
            except OSError:
                continue
            for i, d in enumerate(rows):
                if d.get("type") != "context.append_loop_event":
                    continue
                ev = d.get("event") or {}
                if ev.get("type") != "step.end" or not ev.get("usage"):
                    continue
                # model 在紧跟着的 usage.record 上；两条是同一次调用，只记这一条
                nxt = rows[i + 1] if i + 1 < len(rows) else {}
                model = nxt.get("model") if nxt.get("type") == "usage.record" else None
                ev = dict(ev)
                ev["_time"] = d.get("time") or 0
                item = to_event(ev, model, workspace, conv, agent)
                if not item["id"] or item["id"] == ID_PREFIX + "None":
                    continue
                if item["id"] in seen:
                    continue
                seen.add(item["id"])
                seen_fh.write(item["id"] + "\n")
                out_fh.write(json.dumps(item, ensure_ascii=False, separators=(",", ":")) + "\n")
                added += 1
            marks[path] = mark

        # 老版目录（protocol 1.10）。共用 marks 水位表，路径不同不会撞。
        for path in legacy:
            parts = path.replace("\\", "/").split("/")
            workspace = parts[-3] if len(parts) >= 3 else ""
            conv = parts[-2] if len(parts) >= 2 else ""
            try:
                rows, mark = iter_events(path, int(marks.get(path) or 0))
            except OSError:
                continue
            for item in legacy_rows(rows, workspace, conv):
                if not item["id"] or item["id"] == ID_PREFIX + "None":
                    continue
                if item["id"] in seen:
                    continue
                seen.add(item["id"])
                seen_fh.write(item["id"] + "\n")
                out_fh.write(json.dumps(item, ensure_ascii=False, separators=(",", ":")) + "\n")
                added += 1
            marks[path] = mark

    state["kimiMarks"] = marks
    state["kimiUpdatedAt"] = datetime.now(timezone.utc).isoformat()
    tmp = STATE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(state, fh, ensure_ascii=False)
    os.replace(tmp, STATE)
    return added


if __name__ == "__main__":
    guard = acquire()
    if guard is None:
        print("另一个采集器正在运行，跳过")
        sys.exit(0)
    try:
        n = collect(rebuild="--rebuild" in sys.argv)
        print("Kimi App 新增事件 %d 条 -> %s" % (n, EVENTS))
    finally:
        guard.close()
