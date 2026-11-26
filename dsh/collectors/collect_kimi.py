#!/usr/bin/env python3
"""Kimi 桌面 App & Kimi Code CLI 用量采集器。

涵盖三处本地目录（均只读，全局 uuid 幂等去重）：
1. Kimi 桌面 App 内嵌 daimon 运行时（vendor="kimi-app", source="kimi-app-wire"）：
     ~/Library/Application Support/kimi-desktop/daimon-share/daimon/runtime/kimi-code/home/sessions/**/wire.jsonl
2. Kimi Code 独立 CLI（vendor="kimi-coding", source="kimi-code-wire"）：
     ~/.kimi-code/sessions/**/wire.jsonl
3. 老版 protocol 1.10（vendor="kimi-app", source="kimi-app-wire-legacy"）：
     ~/.kimi/sessions/*/*/wire.jsonl

口径（实测验证，勿改）：
- `step.end` 与紧随其后的 `usage.record` 是同一次调用的两条记录，数值完全相同，
  两个都记就翻倍。这里只认 step.end；模型按以下优先级精准解析并剥离 `kimi-code/` 前缀：
    1) 紧随的 `usage.record.model`
    2) 同 turn 的 `turn.ended.modelSteps` / `turn.ended.replyModel.model`
    3) 会话头 `profile.bind.modelAlias`（持久化到 state.json 支持增量续读）
- `usageScope` 只有 turn（增量），没有累计值，不存在高水位虚高。
- step.end 的 uuid 全局唯一，直接做去重键（kimi:<uuid>）。

与另外几个采集器共用 events.jsonl / seen.txt / .lock；投递由 collect.py --upload 统一做。
"""
import glob
import json
import os
import re
import sys
from collections import defaultdict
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


def _cli_roots():
    """独立安装的 Kimi Code CLI 数据根（~/.kimi-code/sessions）。"""
    override = os.environ.get("KIMI_CODE_DIR")
    if override:
        return [override]
    return [os.path.join(HOME, ".kimi-code", "sessions")]


SESSION_GLOB = os.path.join(
    "daimon-share", "daimon", "runtime", "kimi-code", "home", "sessions",
    "**", "wire.jsonl",
)
CLI_SESSION_GLOB = os.path.join("**", "wire.jsonl")


def _legacy_roots():
    """老版 kimi-code 的会话根（2026-06 之前）。"""
    override = os.environ.get("KIMI_LEGACY_DIR")
    if override:
        return [override]
    return [os.path.join(HOME, ".kimi", "sessions")]


LEGACY_GLOB = os.path.join("*", "*", "wire.jsonl")

VENDOR = "kimi-app"          # 桌面 App
VENDOR_CLI = "kimi-coding"   # 独立 Kimi Code CLI（直接命中 DSH kimi-coding 定价）
SOURCE = "kimi-app-wire"
SOURCE_CLI = "kimi-code-wire"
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
        for p in sorted(glob.glob(os.path.join(root, SESSION_GLOB), recursive=True)):
            yield p, VENDOR, SOURCE


def cli_wire_files():
    for root in _cli_roots():
        if not root or not os.path.isdir(root):
            continue
        for p in sorted(glob.glob(os.path.join(root, CLI_SESSION_GLOB), recursive=True)):
            yield p, VENDOR_CLI, SOURCE_CLI


def legacy_files():
    for root in _legacy_roots():
        if not root or not os.path.isdir(root):
            continue
        for p in sorted(glob.glob(os.path.join(root, LEGACY_GLOB))):
            yield p


WD_RE = re.compile(r"^wd_(.+)_[0-9a-f]{8,}$")


PAREN_EFFORT_RE = re.compile(
    r"\s*\(\s*(?:thinking|non-thinking|reasoning|non-reasoning|minimal|low|medium|high|xhigh|x-high|extra[\s-]+high|max(?:\s+fast)?)(?:\s+thinking)?\s*\)\s*$",
    re.IGNORECASE,
)
EFFORT_SUFFIX_RE = re.compile(
    r"(?:[:$](?:thinking|non-thinking|reasoning|non-reasoning|minimal|low|medium|high|xhigh|x-high|extra-high|max(?:-fast)?)|(?:-tiered)?-(?:minimal|low|medium|high|xhigh|x-high|extra-high)(?:-fast)?)$",
    re.IGNORECASE,
)


