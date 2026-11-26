#!/usr/bin/env python3
"""Antigravity 用量采集器 —— 扫本地 transcript.jsonl 与对话摘要库，产出 DSH 格式事件。

数据位置：
  - 对话日志：~/.gemini/antigravity/brain/<conv_id>/.system_generated/logs/transcript.jsonl
  - 会话元数据：~/.gemini/antigravity/conversation_summaries.db（只读获取工作区 URI 与父子会话关系）

口径说明（实测验证）：
  - Antigravity 自 2026-10-15 起在 PLANNER_RESPONSE 记录中写入 input_tokens / cache_read_tokens / output_tokens；
    更早期的历史对话无该字段。
  - input_tokens 为未命中缓存的新增输入，与 cache_read_tokens 互斥，不作减法拆分。
  - reasoning token 未单独拆分，已计入 output_tokens，故 reasoningTokens 记 0 以免重复计。
  - 模型识别优先级（2026-11-26 修复蜂群子代理大面积 unknown 及误抓系统提示的缺陷）：
      1) 优先读取每条 PLANNER_RESPONSE 自身携带的 `rec["model"]` 字段，
         并将其规范映射为与 DSH 定价表一致的标准名称（如 gemini-3.8-flash-high -> Gemini 3.8 Flash）；
      2) 仅在 `rec["model"]` 缺失或为占位符时，回退到同一会话中 `type == "USER_SETTINGS_CHANGE"` 追踪的 Model Selection。

用法：
  collect_antigravity.py                  常规增量采集
  collect_antigravity.py --dry-run-repair 预览可修复的历史 unknown / 脏模型名事件数量与分布
  collect_antigravity.py --repair-unknown 通过 DSH 官方 DELETE+POST /ingest 安全修正历史错误模型事件，并同步本地 events.jsonl
"""
import glob
import json
import os
import re
import sqlite3
import sys
import urllib.request
from collections import Counter
from datetime import datetime, timezone
from urllib.parse import unquote

HOME       = os.path.expanduser("~")
AG_HOME    = os.environ.get("ANTIGRAVITY_HOME") or os.path.join(HOME, ".gemini", "antigravity")
BRAIN_DIR  = os.path.join(AG_HOME, "brain")
SUMM_DB    = os.path.join(AG_HOME, "conversation_summaries.db")
OUT_DIR    = os.environ.get("CLAUDE_USAGE_DIR") or os.path.join(HOME, ".claude-usage")
EVENTS     = os.path.join(OUT_DIR, "events.jsonl")
CONFIG     = os.path.join(OUT_DIR, "config.json")
STATE      = os.path.join(OUT_DIR, "state.json")
SEEN       = os.path.join(OUT_DIR, "seen.txt")
LOCK       = os.path.join(OUT_DIR, ".lock")

VENDOR    = "antigravity"
SOURCE    = "antigravity-transcript"
ID_PREFIX = "antigravity:"

