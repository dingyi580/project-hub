#!/usr/bin/env python3
"""ZCode 用量采集器 —— 读 ZCode 自己的 sqlite，落成 DSH 口径的事件行。

与另外两个采集器共用同一套约定：写 OUT_DIR/events.jsonl，用 seen.txt 去重，
共用 .lock 互斥；投递交给 collect.py --upload 统一做，这里不碰网络。

和 Claude Code / Codex 不同的是 ZCode 没有任何回调钩子可挂，
只能靠外部按时来拉——DSH 插件的定时器负责调它。
"""
import json
import os
import re
import sqlite3
import sys
import time
from datetime import datetime, timezone

PAREN_EFFORT_RE = re.compile(
    r"\s*\(\s*(?:thinking|non-thinking|reasoning|non-reasoning|minimal|low|medium|high|xhigh|x-high|extra[\s-]+high|max(?:\s+fast)?)(?:\s+thinking)?\s*\)\s*$",
    re.IGNORECASE,
)
EFFORT_SUFFIX_RE = re.compile(
    r"(?:[:$](?:thinking|non-thinking|reasoning|non-reasoning|minimal|low|medium|high|xhigh|x-high|extra-high|max(?:-fast)?)|(?:-tiered)?-(?:minimal|low|medium|high|xhigh|x-high|extra-high)(?:-fast)?)$",
    re.IGNORECASE,
)
MAX_EFFORT_FAMILY_RE = re.compile(r"^(?:[a-z0-9_.-]+/+)?(?:swe-\d|claude-|gpt-|gemini-|codex-|o\d|glm-5)", re.IGNORECASE)
ZCODE_CANON_MAP = {
    "glm-5.3": "GLM-5.3",
    "glm-5.3-flash": "GLM-5.3-Flash",
    "glm-5.4": "GLM-5.4",
}


def _normalize_model(raw):
    s = PAREN_EFFORT_RE.sub("", str(raw or "").strip()).strip()
    while s:
        nxt = EFFORT_SUFFIX_RE.sub("", s).strip()
        if MAX_EFFORT_FAMILY_RE.match(nxt):
            nxt = re.sub(r"-max(?:-fast)?$", "", nxt, flags=re.IGNORECASE).strip()
        if nxt == s:
            break
        s = nxt
    if not s or s.lower() == "unknown":
        return ""
    return ZCODE_CANON_MAP.get(s.lower(), s)

HOME       = os.path.expanduser("~")
ZCODE_HOME = os.environ.get("ZCODE_HOME") or os.path.join(HOME, ".zcode")
OUT_DIR    = os.environ.get("CLAUDE_USAGE_DIR") or os.path.join(HOME, ".claude-usage")
DB         = os.path.join(ZCODE_HOME, "cli", "db", "db.sqlite")
EVENTS     = os.path.join(OUT_DIR, "events.jsonl")
STATE      = os.path.join(OUT_DIR, "state.json")
SEEN       = os.path.join(OUT_DIR, "seen.txt")
LOCK       = os.path.join(OUT_DIR, ".lock")

VENDOR = "zcode"
SOURCE = "zcode-agent"
ID_PREFIX = "zcode:"
STATUS_MAP = {"completed": "success", "error": "error", "cancelled": "cancelled"}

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


def load_rows():
    # 只读打开：ZCode 自己可能正在写，绝不能因为我们加锁而挡住它
    db = sqlite3.connect("file:%s?mode=ro" % DB, uri=True)
    db.row_factory = sqlite3.Row
    try:
        return db.execute(
            """
            SELECT m.id, m.session_id, m.started_at, m.status, m.model_id,
                   m.input_tokens, m.output_tokens, m.reasoning_tokens,
                   m.cache_creation_input_tokens, m.cache_read_input_tokens,
                   m.duration_ms, m.time_to_first_token_ms, m.error_message,
                   s.directory AS dir, s.parent_id AS parent
            FROM model_usage m LEFT JOIN session s ON s.id = m.session_id
            """
        ).fetchall()
    finally:
        db.close()