def _clean_model(raw):
    s = str(raw or "").strip()
    if not s or s.lower() == "unknown":
        return None
    if s.startswith("kimi-code/"):
        s = s[len("kimi-code/"):]
    s = PAREN_EFFORT_RE.sub("", s).strip()
    while s:
        nxt = EFFORT_SUFFIX_RE.sub("", s).strip()
        if nxt == s:
            break
        s = nxt
    if s == "k3":
        return "kimi-k3"
    return s or None


def _legacy_default_model():
    """老版 ~/.kimi/sessions (protocol 1.10) 不在单条 StatusUpdate 里写 model，
    但 kimi_cli 运行时固定读取 ~/.kimi/config.toml 的 default_model（默认 kimi-for-coding）。"""
    cfg = os.path.join(HOME, ".kimi", "config.toml")
    try:
        with open(cfg, "r", encoding="utf-8", errors="ignore") as fh:
            for ln in fh:
                s = ln.strip()
                if s.startswith("default_model") and "=" in s:
                    _, v = s.split("=", 1)
                    val = _clean_model(v.strip().strip('"').strip("'"))
                    if val:
                        return val
    except OSError:
        pass
    return "kimi-for-coding"


def _peek_profile_model(path):
    """增量续读时若缓存无模型，快速扫描文件前 30 行提取 profile.bind.modelAlias。"""
    try:
        with open(path, "r", encoding="utf-8", errors="replace") as fh:
            for _ in range(30):
                ln = fh.readline()
                if not ln:
                    break
                if "profile.bind" not in ln and "modelAlias" not in ln:
                    continue
                try:
                    d = json.loads(ln)
                except Exception:
                    continue
                if d.get("type") == "profile.bind":
                    m = _clean_model(d.get("modelAlias") or d.get("model"))
                    if m:
                        return m
    except OSError:
        pass
    return None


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


def to_event(step, model, workspace, conv, agent, vendor=VENDOR, source=SOURCE):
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
    default_model = "kimi-for-coding" if vendor == VENDOR_CLI else "k3-agent"
    return {
        "id": ID_PREFIX + str(step.get("uuid")),
        "sessionId": sid + ("-" + agent if is_sub else ""),
        "ts": int(step.get("_time") or 0),
        "cwd": workspace,
        "workspacePath": workspace,
        "vendor": vendor,
        "model": _clean_model(model) or default_model,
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
        "source": source,
        "recordedAt": datetime.now(timezone.utc).isoformat(),
    }


def legacy_to_event(payload, ts_sec, workspace, conv, agent, default_model="kimi-for-coding"):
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
        "model": _clean_model(payload.get("model")) or default_model,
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


def legacy_rows(rows, workspace, conv, default_model="kimi-for-coding"):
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
                yield legacy_to_event(pl, ts, workspace, conv, "main", default_model)
        elif t == "SubagentEvent":
            outer = m.get("payload") or {}
            ev = outer.get("event") or {}
            if ev.get("type") != "StatusUpdate":
                continue
            pl = ev.get("payload") or {}
            if pl.get("token_usage"):
                yield legacy_to_event(pl, ts, workspace, conv, outer.get("agent_id") or "sub", default_model)