# 匹配 <USER_SETTINGS_CHANGE>...</USER_SETTINGS_CHANGE> 块（兼容独立 USER_SETTINGS_CHANGE 记录），
# 防止误抓普通工具文本或提示词里的 "Model Selection" 句子。
SETTINGS_BLOCK_RE = re.compile(
    r"<USER_SETTINGS_CHANGE>(.*?)</USER_SETTINGS_CHANGE>",
    re.DOTALL,
)
# 匹配形如：
#   The user changed setting `Model Selection` from None to Gemini 4 Hydrogen (Medium).
# 允许模型名自带小数点（如 Gemini 3.5 Pro），只在「句号+空白/结尾/换行/<」处截断。
MODEL_CHANGE_RE = re.compile(
    r"changed setting [`'\"]?Model Selection[`'\"]? from .+? to ([^\n<]+?)(?=\.\s|\.$|\n|<|$)"
)
# 剥离模型名末尾附带的思考等级 / 推理强度括号，如 (High)、(Medium)、(Low)、(XHigh)、(Max)、(Thinking)
EFFORT_SUFFIX_RE = re.compile(
    r"\s*\(\s*(?:thinking|non-thinking|reasoning|non-reasoning|minimal|low|medium|high|xhigh|x-high|extra[\s-]+high|max(?:\s+fast)?)(?:\s+thinking)?\s*\)\s*$",
    re.IGNORECASE,
)
# 剥离内部 API 模型 ID 的推理强度与 tiered 后缀（绝不在模型名中保留任何思考程度）
RAW_EFFORT_RE = re.compile(
    r"(?:[:$](?:thinking|non-thinking|reasoning|non-reasoning|minimal|low|medium|high|xhigh|x-high|extra-high|max(?:-fast)?)|(?:-tiered)?-(?:thinking|non-thinking|reasoning|non-reasoning|minimal|low|medium|high|xhigh|x-high|extra-high|max(?:-fast)?))$",
    re.IGNORECASE,
)
ORCHESTRATOR_PAREN_RE = re.compile(r"^orchestrator\s*\(\s*([a-z0-9.\s-]+?)\s*\)$", re.IGNORECASE)

# 将 transcript.jsonl 中 PLANNER_RESPONSE 的内部 model ID / 简写 / Orchestrator 统一映射为真实底层模型标准名
RAW_MODEL_MAP = {
    "gemini-3.8-flash": "Gemini 3.8 Flash",
    "gemini-3.7-flash": "Gemini 3.7 Flash",
    "gemini-3.5-flash": "Gemini 3.5 Flash",
    "gemini-3.1-pro": "Gemini 3.1 Pro",
    "flash": "Gemini 3.8 Flash",
    "flash_lite": "Gemini 3.8 Flash",
    "gemini-3.5-flash-lite": "Gemini 3.8 Flash",
    "gemini-flash-worker-agy": "Gemini 3.8 Flash",
    "gemini-4-hydrogen": "Gemini 4 Hydrogen",
    "gemini-4-neon": "Gemini 4 Neon",
    "gemini-4-carbon": "Gemini 4 Carbon",
    "gemini-4-argon": "Gemini 4 Argon",
    "claude-opus-5-5": "Claude Opus 5.5",
    "claude-sonnet-5-5": "Claude Sonnet 5.5",
    "claude-opus-4-6": "Claude Opus 4.6",
    "claude-sonnet-4-6": "Claude Sonnet 4.6",
    # Auto / Orchestrator 模式一律归并回对应的真实底层模型，严禁拆成独立 Orchestrator 模型
    "orchestrator": "Gemini 4 Carbon",
    "orchestrator (carbon)": "Gemini 4 Carbon",
    "orchestrator (argon)": "Gemini 4 Argon",
    "orchestrator (neon)": "Gemini 4 Neon",
    "orchestrator (hydrogen)": "Gemini 4 Hydrogen",
    "gemini-pro-orchestrator": "Gemini 4 Carbon",
    "gemini-pro-orchestrator-carbon": "Gemini 4 Carbon",
    "gemini-pro-orchestrator-g1-pro": "Gemini 4 Argon",
    "gemini-pro-orchestrator-argon": "Gemini 4 Argon",
    "gemini-pro-orchestrator-neon": "Gemini 4 Neon",
    "gemini-pro-orchestrator-hydrogen": "Gemini 4 Hydrogen",
    "gpt-oss-120b": "GPT-OSS 120B",
}
SHARD_SUFFIX_RE = re.compile(r"-\d+$")
UUID_RE = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", re.IGNORECASE)


