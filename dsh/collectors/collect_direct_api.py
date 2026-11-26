#!/usr/bin/env python3
"""官方/聚合 API 直连用量采集器 —— 产出 DSH usage-analytics 兼容事件。

数据来源（全部只读，按全局 request_id 幂等去重）：
  1. 统一全局直连 API 追加日志：~/.claude-usage/direct-api-logs.jsonl
     （由直连脚本如 glm54_api_write.py 自动追加，也承接历史恢复沉淀记录）
  2. 项目磁盘回执：
     - ~/Downloads/肥鱼小镇2040_网文版/**/*.glm54_meta.json
     - ~/Downloads/AI小说文笔擂台赛/**/*_meta.json
     （自动跳过无 usage/usageMetadata 的 CLI 代理记录，如 SWE2_DevinMax，防止与 devin-cli-sessions 重复计账）

拆包口径（严密对齐 DSH 五项相加 schema）：
  - OpenAI / 智谱 / DeepSeek / DashScope / Moonshot 格式 (`usage`):
      cr = cached_tokens or prompt_cache_hit_tokens or 0
      cw = cache_write_tokens or cache_creation_input_tokens or 0
      inp = max(prompt_tokens - cr - cw, 0)
      rt = completion_tokens_details.reasoning_tokens or 0
      out = max(completion_tokens - rt, 0)
      totalTokens = inp + out + cr + cw + rt  (与 total_tokens 精确一致)
  - Gemini / AIHubMix 格式 (`usageMetadata`):
      cr = cachedContentTokenCount or 0
      inp = max(promptTokenCount - cr, 0)
      out = candidatesTokenCount  (Gemini 该字段不含思考 token)
      rt = thoughtsTokenCount
      cw = 0
      totalTokens = inp + out + cr + cw + rt  (与 totalTokenCount 精确一致)

用法:
  collect_direct_api.py                 采集增量并追加到 events.jsonl
  collect_direct_api.py --dry-run       干跑校验，只打印汇总与算术核验，不落盘
  collect_direct_api.py --harvest-brain 一次性从 Antigravity brain 日志捞回被覆写/测试的 GLM-5.4 直连记录并沉淀到 direct-api-logs.jsonl
"""
import glob
import hashlib
import json
import os
import re
import sys
import time
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

HOME     = os.path.expanduser("~")
OUT_DIR  = os.environ.get("CLAUDE_USAGE_DIR") or os.path.join(HOME, ".claude-usage")
EVENTS   = os.path.join(OUT_DIR, "events.jsonl")
STATE    = os.path.join(OUT_DIR, "state.json")
SEEN     = os.path.join(OUT_DIR, "seen.txt")
LOCK     = os.path.join(OUT_DIR, ".lock")
API_LOG  = os.path.join(OUT_DIR, "direct-api-logs.jsonl")

SOURCE    = "direct-api-meta"
ID_PREFIX = "direct-api:"