def collect(rebuild=False, dry_run=False):
    files = list(wire_files()) + list(cli_wire_files())
    legacy = list(legacy_files())
    if not files and not legacy:
        return 0
    os.makedirs(OUT_DIR, exist_ok=True)
    state = load_json(STATE, {})
    marks = {} if (rebuild or dry_run) else dict(state.get("kimiMarks") or {})
    file_models = {} if (rebuild or dry_run) else dict(state.get("kimiFileModels") or {})
    seen = set()
    if os.path.exists(SEEN):
        with open(SEEN, "r", encoding="utf-8") as fh:
            seen = {ln.strip() for ln in fh if ln.strip()}

    added = 0
    by_vm = defaultdict(lambda: {"calls": 0, "in": 0, "cr": 0, "cw": 0, "out": 0, "tot": 0})
    out_fh = None if dry_run else open(EVENTS, "a", encoding="utf-8", newline="\n")
    seen_fh = None if dry_run else open(SEEN, "a", encoding="utf-8", newline="\n")
    try:
        for path, vendor, source in files:
            workspace, conv, agent = parse_path(path)
            try:
                rows, mark = iter_events(path, int(marks.get(path) or 0))
            except OSError:
                continue
            if not rows:
                marks[path] = mark
                continue

            # 预扫描本批行里的 profile.bind / turn.ended / usage.record 模型信息
            bound_model = file_models.get(path)
            turn_step_model = {}
            turn_reply_model = {}
            for d in rows:
                t = d.get("type")
                if t == "profile.bind":
                    bm = _clean_model(d.get("modelAlias") or d.get("model"))
                    if bm:
                        bound_model = bm
                elif t == "turn.ended":
                    tid = str(d.get("turnId"))
                    rm = _clean_model((d.get("replyModel") or {}).get("model"))
                    if rm:
                        turn_reply_model[tid] = rm
                    for ms in (d.get("modelSteps") or []):
                        mm = _clean_model(ms.get("model"))
                        if mm and ms.get("step") is not None:
                            turn_step_model[(tid, int(ms["step"]))] = mm
            if not bound_model:
                bound_model = _peek_profile_model(path)
            if bound_model:
                file_models[path] = bound_model

            for i, d in enumerate(rows):
                if d.get("type") != "context.append_loop_event":
                    continue
                ev = d.get("event") or {}
                if ev.get("type") != "step.end" or not ev.get("usage"):
                    continue
                # model 优先从紧跟着的 usage.record 取，再回退 turn.ended / profile.bind
                nxt = rows[i + 1] if i + 1 < len(rows) else {}
                tid = str(ev.get("turnId"))
                st_no = int(ev.get("step") or 0) if str(ev.get("step") or "0").isdigit() else 0
                model = (
                    (_clean_model(nxt.get("model")) if nxt.get("type") == "usage.record" else None)
                    or turn_step_model.get((tid, st_no))
                    or turn_reply_model.get(tid)
                    or bound_model
                )
                ev = dict(ev)
                ev["_time"] = d.get("time") or 0
                item = to_event(ev, model, workspace, conv, agent, vendor=vendor, source=source)
                if not item["id"] or item["id"] == ID_PREFIX + "None":
                    continue
                if item["id"] in seen:
                    continue
                seen.add(item["id"])
                b = by_vm[(item["vendor"], item["model"], item["source"])]
                b["calls"] += 1
                b["in"] += item["inputTokens"]
                b["cr"] += item["cacheReadTokens"]
                b["cw"] += item["cacheWriteTokens"]
                b["out"] += item["outputTokens"]
                b["tot"] += item["totalTokens"]
                if not dry_run:
                    seen_fh.write(item["id"] + "\n")
                    out_fh.write(json.dumps(item, ensure_ascii=False, separators=(",", ":")) + "\n")
                added += 1
            marks[path] = mark

        # 老版目录（protocol 1.10）。共用 marks 水位表，路径不同不会撞。
        legacy_model = _legacy_default_model()
        for path in legacy:
            parts = path.replace("\\", "/").split("/")
            workspace = parts[-3] if len(parts) >= 3 else ""
            conv = parts[-2] if len(parts) >= 2 else ""
            try:
                rows, mark = iter_events(path, int(marks.get(path) or 0))
            except OSError:
                continue
            for item in legacy_rows(rows, workspace, conv, default_model=legacy_model):
                if not item["id"] or item["id"] == ID_PREFIX + "None":
                    continue
                if item["id"] in seen:
                    continue
                seen.add(item["id"])
                b = by_vm[(item["vendor"], item["model"], item["source"])]
                b["calls"] += 1
                b["in"] += item["inputTokens"]
                b["cr"] += item["cacheReadTokens"]
                b["cw"] += item["cacheWriteTokens"]
                b["out"] += item["outputTokens"]
                b["tot"] += item["totalTokens"]
                if not dry_run:
                    seen_fh.write(item["id"] + "\n")
                    out_fh.write(json.dumps(item, ensure_ascii=False, separators=(",", ":")) + "\n")
                added += 1
            marks[path] = mark
    finally:
        if out_fh:
            out_fh.close()
        if seen_fh:
            seen_fh.close()

    if not dry_run:
        state["kimiMarks"] = marks
        state["kimiFileModels"] = file_models
        state["kimiUpdatedAt"] = datetime.now(timezone.utc).isoformat()
        tmp = STATE + ".tmp"
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump(state, fh, ensure_ascii=False)
        os.replace(tmp, STATE)
    else:
        print(f"[DRY-RUN kimi] 待新增 {added} 条事件")
        for (v, m, s), b in sorted(by_vm.items()):
            print(f"  {v}/{m} ({s}): calls={b['calls']} in={b['in']:,} cr={b['cr']:,} cw={b['cw']:,} out={b['out']:,} total={b['tot']:,}")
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
        print("Kimi App & Code 新增事件 %d 条 -> %s" % (n, EVENTS))
    finally:
        guard.close()