def _normalize_model(raw):
    s = str(raw or "").strip()
    if not s:
        return "unknown"
    # 防御：过滤掉异常长的误抓句子（真实模型名不会超过 64 字符或含 "comment on this"）
    if len(s) > 64 or "comment on this" in s.lower():
        return "unknown"
    low_raw = s.lower()
    if low_raw in RAW_MODEL_MAP:
        return RAW_MODEL_MAP[low_raw]
    m_orch = ORCHESTRATOR_PAREN_RE.match(s)
    if m_orch:
        inner = m_orch.group(1).strip().lower()
        if inner in ("carbon", "argon", "neon", "hydrogen"):
            return f"Gemini 4 {inner.capitalize()}"
    cleaned = EFFORT_SUFFIX_RE.sub("", s).strip()
    if not cleaned:
        return "unknown"
    low = cleaned.lower()
    if low.startswith("model_placeholder"):
        return "unknown"
    if low in RAW_MODEL_MAP:
        return RAW_MODEL_MAP[low]
    base = low
    while True:
        nxt = RAW_EFFORT_RE.sub("", base).strip()
        if nxt == base:
            break
        base = nxt
    if base in RAW_MODEL_MAP:
        return RAW_MODEL_MAP[base]
    return RAW_EFFORT_RE.sub("", cleaned).strip() or "unknown"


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


def _decode_workspace_uri(raw_uris):
    if not raw_uris:
        return ""
    try:
        uris = json.loads(raw_uris) if isinstance(raw_uris, str) else raw_uris
    except Exception:
        return ""
    if not isinstance(uris, list):
        return ""
    for uri in uris:
        if not isinstance(uri, str) or not uri.startswith("file://"):
            continue
        path = unquote(uri[len("file://"):])
        if len(path) >= 3 and path[0] == "/" and path[2] == ":":
            path = path[1:]
        if path:
            return path
    return ""


def load_conversation_meta():
    """从 conversation_summaries.db 只读加载工作区、agent_name 与父子会话关系。"""
    meta = {}
    if not os.path.isfile(SUMM_DB):
        return meta
    try:
        conn = sqlite3.connect(f"file:{SUMM_DB}?mode=ro", uri=True, timeout=2.0)
        try:
            cols = {r[1] for r in conn.execute("PRAGMA table_info(conversation_summaries)").fetchall()}
            has_agent = "agent_name" in cols
            sql = (
                "SELECT conversation_id, workspace_uris, parent_conversation_id, nesting_depth, agent_name "
                "FROM conversation_summaries"
                if has_agent else
                "SELECT conversation_id, workspace_uris, parent_conversation_id, nesting_depth, '' "
                "FROM conversation_summaries"
            )
            rows = conn.execute(sql).fetchall()
        finally:
            conn.close()
    except Exception:
        return meta

    raw_map = {}
    for cid, ws_uris, parent_id, depth, agent_name in rows:
        if not cid:
            continue
        raw_map[cid] = {
            "cwd": _decode_workspace_uri(ws_uris),
            "parent": str(parent_id or "").strip(),
            "depth": int(depth or 0),
            "agentName": str(agent_name or "").strip(),
        }

    for cid, info in raw_map.items():
        cursor = cid
        seen_chain = {cid}
        depth = info["depth"]
        while raw_map.get(cursor, {}).get("parent"):
            parent = raw_map[cursor]["parent"]
            if parent in seen_chain or len(seen_chain) >= 32:
                break
            seen_chain.add(parent)
            cursor = parent
            if depth == 0:
                depth = len(seen_chain) - 1
        root_cwd = raw_map.get(cursor, {}).get("cwd") or info["cwd"]
        parent_id = info["parent"]
        meta[cid] = {
            "cwd": root_cwd,
            "rootSessionId": cursor,
            "parentSessionId": parent_id,
            "delegationDepth": depth if parent_id else 0,
            "origin": "subagent" if parent_id else "main",
            "agentName": info["agentName"],
        }
    return meta


def transcript_files():
    if not os.path.isdir(BRAIN_DIR):
        return []
    pattern = os.path.join(BRAIN_DIR, "*", ".system_generated", "logs", "transcript.jsonl")
    return sorted(glob.glob(pattern))


