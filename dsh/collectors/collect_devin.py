#!/usr/bin/env python3
"""Devin（桌面端/CLI）用量采集器 —— 读 sessions.db，产出 DSH 格式事件。

数据位置：
  - 会话库：~/.local/share/devin/cli/sessions.db（WAL 模式，只读打开可看到最新提交）

口径说明：
  - 统计 message_nodes 中 role=assistant 且 metadata.metrics 非空的记录，每条 = 一次推理调用。
  - input_tokens 为未命中缓存的新增输入，与 cache_read_tokens 互斥，不作减法拆分。
  - 模型名统一剥掉一切思考程度后缀（-max/-max-fast/-xhigh/-high/-medium/-low/-minimal/-thinking 等），
    如 swe-2-max / swe-2-high -> swe-2，swe-2-flash-max -> swe-2-flash，claude-opus-5-5-high -> claude-opus-5-5。
  - reasoning token 未单独拆分，已计入 output_tokens，故 reasoningTokens 记 0。
  - 增量游标用 message_nodes.row_id（自增主键），seen.txt 兜底去重（事件 id 含 message_id）。

与其它采集器共用 OUT_DIR/events.jsonl、seen.txt、state.json 与 .lock；投递由 collect.py --upload 统一负责。
"""
import json
import os
import re
import sqlite3
import sys
from datetime import datetime, timezone

HOME      = os.path.expanduser("~")
DEVIN_DB  = os.environ.get("DEVIN_SESSIONS_DB") or os.path.join(
    HOME, ".local", "share", "devin", "cli", "sessions.db")
OUT_DIR   = os.environ.get("CLAUDE_USAGE_DIR") or os.path.join(HOME, ".claude-usage")
EVENTS    = os.path.join(OUT_DIR, "events.jsonl")
STATE     = os.path.join(OUT_DIR, "state.json")
SEEN      = os.path.join(OUT_DIR, "seen.txt")
LOCK      = os.path.join(OUT_DIR, ".lock")

VENDOR    = "devin"
SOURCE    = "devin-cli-sessions"
ID_PREFIX = "devin:"

# 彻底剥离思考程度/推理强度后缀（包含 max / max-fast / xhigh / high / medium / low / minimal / thinking）
PAREN_EFFORT_RE = re.compile(
    r"\s*\(\s*(?:thinking|non-thinking|reasoning|non-reasoning|minimal|low|medium|high|xhigh|x-high|extra[\s-]+high|max(?:\s+fast)?)(?:\s+thinking)?\s*\)\s*$",
    re.IGNORECASE,
)
EFFORT_SUFFIX_RE = re.compile(
    r"(?:[:$](?:thinking|non-thinking|reasoning|non-reasoning|minimal|low|medium|high|xhigh|x-high|extra-high|max(?:-fast)?)|(?:-tiered)?-(?:thinking|non-thinking|reasoning|non-reasoning|minimal|low|medium|high|xhigh|x-high|extra-high|max(?:-fast)?))$",
    re.IGNORECASE,
)

OK_FINISH = {"stop", "end_turn", "tool_use", "tool_calls", "stop_sequence", "max_tokens", None, ""}


def _normalize_model(raw):
    s = str(raw or "").strip()
    if not s or s.lower() == "unknown":
        return ""
    cleaned = PAREN_EFFORT_RE.sub("", s).strip()
    while True:
        nxt = EFFORT_SUFFIX_RE.sub("", cleaned).strip()
        if nxt == cleaned:
            break
        cleaned = nxt
    return cleaned if cleaned and cleaned.lower() != "unknown" else ""


