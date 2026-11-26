#!/usr/bin/env python3
"""CodeBuddy CLI 用量采集器 —— 读 ~/.codebuddy/projects/**/*.jsonl 的 providerData.rawUsage。

口径说明（实测验证）：
  - 每条 type=message & role=assistant 的记录在 providerData.rawUsage 里记录当次调用的完整 OpenAI 口径用量：
      prompt_tokens = prompt_cache_hit_tokens(cached_tokens) + prompt_cache_miss_tokens
      completion_tokens 含 completion_tokens_details.reasoning_tokens
      total_tokens == prompt_tokens + completion_tokens
  - 按 DSH 五项相加 schema 严格拆包，零重复计账。
  - 与其它采集器共用 OUT_DIR/events.jsonl、seen.txt、state.json 与 .lock；投递由 collect.py --upload 统一负责。
"""
import glob
import json
import os
import re
import sys
from collections import defaultdict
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

VENDOR    = "codebuddy"
SOURCE    = "codebuddy-jsonl"
ID_PREFIX = "codebuddy:"

ROOTS = [
    os.path.join(HOME, ".codebuddy", "projects"),
    os.path.join(HOME, ".codebuddycn", "projects"),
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


def project_files():
    for root in ROOTS:
        if not os.path.isdir(root):
            continue
        for fp in sorted(glob.glob(os.path.join(root, "**", "*.jsonl"), recursive=True)):
            yield fp


def to_event(rec, sid, cwd):
    if rec.get("type") != "message" or rec.get("role") != "assistant":
        return None
    pd = rec.get("providerData") or {}
    ru = pd.get("rawUsage") or rec.get("usage") or pd.get("usage")
    if not isinstance(ru, dict) or not ru:
        return None

    p = max(int(ru.get("prompt_tokens") or ru.get("input_tokens") or 0), 0)
    c = max(int(ru.get("completion_tokens") or ru.get("output_tokens") or 0), 0)
    if p + c == 0:
        return None

    p_det = ru.get("prompt_tokens_details") or {}
    c_det = ru.get("completion_tokens_details") or {}
    cr = max(int(p_det.get("cached_tokens") or ru.get("prompt_cache_hit_tokens") or ru.get("cache_read_input_tokens") or 0), 0)
    cw = max(int(ru.get("cache_creation_input_tokens") or ru.get("prompt_cache_write_tokens") or 0), 0)
    if cr + cw > p:
        cw = max(p - cr, 0)
    inp = max(p - cr - cw, 0)

    rt = max(int(c_det.get("reasoning_tokens") or ru.get("completion_thinking_tokens") or 0), 0)
    if rt > c:
        rt = c
    out = max(c - rt, 0)
    total = inp + out + cr + cw + rt

    ts_raw = rec.get("timestamp")
    ts = int(ts_raw) if isinstance(ts_raw, (int, float)) and ts_raw > 1_000_000_000_000 else 0
    if ts <= 0:
        return None

    msg_id = str(rec.get("id") or pd.get("messageId") or pd.get("conversationRequestId") or "").strip()
    if not msg_id:
        return None

    model = _strip_effort(pd.get("model") or pd.get("requestModelId") or rec.get("model") or "")
    if not model or model.lower() == "unknown":
        return None
    status_raw = str(rec.get("status") or "completed").lower()
    status = "success" if status_raw in ("completed", "done", "success", "") else ("cancelled" if "cancel" in status_raw else "error")

    return {
        "id": ID_PREFIX + msg_id,
        "sessionId": "codebuddy-" + sid,
        "ts": ts,
        "cwd": cwd,
        "workspacePath": cwd,
        "vendor": VENDOR,
        "model": model,
        "rootSessionId": "codebuddy-" + sid,
        "parentSessionId": "",
        "delegationDepth": 0,
        "origin": "main",
        "inputTokens": inp,
        "outputTokens": out,
        "cacheReadTokens": cr,
        "cacheWriteTokens": cw,
        "reasoningTokens": rt,
        "totalTokens": total,
        "calls": 1,
        "status": status,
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


def collect(dry_run=False, rebuild=False):
    files = list(project_files())
    if not files:
        return 0
    os.makedirs(OUT_DIR, exist_ok=True)
    state = load_json(STATE, {})
    marks = {} if (rebuild or dry_run) else dict(state.get("codebuddyMarks") or {})
    seen = set()
    if os.path.exists(SEEN):
        with open(SEEN, "r", encoding="utf-8") as fh:
            seen = {ln.strip() for ln in fh if ln.strip()}

    added = 0
    by_model = defaultdict(lambda: {"calls": 0, "in": 0, "cr": 0, "out": 0, "rt": 0, "tot": 0})
    out_fh = None if dry_run else open(EVENTS, "a", encoding="utf-8", newline="\n")
    seen_fh = None if dry_run else open(SEEN, "a", encoding="utf-8", newline="\n")
    try:
        for path in files:
            try:
                size = os.path.getsize(path)
            except OSError:
                continue
            offset = int(marks.get(path) or 0)
            if size < offset:
                offset = 0
            if size == offset:
                continue
            sid = os.path.splitext(os.path.basename(path))[0]
            cwd = ""
            consumed = offset
            with open(path, "r", encoding="utf-8", errors="replace") as fh:
                fh.seek(offset)
                while True:
                    ln = fh.readline()
                    if not ln or not ln.endswith("\n"):
                        break
                    consumed = fh.tell()
                    ln = ln.strip()
                    if not ln:
                        continue
                    try:
                        rec = json.loads(ln)
                    except Exception:
                        continue
                    if not cwd and isinstance(rec.get("cwd"), str) and rec["cwd"]:
                        cwd = rec["cwd"]
                    ev = to_event(rec, sid, cwd)
                    if not ev or ev["id"] in seen:
                        continue
                    seen.add(ev["id"])
                    b = by_model[ev["model"]]
                    b["calls"] += 1
                    b["in"] += ev["inputTokens"]
                    b["cr"] += ev["cacheReadTokens"]
                    b["out"] += ev["outputTokens"]
                    b["rt"] += ev["reasoningTokens"]
                    b["tot"] += ev["totalTokens"]
                    if not dry_run:
                        seen_fh.write(ev["id"] + "\n")
                        out_fh.write(json.dumps(ev, ensure_ascii=False, separators=(",", ":")) + "\n")
                    added += 1
            marks[path] = consumed
    finally:
        if out_fh:
            out_fh.close()
        if seen_fh:
            seen_fh.close()

    if not dry_run:
        state["codebuddyMarks"] = marks
        state["codebuddyUpdatedAt"] = datetime.now(timezone.utc).isoformat()
        tmp = STATE + ".tmp"
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump(state, fh, ensure_ascii=False)
        os.replace(tmp, STATE)
    else:
        print(f"[DRY-RUN codebuddy] 待新增 {added} 条事件")
        for m, b in sorted(by_model.items()):
            print(f"  codebuddy/{m:<18} calls={b['calls']:>3}  in={b['in']:>8,}  cr={b['cr']:>8,}  out={b['out']:>8,}  rt={b['rt']:>8,}  total={b['tot']:>9,}")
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
        print(f"CodeBuddy 新增事件 {n} 条 -> {EVENTS}")
    finally:
        guard.close()