def _conv_id_from_path(path):
    parts = os.path.normpath(path).split(os.sep)
    if len(parts) >= 4:
        return parts[-4]
    return ""


def _status_of(raw_status):
    s = str(raw_status or "").strip().upper()
    if s in ("", "DONE", "COMPLETED", "SUCCESS"):
        return "success"
    if s in ("CANCELLED", "CANCELED", "ABORTED", "INTERRUPTED"):
        return "cancelled"
    if s == "BLOCKED":
        return "blocked"
    return "error"


def _resolve_record_model(rec, current_model):
    # 1. 优先读记录自身携带的 model 字段（蜂群子代理与新版主对话均自带）
    rec_model = _normalize_model(rec.get("model"))
    if rec_model != "unknown":
        return rec_model
    # 2. 回退到 USER_SETTINGS_CHANGE 追踪到的模型
    return _normalize_model(current_model)


def _unquote_arg(v):
    if v is None:
        return ""
    s = str(v).strip()
    if len(s) >= 2 and s[0] == '"' and s[-1] == '"':
        try:
            parsed = json.loads(s)
            if isinstance(parsed, str):
                return parsed.strip()
        except Exception:
            return s[1:-1].strip()
    return s


def _update_current_model(rec, current_model):
    # 1. 只解析 <USER_SETTINGS_CHANGE> 块内部（或独立 USER_SETTINGS_CHANGE 记录）的 Model Selection，
    #    既兼容 USER_INPUT 携带的变更块，又彻底杜绝误抓普通工具文本或提示词文案。
    rec_type = str(rec.get("type") or "")
    content = rec.get("content")
    if isinstance(content, str) and "Model Selection" in content:
        blocks = SETTINGS_BLOCK_RE.findall(content)
        if not blocks and rec_type == "USER_SETTINGS_CHANGE":
            blocks = [content]
        for blk in blocks:
            for m in MODEL_CHANGE_RE.finditer(blk):
                candidate = _normalize_model(m.group(1))
                if candidate != "unknown":
                    current_model = candidate
    # 2. 若该记录自带有效 model 字段，也同步刷新 current_model 作为同会话后续步骤兜底
    rm = _normalize_model(rec.get("model"))
    if rm != "unknown":
        current_model = rm
    return current_model


def _transcript_path(conv_id):
    return os.path.join(BRAIN_DIR, conv_id, ".system_generated", "logs", "transcript.jsonl")


