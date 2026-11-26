#!/usr/bin/env python3
"""
Codex 用量采集器 —— 与 collect.py 共用同一个事件库、同一把锁、同一套去重。

Codex 的账记在 rollout 日志的 event_msg/token_count 里：
  * 记账用 total_token_usage 的「增量」，不用 last_token_usage：total 是单调累计器，
    免疫重复发射；实测某个 16.9MB 会话里 last 求和比累计增量多 2%，多出来的正是
    123 条累计没增长的重复条目。累计值回退（压缩上下文等）时才退回用 last。
  * 逐条累加 total 本身会得到天文数字 —— 要的是相邻差值。
  * OpenAI 口径下 input_tokens 含 cached、output_tokens 含 reasoning
    （total = input + output 可验证）。DSH 的 schema 是五项相加，
    所以入库前必须拆开，否则缓存和推理会被重复计一遍。

用法：collect_codex.py [--rebuild]
"""
import glob, json, os, re, sys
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

HOME       = os.path.expanduser("~")
CODEX_HOME = os.environ.get("CODEX_HOME") or os.path.join(HOME, ".codex")
OUT_DIR    = os.environ.get("CLAUDE_USAGE_DIR") or os.path.join(HOME, ".claude-usage")
EVENTS     = os.path.join(OUT_DIR, "events.jsonl")
STATE      = os.path.join(OUT_DIR, "state.json")
SEEN       = os.path.join(OUT_DIR, "seen.txt")
LOCK       = os.path.join(OUT_DIR, ".lock")

VENDOR = "codex"
SOURCE = "codex-rollout"
OUTPUT_EVENTS = {"agent_reasoning", "agent_message", "agent_message_delta"}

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
            if fh.tell() == 0:          # 空文件锁不住，先垫一个字节
                fh.write("x"); fh.flush()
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
        with open(path, encoding="utf-8") as fh:
            return json.load(fh)
    except Exception:
        return default


def to_ms(iso):
    if not iso:
        return 0
    try:
        return int(datetime.fromisoformat(iso.replace("Z", "+00:00")).timestamp() * 1000)
    except Exception:
        return 0


def rollouts():
    for pattern in ("sessions/**/rollout-*.jsonl", "archived_sessions/rollout-*.jsonl"):
        yield from glob.glob(os.path.join(CODEX_HOME, pattern), recursive=True)


FIELDS = ("input_tokens", "cached_input_tokens", "cache_write_input_tokens",
          "output_tokens", "reasoning_output_tokens")


def _default_codex_model():
    """读取 ~/.codex/config.toml 中配置的默认模型，作为无 turn_context 时的最后兜底。"""
    cfg = os.path.join(CODEX_HOME, "config.toml")
    try:
        with open(cfg, "r", encoding="utf-8", errors="ignore") as fh:
            for ln in fh:
                s = ln.strip()
                if s.startswith("model") and "=" in s:
                    k, v = s.split("=", 1)
                    if k.strip() == "model":
                        val = _strip_effort(v.strip().strip('"').strip("'").strip())
                        if val:
                            return val
    except OSError:
        pass
    return ""


