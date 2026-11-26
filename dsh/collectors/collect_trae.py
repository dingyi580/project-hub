#!/usr/bin/env python3
"""Trae CN 主程序用量采集器 —— 扫 renderer.log 里的回合元数据行。

Trae 的会话库（ModularData/ai-agent/database.db）是 SQLCipher 加密的，
本地拿不到逐次 token；但每次 agent 回合在 renderer.log 里留有一行
[MetadataHandler] received metadata，带会话 id、消息 id、模型名、
prompt 上限、agent 类型和时间。本采集器如实落这些：
会话/回合/模型/时间/上下文窗口是真的，token 记 0（未知），成本页显示「未计价」。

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
LOG_ROOT = os.path.join(HOME, "Library", "Application Support", "Trae CN", "logs")
OUT_DIR  = os.environ.get("CLAUDE_USAGE_DIR") or os.path.join(HOME, ".claude-usage")
EVENTS   = os.path.join(OUT_DIR, "events.jsonl")
STATE    = os.path.join(OUT_DIR, "state.json")
SEEN     = os.path.join(OUT_DIR, "seen.txt")

VENDOR = "trae"
SOURCE = "trae-cn-log"
ID_PREFIX = "trae:"

# 元数据行形如：
#   2026-11-03T18:41:26.328+08:00 [info] [trae-chat-core] [MetadataHandler] received metadata {"sessionId":"...",...}
LINE_RE = re.compile(
    r"^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}[+-]\d{2}:\d{2}).*?\[MetadataHandler\] received metadata\s*(\{.*\})\s*$"
)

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
    """全部日志期（含轮转副本）的 renderer.log。文件只增不改，
    id 取自行内容做哈希，轮转副本里的重复行会被 seen.txt 自然去重。"""
    for path in sorted(glob.glob(os.path.join(LOG_ROOT, "*", "window*", "renderer.log*"))):
        yield path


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


def model_of(payload):
    info = (payload.get("user_message_context") or {}).get("model_info") or {}
    m = _strip_effort(info.get("model_name") or info.get("display_model_name") or "")
    return "" if m.lower() == "unknown" else m


def to_event(ts_raw, payload):
    session_uuid = str(payload.get("sessionId") or payload.get("session_id") or "").strip()
    message_id = str(payload.get("message_id") or "").strip()
    if not session_uuid or not message_id:
        return None                        # 没有会话/消息身份的行不记，避免造出无名事件
    created = payload.get("created_at") or payload.get("chat_start_time")
    ts = int(created) if isinstance(created, (int, float)) and created > 0 else None
    if ts is None:
        try:
            ts = int(datetime.fromisoformat(ts_raw).timestamp() * 1000)
        except ValueError:
            return None
    info = (payload.get("user_message_context") or {}).get("model_info") or {}
    window = info.get("prompt_max_tokens")
    session = "trae-cn-" + session_uuid
    digest = hashlib.md5((session_uuid + "|" + message_id).encode("utf-8")).hexdigest()[:16]
    return {
        "id": ID_PREFIX + digest,
        "sessionId": session,
        "ts": ts,
        "cwd": "",
        "workspacePath": "",
        "vendor": VENDOR,
        "model": model_of(payload),
        "rootSessionId": session,
        "parentSessionId": None,
        "delegationDepth": 0,
        "origin": "main",
        "inputTokens": 0,
        "outputTokens": 0,
        "cacheReadTokens": 0,
        "cacheWriteTokens": 0,
        "reasoningTokens": 0,
        "totalTokens": 0,
        "calls": 1,
        "status": "success" if str(payload.get("status") or "") != "error" else "error",
        "durationMs": 0,
        "ttftMs": None,
        "tokensPerSec": None,
        "contextPeakTokens": 0,
        "contextWindowTokens": int(window) if isinstance(window, (int, float)) and window > 0 else 0,
        "turn": int(payload.get("message_index") or 0),
        "step": 0,
        "agentType": str(payload.get("agent_type") or ""),
        "source": SOURCE,
        "recordedAt": datetime.now(timezone.utc).isoformat(),
    }


def merge_event(ev, into):
    """同一条消息在多个日志期/窗口会重复出现，且只有其中几行带模型信息。
    合并时保留最全的一份：模型取第一个非空有效值，窗口取最大，状态取最坏。"""
    if into is None:
        return ev
    if not into["model"] and ev["model"]:
        into["model"] = ev["model"]
    if ev["contextWindowTokens"] > into["contextWindowTokens"]:
        into["contextWindowTokens"] = ev["contextWindowTokens"]
    if not into["agentType"] and ev["agentType"]:
        into["agentType"] = ev["agentType"]
    if ev["status"] == "error":
        into["status"] = "error"
    into["ts"] = min(into["ts"], ev["ts"])
    return into


def collect():
    if not os.path.isdir(LOG_ROOT):
        return 0, "未安装 Trae CN（没找到 %s）" % LOG_ROOT
    os.makedirs(OUT_DIR, exist_ok=True)
    state = load_json(STATE, {})
    session_models = dict(state.get("traeSessionModels") or {})
    seen = set()
    if os.path.exists(SEEN):
        with open(SEEN, "r", encoding="utf-8") as f:
            seen = {ln.strip() for ln in f if ln.strip()}

    scanned = 0
    merged = {}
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
                    scanned += 1
                    ev = to_event(m.group(1), payload)
                    if not ev:
                        continue
                    merged[ev["id"]] = merge_event(ev, merged.get(ev["id"]))
        except OSError:
            continue                 # 日志正被轮转/占用，下轮再来

    # 同会话模型传播：先汇总每个 sessionId 出现过的真实模型，再回填同会话缺模型的事件
    for ev in merged.values():
        if ev["model"]:
            session_models[ev["sessionId"]] = ev["model"]
    for ev in merged.values():
        if not ev["model"]:
            ev["model"] = session_models.get(ev["sessionId"], "")

    added = 0
    with open(EVENTS, "a", encoding="utf-8", newline="\n") as out_fh, \
         open(SEEN, "a", encoding="utf-8", newline="\n") as seen_fh:
        for ev_id, ev in merged.items():
            if ev_id in seen:
                continue
            # 无模型且 0 token 的空元数据行不写入账本，彻底避免污染为 unknown
            if not ev["model"] and ev["totalTokens"] == 0:
                continue
            seen.add(ev_id)
            seen_fh.write(ev_id + "\n")
            out_fh.write(json.dumps(ev, ensure_ascii=False, separators=(",", ":")) + "\n")
            added += 1

    state["traeRows"] = scanned
    state["traeSessionModels"] = session_models
    state["traeUpdatedAt"] = datetime.now(timezone.utc).isoformat()
    tmp = STATE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(state, f, ensure_ascii=False)
    os.replace(tmp, STATE)
    return added, "日志里 %d 个回合" % scanned


if __name__ == "__main__":
    guard = acquire()
    if guard is None:
        print("另一个采集器正在运行，跳过")
        sys.exit(0)
    try:
        n, msg = collect()
        print("Trae 新增事件 %d 条（%s） -> %s" % (n, msg, EVENTS))
    finally:
        guard.close()