def _parse_parent_transcript(parent_id, cache):
    """解析父会话 transcript.jsonl，提取：
      - main_model: 父会话自身主要模型
      - by_cid: invoke_subagent 返回结果绑定的 child_conv_id -> 模型
      - by_agent: swarm(add/model) / invoke_subagent(TypeName) 指定的 agent_name -> 模型
    """
    if parent_id in cache:
        return cache[parent_id]
    info = {"main_model": "unknown", "by_cid": {}, "by_agent": {}}
    cache[parent_id] = info
    tp = _transcript_path(parent_id)
    if not os.path.isfile(tp):
        return info

    cur_model = "unknown"
    pending_invoke = []  # [(type_name, resolved_model)]
    try:
        with open(tp, "r", encoding="utf-8", errors="replace") as fh:
            for line in fh:
                raw = line.strip()
                if not raw:
                    continue
                try:
                    rec = json.loads(raw)
                except ValueError:
                    continue
                cur_model = _update_current_model(rec, cur_model)
                if cur_model != "unknown":
                    info["main_model"] = cur_model

                # 扫描工具调用：swarm 与 invoke_subagent
                for tc in (rec.get("tool_calls") or []):
                    fn = tc.get("name") or (tc.get("function") or {}).get("name") or ""
                    args = tc.get("args") or {}
                    if not isinstance(args, dict):
                        continue
                    if fn == "swarm":
                        action = _unquote_arg(args.get("action")).lower()
                        if action in ("add", "model"):
                            wname = _unquote_arg(args.get("name"))
                            raw_m = _unquote_arg(args.get("model"))
                            m_norm = _normalize_model(raw_m) if raw_m and raw_m.lower() != "inherit" else cur_model
                            if m_norm == "unknown":
                                m_norm = cur_model
                            if wname and m_norm != "unknown":
                                info["by_agent"][wname] = m_norm
                                base_w = SHARD_SUFFIX_RE.sub("", wname)
                                if base_w:
                                    info["by_agent"].setdefault(base_w, m_norm)
                    elif fn == "invoke_subagent":
                        tname = _unquote_arg(args.get("TypeName") or args.get("type_name"))
                        raw_m = _unquote_arg(args.get("Model") or args.get("model"))
                        if raw_m and raw_m.lower() not in ("inherit", "default"):
                            m_norm = _normalize_model(raw_m)
                            if m_norm == "unknown":
                                m_norm = cur_model
                        else:
                            m_norm = cur_model
                        pending_invoke.append((tname, m_norm))
                        if tname and m_norm != "unknown":
                            info["by_agent"][tname] = m_norm

                # 扫描 invoke_subagent 的返回结果，将 conversationId 精准绑定到对应的派发模型
                rec_type = str(rec.get("type") or "")
                content = rec.get("content")
                if pending_invoke and isinstance(content, str) and ("conversationId" in content or "conversation_id" in content):
                    cids = UUID_RE.findall(content)
                    if cids:
                        tname, m_norm = pending_invoke.pop(0)
                        if m_norm != "unknown":
                            for cid in cids:
                                if cid != parent_id:
                                    info["by_cid"][cid] = m_norm
    except OSError:
        pass
    return info


def _resolve_inherited_model(conv_id, meta_map, parent_cache, depth=0):
    """沿父会话链解析子代理继承模型（优先精确 cid -> swarm/agent_name -> 父会话主模型）。"""
    if depth > 8:
        return "unknown"
    meta = meta_map.get(conv_id) or {}
    parent_id = meta.get("parentSessionId") or ""
    if not parent_id or parent_id == conv_id:
        return "unknown"
    pinfo = _parse_parent_transcript(parent_id, parent_cache)
    if conv_id in pinfo["by_cid"] and pinfo["by_cid"][conv_id] != "unknown":
        return pinfo["by_cid"][conv_id]
    agent_name = meta.get("agentName") or ""
    if agent_name:
        if agent_name in pinfo["by_agent"] and pinfo["by_agent"][agent_name] != "unknown":
            return pinfo["by_agent"][agent_name]
        base_name = SHARD_SUFFIX_RE.sub("", agent_name)
        if base_name in pinfo["by_agent"] and pinfo["by_agent"][base_name] != "unknown":
            return pinfo["by_agent"][base_name]
    if pinfo["main_model"] != "unknown":
        return pinfo["main_model"]
    return _resolve_inherited_model(parent_id, meta_map, parent_cache, depth + 1)


def _scan_session_fallback_model(path, conv_id, meta_map, parent_cache):
    """若当前会话尚未读到有效模型，先快扫本文件，再沿父会话继承。"""
    m = "unknown"
    try:
        with open(path, "r", encoding="utf-8", errors="replace") as fh:
            for line in fh:
                raw = line.strip()
                if not raw:
                    continue
                try:
                    rec = json.loads(raw)
                except ValueError:
                    continue
                m = _update_current_model(rec, m)
                if m != "unknown":
                    return m
    except OSError:
        pass
    return _resolve_inherited_model(conv_id, meta_map, parent_cache)


