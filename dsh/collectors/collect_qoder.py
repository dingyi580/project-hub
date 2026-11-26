#!/usr/bin/env python3
"""Qoder CN CLI 用量采集器 —— 扫 ~/.qoder-cn/projects/**/*.jsonl 的 assistant 消息。

口径说明（实测验证）：
  - Qoder CN CLI 本地日志与会话 JSONL 中服务端返回的 usage 字段全为 0（不向本地下发真实 token 数）；
    本采集器如实记录每一次唯一 message.id 的模型调用回合、会话、工作区、模型与时间戳，
    若 usage 非零则按 Anthropic 口径精确统计，否则如实记 0（与 collect_trae.py 一致，绝不伪造 token）。
  - 与其它采集器共用 OUT_DIR/events.jsonl、seen.txt、state.json 与 .lock；投递由 collect.py --upload 统一负责。
"""
import glob
import json
import os
import re
import sys
from collections import Counter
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


def _strip_effort(raw):
    s = PAREN_EFFORT_RE.sub("", str(raw or "").strip()).strip()
    while s:
        nxt = EFFORT_SUFFIX_RE.sub("", s).strip()
        if MAX_EFFORT_FAMILY_RE.match(nxt):
            nxt = re.sub(r"-max(?:-fast)?$", "", nxt, flags=re.IGNORECASE).strip()
        if nxt == s:
            break
        s = nxt
    return s

HOME    = os.path.expanduser("~")
OUT_DIR = os.environ.get("CLAUDE_USAGE_DIR") or os.path.join(HOME, ".claude-usage")
EVENTS  = os.path.join(OUT_DIR, "events.jsonl")
STATE   = os.path.join(OUT_DIR, "state.json")
SEEN    = os.path.join(OUT_DIR, "seen.txt")
LOCK    = os.path.join(OUT_DIR, ".lock")

VENDOR    = "qoder"
SOURCE    = "qoder-cn-jsonl"
ID_PREFIX = "qoder:"

ROOTS = [
    os.path.join(HOME, ".qoder-cn", "projects"),
    os.path.join(HOME, ".qoder", "projects"),
]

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


def session_files():
    for root in ROOTS:
        if not os.path.isdir(root):
            continue
        for fp in sorted(glob.glob(os.path.join(root, "**", "*.jsonl"), recursive=True)):
            yield fp


def collect(dry_run=False, rebuild=False):
    files = list(session_files())
    if not files:
        return 0
    os.makedirs(OUT_DIR, exist_ok=True)
    seen = set()
    if os.path.exists(SEEN):
        with open(SEEN, "r", encoding="utf-8") as fh:
            seen = {ln.strip() for ln in fh if ln.strip()}

    # 同一 message.id 可能因流式写入出现多行，按 message.id 折叠取 usage 最大的一行
    merged = {}
    for path in files:
        fallback_sid = os.path.splitext(os.path.basename(path))[0]
        try:
            with open(path, "r", encoding="utf-8", errors="replace") as fh:
                for ln in fh:
                    ln = ln.strip()
                    if not ln:
                        continue
                    try:
                        rec = json.loads(ln)
                    except Exception:
                        continue
                    if rec.get("type") != "assistant":
                        continue
                    msg = rec.get("message") or {}
                    mid = str(msg.get("id") or rec.get("uuid") or "").strip()
                    if not mid:
                        continue
                    ev_id = ID_PREFIX + mid
                    if ev_id in seen:
                        continue
                    ts = to_ms(rec.get("timestamp"))
                    if ts <= 0:
                        continue
                    u = msg.get("usage") or {}
                    inp = max(int(u.get("input_tokens") or 0), 0)
                    out = max(int(u.get("output_tokens") or 0), 0)
                    cr = max(int(u.get("cache_read_input_tokens") or 0), 0)
                    cw = max(int(u.get("cache_creation_input_tokens") or 0), 0)
                    tot = inp + out + cr + cw
                    sid = str(rec.get("sessionId") or fallback_sid)
                    cwd = str(rec.get("cwd") or "")
                    model = _strip_effort(msg.get("model") or "")
                    if not model or model.lower() == "unknown":
                        continue
                    prev = merged.get(ev_id)
                    if prev is None or tot > prev["totalTokens"] or (prev["model"] == "auto" and model != "auto"):
                        merged[ev_id] = {
                            "id": ev_id,
                            "sessionId": "qoder-" + sid,
                            "ts": ts,
                            "cwd": cwd,
                            "workspacePath": cwd,
                            "vendor": VENDOR,
                            "model": model,
                            "rootSessionId": "qoder-" + sid,
                            "parentSessionId": "",
                            "delegationDepth": 0,
                            "origin": "main",
                            "inputTokens": inp,
                            "outputTokens": out,
                            "cacheReadTokens": cr,
                            "cacheWriteTokens": cw,
                            "reasoningTokens": 0,
                            "totalTokens": tot,
                            "calls": 1,
                            "status": "success",
                            "durationMs": 0,
                            "ttftMs": None,
                            "tokensPerSec": None,
                            "contextPeakTokens": inp + cr + cw,
                            "contextWindowTokens": 0,
                            "turn": 0,
                            "step": 0,
                            "source": SOURCE,
                            "recordedAt": datetime.fromtimestamp(ts / 1000.0, timezone.utc).isoformat().replace("+00:00", "Z"),
                        }
        except OSError:
            continue

    added = 0
    models = Counter()
    tot_tokens = 0
    out_fh = None if dry_run else open(EVENTS, "a", encoding="utf-8", newline="\n")
    seen_fh = None if dry_run else open(SEEN, "a", encoding="utf-8", newline="\n")
    try:
        for ev_id, ev in sorted(merged.items(), key=lambda kv: kv[1]["ts"]):
            if ev_id in seen:
                continue
            seen.add(ev_id)
            models[ev["model"]] += 1
            tot_tokens += ev["totalTokens"]
            if not dry_run:
                seen_fh.write(ev_id + "\n")
                out_fh.write(json.dumps(ev, ensure_ascii=False, separators=(",", ":")) + "\n")
            added += 1
    finally:
        if out_fh:
            out_fh.close()
        if seen_fh:
            seen_fh.close()

    if not dry_run:
        state = load_json(STATE, {})
        state["qoderUpdatedAt"] = datetime.now(timezone.utc).isoformat()
        state["qoderLastAdded"] = added
        tmp = STATE + ".tmp"
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump(state, fh, ensure_ascii=False)
        os.replace(tmp, STATE)
    else:
        print(f"[DRY-RUN qoder] 待新增 {added} 条事件，totalTokens={tot_tokens:,}，models={dict(models)}")
    return added


if __name__ == "__main__":
    dry = "--dry-run" in sys.argv
    if dry:
        collect(dry_run=True)
        sys.exit(0)
    guard = acquire()
    if guard is None:
        print("另一个采集器正在运行，跳过")
        sys.exit(0)
    try:
        n = collect(rebuild="--rebuild" in sys.argv)
        print(f"Qoder 新增事件 {n} 条 -> {EVENTS}")
    finally:
        guard.close()