SCAN_SPECS = [
    (os.path.join(HOME, "Downloads", "肥鱼小镇2040_网文版"), "**/*.glm54_meta.json"),
    (os.path.join(HOME, "Downloads", "AI小说文笔擂台赛"), "**/*_meta.json"),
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


def _infer_vendor(rec):
    ep = str(rec.get("endpoint") or "").lower()
    if "bigmodel.cn" in ep:
        return "zhipu"
    if "api.deepseek.com" in ep:
        return "deepseek-official"
    if "moonshot.cn" in ep or "kimi.com" in ep:
        return "kimi-coding"
    if "dashscope.aliyuncs.com" in ep or "aliyuncs.com" in ep:
        return "aliyun-coding"
    if "aihubmix.com" in ep:
        return "aihubmix"
    if "openai.com" in ep:
        return "openai"
    if "anthropic.com" in ep:
        return "anthropic"
    if "openrouter.ai" in ep:
        return "openrouter"
    if "siliconflow.cn" in ep:
        return "siliconflow"
    if "minimax" in ep:
        return "minimax"
    # fallback by model / vendor field
    v = str(rec.get("vendor") or "").strip().lower()
    if "glm" in v or "zhipu" in v:
        return "zhipu"
    if "aliyun" in v or "qwen" in v:
        return "aliyun-coding"
    if "deepseek" in v:
        return "deepseek-official"
    if "kimi" in v:
        return "kimi-coding"
    if "aihubmix" in v:
        return "aihubmix"
    return "direct-api"


PAREN_EFFORT_RE = re.compile(
    r"\s*\(\s*(?:thinking|non-thinking|reasoning|non-reasoning|minimal|low|medium|high|xhigh|x-high|extra[\s-]+high|max(?:\s+fast)?)(?:\s+thinking)?\s*\)\s*$",
    re.IGNORECASE,
)
EFFORT_SUFFIX_RE = re.compile(
    r"(?:[:$](?:thinking|non-thinking|reasoning|non-reasoning|minimal|low|medium|high|xhigh|x-high|extra-high|max(?:-fast)?)|(?:-tiered)?-(?:minimal|low|medium|high|xhigh|x-high|extra-high)(?:-fast)?)$",
    re.IGNORECASE,
)
MAX_EFFORT_FAMILY_RE = re.compile(r"^(?:[a-z0-9_.-]+/+)?(?:swe-\d|claude-|gpt-|gemini-|codex-|o\d|glm-5)", re.IGNORECASE)
REASONING_TOGGLE_RE = re.compile(r"^(?:[a-z0-9_.-]+/+)?(?:claude-|gemini-|gpt-|grok-|deepseek-|glm-)", re.IGNORECASE)


def _strip_effort(raw):
    s = PAREN_EFFORT_RE.sub("", str(raw or "").strip()).strip()
    while s:
        nxt = EFFORT_SUFFIX_RE.sub("", s).strip()
        if MAX_EFFORT_FAMILY_RE.match(nxt):
            nxt = re.sub(r"-max(?:-fast)?$", "", nxt, flags=re.IGNORECASE).strip()
        if REASONING_TOGGLE_RE.match(nxt):
            nxt = re.sub(r"-(?:thinking|non-thinking|reasoning|non-reasoning)$", "", nxt, flags=re.IGNORECASE).strip()
        if nxt == s:
            break
        s = nxt
    return s


def _infer_model(rec):
    for k in ("model_returned", "model", "model_requested", "modelVersion"):
        v = _strip_effort(rec.get(k) or "")
        if v and v.lower() != "unknown":
            return v
    return ""


def _infer_workspace(rec, file_path=""):
    for candidate in (rec.get("cwd"), rec.get("workspacePath"), rec.get("output_path"), rec.get("out_path"), file_path):
        s = str(candidate or "").strip()
        if not s:
            continue
        for root_dir, _ in SCAN_SPECS:
            if s.startswith(root_dir):
                return root_dir
        if os.path.isabs(s):
            return s if os.path.isdir(s) else os.path.dirname(s)
    return ""


def _parse_ts_ms(rec, file_path=""):
    ts_raw = rec.get("ts")
    if isinstance(ts_raw, (int, float)) and ts_raw > 1_000_000_000_000:
        return int(ts_raw)
    if isinstance(ts_raw, (int, float)) and ts_raw > 1_000_000_000:
        return int(ts_raw * 1000)
    for k in ("timestamp", "created_at", "finished_at"):
        val = rec.get(k)
        if not val:
            continue
        s = str(val).strip()
        try:
            if "T" in s or s.endswith("Z") or "+" in s[10:]:
                return int(datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp() * 1000)
            # 本地时间字符串 "YYYY-MM-DD HH:MM:SS"
            dt = datetime.strptime(s[:19], "%Y-%m-%d %H:%M:%S").astimezone()
            return int(dt.timestamp() * 1000)
        except Exception:
            continue
    if file_path and os.path.exists(file_path):
        try:
            return int(os.path.getmtime(file_path) * 1000)
        except OSError:
            pass
    return 0


def _unpack_usage(rec):
    """严格拆包 usage / usageMetadata，返回 (inp, out, cr, cw, rt, raw_total) 或 None。"""
    u = rec.get("usage")
    um = rec.get("usageMetadata")
    # 兼容 Gemini usageMetadata 直接存放在 usageMetadata 或 usage 字段里的两种回执格式
    gem = um if (isinstance(um, dict) and (um.get("promptTokenCount") or um.get("candidatesTokenCount") or um.get("totalTokenCount"))) else (
        u if (isinstance(u, dict) and (u.get("promptTokenCount") or u.get("candidatesTokenCount") or u.get("totalTokenCount"))) else None
    )
    if gem is not None:
        p = max(int(gem.get("promptTokenCount") or 0), 0)
        cr = max(int(gem.get("cachedContentTokenCount") or 0), 0)
        inp = max(p - cr, 0)
        out = max(int(gem.get("candidatesTokenCount") or 0), 0)
        rt = max(int(gem.get("thoughtsTokenCount") or 0), 0)
        cw = 0
        raw_total = int(gem.get("totalTokenCount") or (inp + out + cr + cw + rt))
        return inp, out, cr, cw, rt, raw_total

    if isinstance(u, dict) and u:
        # Anthropic Messages 格式（input_tokens / output_tokens）
        if "input_tokens" in u or "output_tokens" in u:
            inp = max(int(u.get("input_tokens") or 0), 0)
            out = max(int(u.get("output_tokens") or 0), 0)
            cr = max(int(u.get("cache_read_input_tokens") or 0), 0)
            cw = max(int(u.get("cache_creation_input_tokens") or 0), 0)
            rt = 0
            raw_total = inp + out + cr + cw + rt
            if raw_total == 0:
                return None
            return inp, out, cr, cw, rt, raw_total

        # OpenAI / 智谱 / DeepSeek / DashScope / Moonshot 格式
        p = max(int(u.get("prompt_tokens") or 0), 0)
        c = max(int(u.get("completion_tokens") or 0), 0)
        if p == 0 and c == 0 and int(u.get("total_tokens") or 0) == 0:
            return None
        p_det = u.get("prompt_tokens_details") or {}
        c_det = u.get("completion_tokens_details") or {}
        cr = max(int(p_det.get("cached_tokens") or u.get("prompt_cache_hit_tokens") or 0), 0)
        cw = max(int(p_det.get("cache_write_tokens") or u.get("cache_creation_input_tokens") or 0), 0)
        # 防止极端情况下 cr+cw > p
        if cr + cw > p:
            cw = max(p - cr, 0)
        inp = max(p - cr - cw, 0)
        rt = max(int(c_det.get("reasoning_tokens") or 0), 0)
        if rt > c:
            rt = c
        out = max(c - rt, 0)
        raw_total = int(u.get("total_tokens") or (p + c))
        return inp, out, cr, cw, rt, raw_total

    return None


def record_to_event(rec, file_path="", source_override=None):
    # 明确跳过走 CLI（如 Devin CLI）而无直连 API usage 的回执，防止与 CLI 采集器重复计账
    if not isinstance(rec, dict):
        return None
    if rec.get("entry_type") and not rec.get("usage") and not rec.get("usageMetadata"):
        return None

    unpacked = _unpack_usage(rec)
    if unpacked is None:
        return None
    inp, out, cr, cw, rt, raw_total = unpacked
    total = inp + out + cr + cw + rt
    if total <= 0:
        return None

    ts = _parse_ts_ms(rec, file_path)
    if ts <= 0:
        return None

    vendor = _infer_vendor(rec)
    model = _infer_model(rec)
    if not model:
        return None
    req_id = str(rec.get("request_id") or rec.get("responseId") or rec.get("id") or "").strip()
    if not req_id:
        # 仅对确无 request_id 的单次记录做确定性指纹
        sig = f"{vendor}|{model}|{ts}|{inp}|{out}|{cr}|{cw}|{rt}|{rec.get('output_path') or rec.get('out_path') or file_path}"
        req_id = "h" + hashlib.sha256(sig.encode("utf-8")).hexdigest()[:16]

    ev_id = f"{ID_PREFIX}{vendor}:{req_id}"
    ws = _infer_workspace(rec, file_path)
    tag = str(rec.get("tag") or "").strip()
    session_key = tag or (os.path.basename(ws) if ws else vendor)
    sid = f"direct-api-{vendor}-{session_key}"

    elapsed_s = rec.get("elapsed_seconds")
    if elapsed_s is None:
        elapsed_s = rec.get("elapsed_s")
    dur_ms = int(round(float(elapsed_s) * 1000)) if isinstance(elapsed_s, (int, float)) and elapsed_s >= 0 else 0

    ttft_s = rec.get("ttft_reason_seconds")
    if ttft_s is None:
        ttft_s = rec.get("ttft_reason_s")
    if ttft_s is None:
        ttft_s = rec.get("ttft_thought_s")
    if ttft_s is None:
        ttft_s = rec.get("ttft_content_seconds")
    if ttft_s is None:
        ttft_s = rec.get("ttft_content_s")
    ttft_ms = int(round(float(ttft_s) * 1000)) if isinstance(ttft_s, (int, float)) and ttft_s >= 0 else None

    comp_total = out + rt
    tps = rec.get("tok_per_sec")
    if tps is None and dur_ms > 0 and comp_total > 0:
        tps = round(comp_total / (dur_ms / 1000.0), 4)

    finish = str(rec.get("finish_reason") or rec.get("finishReason") or "stop").lower()
    rc = rec.get("rc")
    ok_finishes = {"stop", "end_turn", "max_tokens", "length", ""}
    status = "success" if (finish in ok_finishes and (rc is None or rc == 0)) else "error"

    return {
        "id": ev_id,
        "sessionId": sid,
        "ts": ts,
        "cwd": ws,
        "workspacePath": ws,
        "vendor": vendor,
        "model": model,
        "rootSessionId": sid,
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
        "durationMs": dur_ms,
        "ttftMs": ttft_ms,
        "tokensPerSec": tps,
        "contextPeakTokens": inp + cr + cw,
        "contextWindowTokens": 0,
        "turn": 0,
        "step": 0,
        "source": source_override or SOURCE,
        "recordedAt": datetime.fromtimestamp(ts / 1000.0, timezone.utc).isoformat().replace("+00:00", "Z"),
        "_rawTotalCheck": raw_total,
    }


def harvest_brain_glm54():
    """一次性从 Antigravity brain 日志捞回所有带 request_id+usage 的 glm54_api_write.py 回执，
    幂等追加沉淀到 ~/.claude-usage/direct-api-logs.jsonl（避免后续重复扫盘）。"""
    brain = Path(HOME) / ".gemini" / "antigravity" / "brain"
    if not brain.is_dir():
        return 0

    existing_rids = set()
    if os.path.exists(API_LOG):
        with open(API_LOG, "r", encoding="utf-8", errors="replace") as fh:
            for ln in fh:
                try:
                    d = json.loads(ln)
                    if d.get("request_id"):
                        existing_rids.add(str(d["request_id"]))
                except Exception:
                    continue

    found = {}
    decoder = json.JSONDecoder()

    def _scan_text(txt):
        if "prompt_tokens" not in txt or "glm-5.4" not in txt:
            return
        idx = txt.find("{")
        while idx != -1:
            window = txt[idx:idx + 500]
            if '"request_id"' in window and '"glm-5.4"' in window:
                try:
                    obj, end = decoder.raw_decode(txt, idx)
                    if isinstance(obj, dict) and obj.get("request_id") and isinstance(obj.get("usage"), dict):
                        rid = str(obj["request_id"])
                        if rid not in existing_rids and rid not in found:
                            found[rid] = obj
                    idx = max(idx + 1, end)
                    continue
                except Exception:
                    pass
            idx = txt.find("{", idx + 1)

    def _walk_val(v):
        if isinstance(v, str):
            _scan_text(v)
        elif isinstance(v, dict):
            if v.get("request_id") and isinstance(v.get("usage"), dict) and "glm-5.4" in str(v.get("model_returned") or v.get("model") or ""):
                rid = str(v["request_id"])
                if rid not in existing_rids and rid not in found:
                    found[rid] = v
            for vv in v.values():
                _walk_val(vv)
        elif isinstance(v, list):
            for vv in v:
                _walk_val(vv)

    for root, _dirs, files in os.walk(brain):
        for fn in files:
            if fn not in ("output.txt", "transcript.jsonl", "transcript_full.jsonl"):
                continue
            fp = os.path.join(root, fn)
            try:
                txt = open(fp, "r", encoding="utf-8", errors="replace").read()
            except OSError:
                continue
            if "glm-5.4" not in txt or "prompt_tokens" not in txt:
                continue
            if fn.endswith(".jsonl"):
                for ln in txt.splitlines():
                    if "glm-5.4" not in ln or "prompt_tokens" not in ln:
                        continue
                    try:
                        _walk_val(json.loads(ln))
                    except Exception:
                        continue
            else:
                _scan_text(txt)

    if found:
        os.makedirs(OUT_DIR, exist_ok=True)
        with open(API_LOG, "a", encoding="utf-8", newline="\n") as fh:
            for rid in sorted(found):
                rec = dict(found[rid])
                rec.setdefault("_recovered_from", "antigravity-brain-stdout")
                fh.write(json.dumps(rec, ensure_ascii=False, separators=(",", ":")) + "\n")
    return len(found)


def iter_all_records():
    # 1. 全局直连 API 日志（含自动实时记账 + 历史沉淀）
    if os.path.isfile(API_LOG):
        with open(API_LOG, "r", encoding="utf-8", errors="replace") as fh:
            for ln in fh:
                ln = ln.strip()
                if not ln:
                    continue
                try:
                    rec = json.loads(ln)
                    yield rec, API_LOG, "direct-api-log"
                except Exception:
                    continue

    # 2. 磁盘上的各项目直连回执 JSON
    for root_dir, pattern in SCAN_SPECS:
        if not os.path.isdir(root_dir):
            continue
        for fp in sorted(glob.glob(os.path.join(root_dir, pattern), recursive=True)):
            try:
                with open(fp, "r", encoding="utf-8", errors="replace") as fh:
                    rec = json.load(fh)
                yield rec, fp, SOURCE
            except Exception:
                continue


def collect(dry_run=False):
    os.makedirs(OUT_DIR, exist_ok=True)
    seen = set()
    if os.path.exists(SEEN):
        with open(SEEN, "r", encoding="utf-8") as fh:
            seen = {ln.strip() for ln in fh if ln.strip()}

    added = 0
    mismatches = []
    by_vm = defaultdict(lambda: {"calls": 0, "in": 0, "out": 0, "cr": 0, "cw": 0, "rt": 0, "tot": 0})
    local_seen = set()

    out_fh = None if dry_run else open(EVENTS, "a", encoding="utf-8", newline="\n")
    seen_fh = None if dry_run else open(SEEN, "a", encoding="utf-8", newline="\n")
    try:
        for rec, fp, src in iter_all_records():
            ev = record_to_event(rec, fp, source_override=src)
            if not ev:
                continue
            raw_tot = ev.pop("_rawTotalCheck", ev["totalTokens"])
            ev_id = ev["id"]
            if ev_id in seen or ev_id in local_seen:
                continue
            local_seen.add(ev_id)
            if raw_tot != ev["totalTokens"]:
                mismatches.append((ev_id, ev["totalTokens"], raw_tot))
            b = by_vm[(ev["vendor"], ev["model"])]
            b["calls"] += 1
            b["in"] += ev["inputTokens"]
            b["out"] += ev["outputTokens"]
            b["cr"] += ev["cacheReadTokens"]
            b["cw"] += ev["cacheWriteTokens"]
            b["rt"] += ev["reasoningTokens"]
            b["tot"] += ev["totalTokens"]

            if not dry_run:
                seen.add(ev_id)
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
        state["directApiUpdatedAt"] = datetime.now(timezone.utc).isoformat()
        state["directApiLastAdded"] = added
        tmp = STATE + ".tmp"
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump(state, fh, ensure_ascii=False)
        os.replace(tmp, STATE)

    if dry_run:
        print(f"[DRY-RUN direct-api] 待新增 {added} 条事件，算术核验差异数={len(mismatches)}")
        for (v, m), b in sorted(by_vm.items()):
            print(f"  {v:<18} {m:<22} calls={b['calls']:>4}  in={b['in']:>10,}  cr={b['cr']:>8,}  cw={b['cw']:>6,}  out={b['out']:>10,}  rt={b['rt']:>10,}  total={b['tot']:>11,}")
        if mismatches:
            print("  MISMATCHES:", mismatches[:5])
    return added


if __name__ == "__main__":
    dry = "--dry-run" in sys.argv
    if "--harvest-brain" in sys.argv:
        guard = acquire()
        if guard is None:
            print("另一个采集器正在运行，跳过")
            sys.exit(0)
        try:
            h = harvest_brain_glm54()
            print(f"从 Antigravity brain 捞回并沉淀 {h} 条 GLM-5.4 直连记录 -> {API_LOG}")
        finally:
            guard.close()
        sys.exit(0)

    if dry:
        collect(dry_run=True)
        sys.exit(0)

    guard = acquire()
    if guard is None:
        print("另一个采集器正在运行，跳过")
        sys.exit(0)
    try:
        n = collect(dry_run=False)
        print(f"Direct API 新增事件 {n} 条 -> {EVENTS}")
    finally:
        guard.close()