def collect(rebuild=False):
    if not os.path.isdir(BRAIN_DIR):
        return 0
    files = transcript_files()
    if not files:
        return 0

    os.makedirs(OUT_DIR, exist_ok=True)
    state = load_json(STATE, {})
    marks = {} if rebuild else dict(state.get("antigravityMarks") or {})

    seen = set()
    if os.path.exists(SEEN):
        with open(SEEN, "r", encoding="utf-8") as fh:
            seen = {ln.strip() for ln in fh if ln.strip()}

    meta_map = load_conversation_meta()
    parent_cache = {}
    added = 0

    with open(EVENTS, "a", encoding="utf-8", newline="\n") as out_fh, \
         open(SEEN, "a", encoding="utf-8", newline="\n") as seen_fh:
        for path in files:
            conv_id = _conv_id_from_path(path)
            if not conv_id:
                continue
            try:
                size = os.path.getsize(path)
            except OSError:
                continue

            entry = marks.get(path)
            if isinstance(entry, dict):
                offset = int(entry.get("offset") or 0)
                current_model = _normalize_model(entry.get("model"))
            else:
                offset = 0
                current_model = "unknown"

            if size < offset:
                offset = 0
                current_model = "unknown"
            if size == offset:
                marks[path] = {"offset": offset, "model": current_model}
                continue

            meta = meta_map.get(conv_id) or {
                "cwd": "",
                "rootSessionId": conv_id,
                "parentSessionId": "",
                "delegationDepth": 0,
                "origin": "main",
                "agentName": "",
            }
            session_fallback = None  # 延迟计算，只在遇到 unknown 时才扫本文件/父会话

            try:
                with open(path, "r", encoding="utf-8", errors="replace") as fh:
                    fh.seek(offset)
                    consumed = offset
                    while True:
                        line = fh.readline()
                        if not line:
                            break
                        if not line.endswith("\n"):
                            break  # 半行可能仍在写入，留待下轮读取
                        consumed = fh.tell()
                        raw = line.strip()
                        if not raw:
                            continue
                        try:
                            rec = json.loads(raw)
                        except ValueError:
                            continue

                        current_model = _update_current_model(rec, current_model)

                        if ("input_tokens" not in rec
                                and "cache_read_tokens" not in rec
                                and "output_tokens" not in rec):
                            continue

                        in_tok = max(int(rec.get("input_tokens") or 0), 0)
                        cr_tok = max(int(rec.get("cache_read_tokens") or 0), 0)
                        out_tok = max(int(rec.get("output_tokens") or 0), 0)
                        total_tok = in_tok + out_tok + cr_tok
                        if total_tok == 0:
                            continue

                        ts = to_ms(rec.get("created_at"))
                        if ts <= 0:
                            continue

                        step_raw = rec.get("step_index")
                        step_id = str(step_raw) if step_raw is not None else f"off{consumed}"
                        ev_id = f"{ID_PREFIX}{conv_id}:{step_id}"
                        if ev_id in seen:
                            continue

                        ev_model = _resolve_record_model(rec, current_model)
                        if ev_model == "unknown":
                            if session_fallback is None:
                                session_fallback = _scan_session_fallback_model(path, conv_id, meta_map, parent_cache)
                            ev_model = session_fallback
                        if ev_model == "unknown":
                            continue  # 绝不向账本写入 unknown
                        ev = {
                            "id": ev_id,
                            "sessionId": conv_id,
                            "ts": ts,
                            "cwd": meta["cwd"],
                            "workspacePath": meta["cwd"],
                            "vendor": VENDOR,
                            "model": ev_model,
                            "rootSessionId": meta["rootSessionId"],
                            "parentSessionId": meta["parentSessionId"],
                            "delegationDepth": meta["delegationDepth"],
                            "origin": meta["origin"],
                            "inputTokens": in_tok,
                            "outputTokens": out_tok,
                            "cacheReadTokens": cr_tok,
                            "cacheWriteTokens": 0,
                            "reasoningTokens": 0,
                            "totalTokens": total_tok,
                            "calls": 1,
                            "status": _status_of(rec.get("status")),
                            "durationMs": 0,
                            "ttftMs": None,
                            "tokensPerSec": None,
                            "contextPeakTokens": in_tok + cr_tok,
                            "contextWindowTokens": 0,
                            "turn": 0,
                            "step": int(step_raw) if isinstance(step_raw, int) else 0,
                            "source": SOURCE,
                            "recordedAt": datetime.fromtimestamp(ts / 1000, timezone.utc)
                                                  .isoformat().replace("+00:00", "Z"),
                        }
                        seen.add(ev_id)
                        seen_fh.write(ev_id + "\n")
                        out_fh.write(json.dumps(ev, ensure_ascii=False, separators=(",", ":")) + "\n")
                        added += 1

                    marks[path] = {"offset": consumed, "model": current_model}
            except OSError:
                continue

    state["antigravityMarks"] = marks
    state["antigravityUpdatedAt"] = datetime.now(timezone.utc).isoformat()
    tmp = STATE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(state, fh, ensure_ascii=False)
    os.replace(tmp, STATE)
    return added