try:
    import fcntl

    def _try_lock(fh):
        try:
            fcntl.flock(fh.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
            return True
        except OSError:
            return False
except ImportError:
    import msvcrt

    def _try_lock(fh):
        try:
            fh.seek(0, 2)
            if fh.tell() == 0:
                fh.write("x")
                fh.flush()
            fh.seek(0)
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


def to_ms(iso):
    if not iso:
        return 0
    try:
        return int(datetime.fromisoformat(str(iso).replace("Z", "+00:00")).timestamp() * 1000)
    except Exception:
        return 0


def _status_of(finish_reason):
    s = str(finish_reason or "")
    if s in OK_FINISH:
        return "success"
    if s in ("cancelled", "canceled", "aborted", "interrupted"):
        return "cancelled"
    if s == "refusal":
        return "blocked"
    return "error"


def load_session_meta(conn):
    meta = {}
    try:
        rows = conn.execute(
            "SELECT id, working_directory, title, model FROM sessions"
        ).fetchall()
    except Exception:
        return meta
    for sid, cwd, title, model in rows:
        meta[sid] = {"cwd": cwd or "", "title": title or "", "model": model or ""}
    return meta


def collect(rebuild=False):
    if not os.path.isfile(DEVIN_DB):
        return 0

    os.makedirs(OUT_DIR, exist_ok=True)
    state = load_json(STATE, {})
    last_row_id = 0 if rebuild else int(state.get("devinMaxRowId") or 0)

    seen = set()
    if os.path.exists(SEEN):
        with open(SEEN, "r", encoding="utf-8") as fh:
            seen = {ln.strip() for ln in fh if ln.strip()}

    try:
        conn = sqlite3.connect(f"file:{DEVIN_DB}?mode=ro", uri=True, timeout=5.0)
    except Exception:
        return 0

    added = 0
    try:
        smap = load_session_meta(conn)
        rows = conn.execute(
            "SELECT row_id, session_id, chat_message, node_id FROM message_nodes "
            "WHERE row_id > ? ORDER BY row_id",
            (last_row_id,),
        ).fetchall()
    finally:
        conn.close()

    step_by_sess = {}
    out_lines = []
    new_seen = []
    max_row = last_row_id
    for row_id, sid, cm_txt, node_id in rows:
        if row_id > max_row:
            max_row = row_id
        try:
            cm = json.loads(cm_txt)
        except Exception:
            continue
        if cm.get("role") != "assistant":
            continue
        md = cm.get("metadata") or {}
        metrics = md.get("metrics")
        if not isinstance(metrics, dict):
            continue

        in_tok  = max(int(metrics.get("input_tokens") or 0), 0)
        out_tok = max(int(metrics.get("output_tokens") or 0), 0)
        cr_tok  = max(int(metrics.get("cache_read_tokens") or 0), 0)
        cw_tok  = max(int(metrics.get("cache_creation_tokens") or 0), 0)
        if in_tok + out_tok + cr_tok + cw_tok == 0:
            continue
        ts = to_ms(md.get("created_at"))
        if ts <= 0:
            continue

        msg_id = cm.get("message_id") or f"row{row_id}"
        ev_id = f"{ID_PREFIX}{sid}:{msg_id}"
        if ev_id in seen:
            continue

        meta = smap.get(sid) or {"cwd": "", "title": "", "model": ""}
        ev_model = _normalize_model(md.get("generation_model") or meta["model"])
        if not ev_model:
            continue
        step_by_sess[sid] = step_by_sess.get(sid, 0) + 1
        dur = int(metrics.get("total_time_ms") or 0)
        tps = metrics.get("tokens_per_sec")
        if tps is None and dur > 0:
            tps = round(out_tok / (dur / 1000), 6)
        ev = {
            "id":                  ev_id,
            "sessionId":           sid,
            "ts":                  ts,
            "cwd":                 meta["cwd"],
            "workspacePath":       meta["cwd"],
            "vendor":              VENDOR,
            "model":               ev_model,
            "rootSessionId":       sid,
            "parentSessionId":     "",
            "delegationDepth":     0,
            "origin":              "main",
            "inputTokens":         in_tok,
            "outputTokens":        out_tok,
            "cacheReadTokens":     cr_tok,
            "cacheWriteTokens":    cw_tok,
            "reasoningTokens":     0,
            "totalTokens":         in_tok + out_tok + cr_tok + cw_tok,
            "calls":               1,
            "status":              _status_of(md.get("finish_reason")),
            "durationMs":          dur,
            "ttftMs":              metrics.get("ttft_ms"),
            "tokensPerSec":        tps,
            "contextPeakTokens":   metrics.get("context_input_tokens") or (in_tok + cr_tok + cw_tok),
            "contextWindowTokens": 0,
            "turn":                0,
            "step":                step_by_sess[sid],
            "source":              SOURCE,
            "recordedAt":          datetime.fromtimestamp(ts / 1000, timezone.utc)
                                          .isoformat().replace("+00:00", "Z"),
        }
        out_lines.append(json.dumps(ev, ensure_ascii=False, separators=(",", ":")))
        new_seen.append(ev_id)
        seen.add(ev_id)
        added += 1

    if added:
        with open(EVENTS, "a", encoding="utf-8", newline="\n") as out_fh, \
             open(SEEN, "a", encoding="utf-8", newline="\n") as seen_fh:
            for ln in out_lines:
                out_fh.write(ln + "\n")
            for i in new_seen:
                seen_fh.write(i + "\n")

    state["devinMaxRowId"] = max_row
    state["devinUpdatedAt"] = datetime.now(timezone.utc).isoformat()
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
        print(f"Devin 新增事件 {n} 条 -> {EVENTS}")
    finally:
        guard.close()