def to_event(r, fallback_model=""):
    raw_inp, outp = r["input_tokens"] or 0, r["output_tokens"] or 0
    rt = r["reasoning_tokens"] or 0
    cr = r["cache_read_input_tokens"] or 0
    cw = r["cache_creation_input_tokens"] or 0
    # ZCode sqlite 的 input_tokens 已包含 cache_read_input_tokens（与 OpenAI/Codex 一致），
    # 必须拆出未命中缓存的净输入，否则 DSH 的 totalTokens 和计费会把缓存读取重复算两遍。
    inp = max(raw_inp - cr, 0)
    dur = r["duration_ms"] or 0
    ttft = r["time_to_first_token_ms"]
    # 出字速度只按「首字之后」那段算，把排队和首字延迟算进去会低估
    gen_ms = dur - ttft if (dur and ttft is not None and dur > ttft) else 0
    tps = round(outp / (gen_ms / 1000), 4) if gen_ms > 0 and outp else 0
    sid = "zcode-" + (r["session_id"] or "unknown")
    parent = "zcode-" + r["parent"] if r["parent"] else None
    model = _normalize_model(r["model_id"])
    if not model:
        model = _normalize_model(fallback_model)
    if not model:
        return None
    ev = {
        "id": ID_PREFIX + r["id"],
        "sessionId": sid,
        "ts": r["started_at"],
        "cwd": r["dir"] or "",
        "workspacePath": r["dir"] or "",
        "vendor": VENDOR,
        "model": model,
        "rootSessionId": parent or sid,
        "parentSessionId": parent,
        "delegationDepth": 1 if parent else 0,
        "origin": "subagent" if parent else "user",
        "inputTokens": inp,
        "outputTokens": outp,
        "cacheReadTokens": cr,
        "cacheWriteTokens": cw,
        "reasoningTokens": rt,
        "totalTokens": inp + outp + cr + cw + rt,
        "calls": 1,
        "status": STATUS_MAP[r["status"]],
        "durationMs": dur,
        "ttftMs": ttft,
        "tokensPerSec": tps,
        "contextPeakTokens": inp + cr + cw,
        "contextWindowTokens": 0,
        "turn": 0,
        "step": 0,
        "source": SOURCE,
        "recordedAt": datetime.now(timezone.utc).isoformat(),
    }
    if r["status"] == "error" and r["error_message"]:
        ev["error"] = (r["error_message"] or "")[:200]
    return ev


def collect():
    if not os.path.exists(DB):
        return 0, "未安装 ZCode（没找到 %s）" % DB
    os.makedirs(OUT_DIR, exist_ok=True)
    seen = set()
    if os.path.exists(SEEN):
        with open(SEEN, "r", encoding="utf-8") as fh:
            seen = {ln.strip() for ln in fh if ln.strip()}

    added = 0
    total = 0
    rows = load_rows()
    session_models = {}
    for r in rows:
        m = _normalize_model(r["model_id"])
        if m and r["session_id"]:
            session_models[r["session_id"]] = m
    with open(EVENTS, "a", encoding="utf-8", newline="\n") as out_fh, \
         open(SEEN, "a", encoding="utf-8", newline="\n") as seen_fh:
        for r in rows:
            if r["status"] not in STATUS_MAP:
                continue
            total += 1
            fb = session_models.get(r["session_id"]) or session_models.get(r["parent"]) or ""
            ev = to_event(r, fallback_model=fb)
            if not ev:
                continue
            if ev["id"] in seen:           # 行会被 ZCode 原地更新，只认第一次
                continue
            seen.add(ev["id"])
            seen_fh.write(ev["id"] + "\n")
            out_fh.write(json.dumps(ev, ensure_ascii=False, separators=(",", ":")) + "\n")
            added += 1

    state = load_json(STATE, {})
    state["zcodeRows"] = total
    state["zcodeUpdatedAt"] = datetime.now(timezone.utc).isoformat()
    tmp = STATE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(state, fh, ensure_ascii=False)
    os.replace(tmp, STATE)
    return added, "库里 %d 条" % total


if __name__ == "__main__":
    guard = acquire()
    if guard is None:
        print("另一个采集器正在运行，跳过")
        sys.exit(0)
    try:
        n, msg = collect()
        print("ZCode 新增事件 %d 条（%s） -> %s" % (n, msg, EVENTS))
    finally:
        guard.close()