def _scan_truth_models():
    """从全部 transcript.jsonl + 父会话继承链路重新计算每条 antigravity:<conv_id>:<step_id> 的真实模型名。"""
    meta_map = load_conversation_meta()
    parent_cache = {}
    truth = {}
    for path in transcript_files():
        conv_id = _conv_id_from_path(path)
        if not conv_id:
            continue
        current_model = "unknown"
        session_fallback = None
        try:
            with open(path, "r", encoding="utf-8", errors="replace") as fh:
                while True:
                    line = fh.readline()
                    if not line:
                        break
                    consumed = fh.tell()
                    raw = line.strip()
                    if not raw:
                        continue
                    try:
                        rec = json.loads(raw)
                    except ValueError:
                        continue
                    current_model = _update_current_model(rec, current_model)
                    if ("input_tokens" not in rec
                            and "cache_read_tokens" not in rec
                            and "output_tokens" not in rec):
                        continue
                    step_raw = rec.get("step_index")
                    step_id = str(step_raw) if step_raw is not None else f"off{consumed}"
                    ev_id = f"{ID_PREFIX}{conv_id}:{step_id}"
                    ev_model = _resolve_record_model(rec, current_model)
                    if ev_model == "unknown":
                        if session_fallback is None:
                            session_fallback = _scan_session_fallback_model(path, conv_id, meta_map, parent_cache)
                        ev_model = session_fallback
                    if ev_model != "unknown":
                        truth[ev_id] = ev_model
        except OSError:
            continue
    return truth