def parse(path, marks, session_models=None):
    """解析一个 rollout，产出 DSH 格式事件。

    累计用量的高水位按「会话」维护并跨文件持久化（marks）：一个会话恢复后会新开
    rollout 文件并把历史一起带过来，若每个文件都从零起算，第二个文件的首条就会把
    整段历史当成一次调用记进去 —— 实测这会让总量虚高一倍以上。
    只有累计值超过高水位才算一次真实调用，增量即是这次的用量。"""
    # 文件名形如 rollout-<ISO 时间>-<uuid>.jsonl；老版本 session_meta 里只有 id 没有 session_id
    stem = os.path.basename(path)[:-6]
    session_id = stem.split("T", 1)[-1].split("-", 3)[-1] if "T" in stem else stem
    cwd = provider = ""
    model = (session_models or {}).get(session_id) or ""
    first_seen_model = ""
    boundary = first_out = 0
    aborted = False
    index = 0
    out = []

    for line in open(path, encoding="utf-8", errors="ignore"):
        try:
            record = json.loads(line)
        except Exception:
            continue
        kind = record.get("type")
        payload = record.get("payload") or {}
        ts = to_ms(record.get("timestamp"))

        if kind == "session_meta":
            session_id = payload.get("session_id") or payload.get("id") or session_id
            cwd = payload.get("cwd") or cwd
            provider = payload.get("model_provider") or provider
            if not model and session_models and session_models.get(session_id):
                model = session_models[session_id]
            if not boundary:
                boundary = ts
            continue
        if kind == "turn_context":
            cwd = payload.get("cwd") or cwd
            m = _strip_effort(payload.get("model") or "")
            if m and m.lower() != "unknown":
                model = m
                if not first_seen_model:
                    first_seen_model = m
                if session_models is not None:
                    session_models[session_id] = m
            continue
        if kind != "event_msg":
            continue

        sub = payload.get("type")
        if sub == "task_started":
            boundary, first_out, aborted = ts, 0, False
            continue
        if sub == "turn_aborted":
            aborted = True
            continue
        if sub in OUTPUT_EVENTS:
            if not first_out:
                first_out = ts
            continue
        if sub != "token_count":
            continue

        info = payload.get("info") or {}
        last = info.get("last_token_usage")
        total = info.get("total_token_usage")
        if not last and not total:
            continue

        mark = marks.setdefault(session_id, {"cum": {}, "epoch": 0})
        use = None
        if total:
            cur = {k: int(total.get(k) or 0) for k in FIELDS}
            base = mark["cum"]
            delta = {k: cur[k] - int(base.get(k) or 0) for k in FIELDS}
            if all(v >= 0 for v in delta.values()) and any(v > 0 for v in delta.values()):
                use = delta                      # 正常前进
                mark["cum"] = cur
                tag = str(sum(cur.values()))
            elif all(v <= 0 for v in delta.values()) and any(v < 0 for v in delta.values()):
                mark["epoch"] += 1               # 累计被重置（压缩上下文等）
                mark["cum"] = cur
                use = {k: int((last or {}).get(k) or 0) for k in FIELDS}
                tag = f"r{mark['epoch']}"
            else:
                continue                          # 累计没长 = 重复发射，不是一次调用
        else:
            mark["epoch"] += 1
            use = {k: int((last or {}).get(k) or 0) for k in FIELDS}
            tag = f"n{mark['epoch']}"
        if not any(use.values()):
            continue

        raw_in  = use["input_tokens"]
        cached  = use["cached_input_tokens"]
        cwrite  = use["cache_write_input_tokens"]
        raw_out = use["output_tokens"]
        reason  = use["reasoning_output_tokens"]
        # 拆包：cached 属于 input、reasoning 属于 output，不拆就会重复计
        inp = max(raw_in - cached, 0)
        outp = max(raw_out - reason, 0)

        start = boundary or ts
        duration = max(ts - start, 0)
        # 首字延迟＝首个可见产出（推理/正文）距请求起点；整轮没有可见产出时
        # 首个可见结果就是这次调用本身，退化为 duration
        ttft = max(min(first_out - start, duration), 0) if first_out else duration

        index += 1
        out.append({
            "id":                  f"codex:{session_id}:{tag}",
            "sessionId":           session_id,
            "ts":                  ts,
            "cwd":                 cwd,
            "workspacePath":       cwd,
            "vendor":              VENDOR,
            "model":               model,
            "rootSessionId":       session_id,
            "parentSessionId":     "",
            "delegationDepth":     0,
            "origin":              "main",
            "inputTokens":         inp,
            "outputTokens":        outp,
            "cacheReadTokens":     cached,
            "cacheWriteTokens":    cwrite,
            "reasoningTokens":     reason,
            "totalTokens":         inp + outp + cached + cwrite + reason,
            "calls":               1,
            "status":              "cancelled" if aborted else "success",
            "durationMs":          duration,
            "ttftMs":              ttft,
            "tokensPerSec":        round(raw_out / (duration / 1000), 6) if duration > 0 else 0.0,
            "contextPeakTokens":   int((total or {}).get("input_tokens") or raw_in),
            "contextWindowTokens": int(info.get("model_context_window") or 0),
            "turn":                index,
            "step":                1,
            "source":              SOURCE,
            "modelProvider":       provider,
            "recordedAt":          datetime.fromtimestamp(ts / 1000, timezone.utc)
                                           .isoformat().replace("+00:00", "Z"),
        })
        boundary, first_out = ts, 0

    # 回填在首个 turn_context 之前发出的 token_count 事件，确保不产出 unknown 模型
    fallback_model = first_seen_model or (session_models or {}).get(session_id) or _default_codex_model()
    if fallback_model and session_models is not None:
        session_models[session_id] = fallback_model
    cleaned = []
    for ev in out:
        if not ev["model"] or ev["model"].lower() == "unknown":
            if fallback_model:
                ev["model"] = fallback_model
            else:
                continue
        cleaned.append(ev)
    return cleaned


def collect(rebuild=False):
    os.makedirs(OUT_DIR, exist_ok=True)
    state = load_json(STATE, {})
    files = state.setdefault("codexFiles", {})
    marks = state.setdefault("codexMarks", {})
    session_models = state.setdefault("codexSessionModels", {})
    if rebuild:
        files.clear(); marks.clear(); session_models.clear()

    seen = set()
    if os.path.exists(SEEN):
        with open(SEEN, encoding="utf-8") as fh:
            seen = {ln.strip() for ln in fh if ln.strip()}

    written = 0
    with open(EVENTS, "a", encoding="utf-8", newline="\n") as out_fh, open(SEEN, "a", encoding="utf-8", newline="\n") as seen_fh:
        for path in sorted(rollouts(), key=os.path.basename):   # 文件名带 ISO 时间，排序即时序
            try:
                st = os.stat(path)
            except OSError:
                continue
            stamp = [st.st_size, int(st.st_mtime)]
            if files.get(path) == stamp:      # 结束的会话不会再变，直接跳过
                continue
            for event in parse(path, marks, session_models):
                if event["id"] in seen:
                    continue
                seen.add(event["id"])
                seen_fh.write(event["id"] + "\n")
                out_fh.write(json.dumps(event, ensure_ascii=False) + "\n")
                written += 1
            files[path] = stamp

    state["codexFiles"] = files
    state["codexMarks"] = marks
    state["codexSessionModels"] = session_models
    state["codexUpdatedAt"] = datetime.now(timezone.utc).isoformat()
    tmp = STATE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(state, fh, ensure_ascii=False, indent=2)
    os.replace(tmp, STATE)
    return written


if __name__ == "__main__":
    guard = acquire()
    if guard is None:
        print("另一个采集器正在运行，跳过")
        sys.exit(0)
    try:
        print(f"Codex 新增事件 {collect(rebuild='--rebuild' in sys.argv)} 条 -> {EVENTS}")
    finally:
        guard.close()