def repair_unknown(dry_run=True):
    """安全修正历史 Antigravity unknown / 脏模型名事件：
    1. 扫描 transcript 还原精确模型名
    2. 仅针对当前 model 为 unknown 或脏字符串的记录生成修正批次
    3. 先调用 DSH 官方 DELETE /usage-analytics/ingest 撤回，再 POST /ingest 重新入账，并原子同步本地 events.jsonl
    """
    truth = _scan_truth_models()
    if not os.path.exists(EVENTS):
        print("未找到本地 events.jsonl")
        return 0

    to_fix = {}
    transitions = Counter()
    fix_tokens = 0
    lines = []
    with open(EVENTS, "r", encoding="utf-8", errors="replace") as fh:
        for ln in fh:
            raw = ln.rstrip("\n")
            if not raw:
                lines.append(raw)
                continue
            try:
                ev = json.loads(raw)
            except Exception:
                lines.append(raw)
                continue
            if ev.get("vendor") == VENDOR:
                old_m = str(ev.get("model") or "")
                new_m = truth.get(ev.get("id")) or _normalize_model(old_m)
                if new_m and new_m != "unknown" and new_m != old_m:
                    ev["model"] = new_m
                    to_fix[ev["id"]] = ev
                    transitions[(old_m[:32], new_m)] += 1
                    fix_tokens += int(ev.get("totalTokens") or 0)
                    lines.append(json.dumps(ev, ensure_ascii=False, separators=(",", ":")))
                    continue
            lines.append(raw)

    print(f"[{'DRY-RUN ' if dry_run else ''}REPAIR antigravity] 可修正 {len(to_fix)} 条事件，涉及 {fix_tokens:,} tokens")
    for (old_m, new_m), cnt in transitions.most_common():
        print(f"  {old_m!r} -> {new_m!r}: {cnt:,} 条")

    if dry_run or not to_fix:
        return len(to_fix)

    cfg = load_json(CONFIG, {})
    endpoint = cfg.get("endpoint")
    if not cfg.get("enabled") or not endpoint:
        raise RuntimeError("config.json 未启用 DSH 上报端点，取消修正")
    headers = {"Content-Type": "application/json"}
    headers.update(cfg.get("headers") or {})
    if cfg.get("token"):
        headers["Authorization"] = "Bearer " + cfg["token"]

    # 1. 分批撤回 DSH 中的旧错误事件（DELETE /usage-analytics/ingest），绕过系统代理直连本机
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    ids_list = list(to_fix.keys())
    removed_total = 0
    for off in range(0, len(ids_list), 2000):
        chunk = ids_list[off:off + 2000]
        body = json.dumps({"ids": chunk}, ensure_ascii=False).encode("utf-8")
        req = urllib.request.Request(endpoint, data=body, headers=headers, method="DELETE")
        with opener.open(req, timeout=int(cfg.get("timeout") or 60)) as resp:
            out = json.loads(resp.read().decode("utf-8") or "{}")
        if not out.get("ok"):
            raise RuntimeError(f"DSH DELETE /ingest 失败: {out}")
        removed_total += int((out.get("data") or {}).get("removed") or 0)

    # 2. 分批重推修复后的事件（POST /usage-analytics/ingest）
    ev_list = list(to_fix.values())
    acc_total = dup_total = rej_total = 0
    batch = int(cfg.get("batchSize") or 400)
    for off in range(0, len(ev_list), batch):
        chunk = ev_list[off:off + batch]
        body = json.dumps({"events": chunk}, ensure_ascii=False).encode("utf-8")
        req = urllib.request.Request(endpoint, data=body, headers=headers, method="POST")
        with opener.open(req, timeout=int(cfg.get("timeout") or 60)) as resp:
            out = json.loads(resp.read().decode("utf-8") or "{}")
        if not out.get("ok"):
            raise RuntimeError(f"DSH POST /ingest 失败: {out}")
        d = out.get("data") or {}
        acc_total += int(d.get("accepted") or 0)
        dup_total += int(d.get("duplicated") or 0)
        rej_total += int(d.get("rejected") or 0)

    # 3. 原子同步写回本地 events.jsonl（行数不变，uploadedLines 游标继续对齐）
    tmp = EVENTS + ".tmp"
    with open(tmp, "w", encoding="utf-8", newline="\n") as fh:
        for ln in lines:
            fh.write(ln + "\n")
    os.replace(tmp, EVENTS)
    print(f"DSH 修正完成：撤回 {removed_total} 条，重新入账 {acc_total} 条（去重 {dup_total} / 拒收 {rej_total}），本地 events.jsonl 已原子同步。")
    return acc_total


if __name__ == "__main__":
    if "--dry-run-repair" in sys.argv:
        repair_unknown(dry_run=True)
        sys.exit(0)
    guard = acquire()
    if guard is None:
        print("另一个采集器正在运行，跳过")
        sys.exit(0)
    try:
        if "--repair-unknown" in sys.argv:
            repair_unknown(dry_run=False)
        else:
            n = collect(rebuild="--rebuild" in sys.argv)
            print(f"Antigravity 新增事件 {n} 条 -> {EVENTS}")
    finally:
        guard.close()
