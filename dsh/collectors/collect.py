#!/usr/bin/env python3
"""
Claude Code 用量采集器 —— 输出 DSH usage-analytics 兼容的 events.jsonl。

设计约束:
  * 零第三方依赖，只用标准库；macOS / Linux / Windows 通用
  * 不写入、不读取 DSH 的任何文件（DSH 是中枢网关，此处只做外围设备）
  * 不硬编码任何绝对路径与版本号，全部从 HOME 推导
  * JSONL 追加写，增量续读，可重复执行不产生重复事件

用法:
  collect.py            采集增量并追加到 events.jsonl
  collect.py --rebuild  清空状态全量重建
  collect.py --report   按天/模型汇总（含按官方原价折算的等价成本）
"""
import glob, json, os, re, sys, time, urllib.error, urllib.request
from datetime import datetime, timezone

HOME       = os.path.expanduser("~")
CLAUDE_DIR = os.environ.get("CLAUDE_CONFIG_DIR") or os.path.join(HOME, ".claude")
OUT_DIR    = os.environ.get("CLAUDE_USAGE_DIR")  or os.path.join(HOME, ".claude-usage")
EVENTS     = os.path.join(OUT_DIR, "events.jsonl")
LOCK       = os.path.join(OUT_DIR, ".lock")
CONFIG     = os.path.join(OUT_DIR, "config.json")
STATE      = os.path.join(OUT_DIR, "state.json")
SEEN       = os.path.join(OUT_DIR, "seen.txt")
CATALOG    = os.path.join(OUT_DIR, "catalog.json")

VENDOR = "anthropic-subscription"          # 桌面端 Code tab：OAuth 直连官方，订阅计费
VENDOR_BY_ENTRYPOINT = {                   # 其它入口未必是订阅，别一律算进订阅额度
    "claude-desktop": "anthropic-subscription",
}
VENDOR_FALLBACK = "claude-code-other"
SOURCE = "claude-code-jsonl"
OK_STOPS = {"end_turn", "tool_use", "max_tokens", "stop_sequence", None, ""}


UUID_RE = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
PAREN_EFFORT_RE = re.compile(
    r"\s*\(\s*(?:thinking|non-thinking|reasoning|non-reasoning|minimal|low|medium|high|xhigh|x-high|extra[\s-]+high|max(?:\s+fast)?)(?:\s+thinking)?\s*\)\s*$",
    re.IGNORECASE,
)
EFFORT_SUFFIX_RE = re.compile(
    r"(?:[:$](?:thinking|non-thinking|reasoning|non-reasoning|minimal|low|medium|high|xhigh|x-high|extra-high|max(?:-fast)?)|(?:-tiered)?-(?:thinking|non-thinking|reasoning|non-reasoning|minimal|low|medium|high|xhigh|x-high|extra-high|max(?:-fast)?))$",
    re.IGNORECASE,
)


def _strip_effort(raw):
    s = PAREN_EFFORT_RE.sub("", str(raw or "").strip()).strip()
    while s:
        nxt = EFFORT_SUFFIX_RE.sub("", s).strip()
        if nxt == s:
            break
        s = nxt
    return s


def desktop_roots():
    """Claude 桌面端数据目录，三平台探测，不存在就跳过。"""
    for c in (os.path.join(HOME, "Library", "Application Support", "Claude"),
              os.path.join(os.environ.get("APPDATA", ""), "Claude"),
              os.path.join(HOME, ".config", "Claude")):
        if c and os.path.isdir(c):
            yield c


def account_map():
    """sessionId -> (accountUuid, organizationUuid)。路径段顺序用当前登录态校准。"""
    known_acct = (load_json(os.path.join(HOME, ".claude.json"), {})
                  .get("oauthAccount") or {})
    amap = {}
    for root in desktop_roots():
        base = os.path.join(root, "claude-code-sessions")
        for path in glob.glob(os.path.join(base, "*", "*", "*.json")):
            rel = os.path.relpath(path, base).split(os.sep)
            if len(rel) < 3:
                continue
            a, b = rel[0], rel[1]
            # 目录层级顺序在不同版本里出现过对调，用已知账号校准
            if known_acct.get("organizationUuid") == a and known_acct.get("accountUuid") == b:
                a, b = b, a
            try:
                txt = open(path, encoding="utf-8", errors="ignore").read()
            except OSError:
                continue
            for sid in set(UUID_RE.findall(txt)):
                if sid not in (a, b):
                    amap.setdefault(sid, (a, b))
    return amap, known_acct


try:                                   # POSIX
    import fcntl

    def _try_lock(fh):
        try:
            fcntl.flock(fh.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
            return True
        except OSError:
            return False
except ImportError:                    # Windows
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
    """hook 会并发触发；拿不到锁就直接退出，数据留给持锁的那个进程一起采。
    锁随文件描述符释放，进程崩溃不会留下死锁。"""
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


def context_window(models, model):
    """最长前缀匹配，与 DSH 的 pricing 匹配规则保持一致；未知模型用 _default 兜底。"""
    best, best_len = int(models.get("_default") or 200000), -1
    for key, val in models.items():
        if key.startswith("_") or not isinstance(val, int):
            continue
        if model.startswith(key) and len(key) > best_len:
            best, best_len = val, len(key)
    return best


def to_ms(iso):
    if not iso:
        return 0
    try:
        return int(datetime.fromisoformat(iso.replace("Z", "+00:00")).timestamp() * 1000)
    except Exception:
        return 0


def session_files():
    root = os.path.join(CLAUDE_DIR, "projects")
    for dirpath, _dirs, names in os.walk(root):
        for name in names:
            if name.endswith(".jsonl"):
                yield os.path.join(dirpath, name)


def flush_group(group, prev_ts, turn, step, models, amap, cur):
    """把同一 message.id 的多行折叠成一条事件。多行同 usage，必须去重。"""
    head, tail = group[0], group[-1]
    msg   = head.get("message") or {}
    usage = msg.get("usage") or {}

    inp    = int(usage.get("input_tokens") or 0)
    out    = int(usage.get("output_tokens") or 0)
    cread  = int(usage.get("cache_read_input_tokens") or 0)
    cwrite = int(usage.get("cache_creation_input_tokens") or 0)
    reason = 0  # Claude API 不单列 thinking token，已计入 output

    ts_first = to_ms(head.get("timestamp"))
    ts_last  = to_ms(tail.get("timestamp"))
    start    = prev_ts or ts_first
    duration = max(ts_last - start, 0)
    ttft     = max(min(ts_first - start, duration), 0)

    stop = msg.get("stop_reason")
    status = "success" if stop in OK_STOPS else ("blocked" if stop == "refusal" else "error")

    sid    = head.get("sessionId") or ""
    acct, org = amap.get(sid, ("", ""))
    if acct:
        src = "desktop-session-map"
    elif cur.get("accountUuid"):
        acct, org, src = cur["accountUuid"], cur.get("organizationUuid", ""), "current-login"
    else:
        src = "unknown"
    email = cur.get("emailAddress", "") if acct == cur.get("accountUuid") else ""
    side   = bool(head.get("isSidechain"))
    raw_model = _strip_effort(msg.get("model") or "")
    if not raw_model or raw_model.lower() == "unknown":
        # 合成错误消息若无模型且 0 token 直接跳过，避免污染账本
        if inp + out + cread + cwrite == 0:
            return None
        raw_model = "claude-code-default"
    model  = raw_model
    cwd    = head.get("cwd") or ""

    return {
        "id":                  msg.get("id") or head.get("requestId") or f"{sid}:{ts_last}",
        "sessionId":           sid,
        "ts":                  ts_last,
        "cwd":                 cwd,
        "workspacePath":       cwd,
        "vendor":              VENDOR_BY_ENTRYPOINT.get(head.get("entrypoint") or "", VENDOR_FALLBACK),
        "model":               model,
        "rootSessionId":       sid,
        "parentSessionId":     sid if side else "",
        "delegationDepth":     1 if side else 0,
        "origin":              "subagent" if side else "main",
        "inputTokens":         inp,
        "outputTokens":        out,
        "cacheReadTokens":     cread,
        "cacheWriteTokens":    cwrite,
        "reasoningTokens":     reason,
        "totalTokens":         inp + out + cread + cwrite + reason,
        "calls":               1,
        "status":              status,
        "durationMs":          duration,
        "ttftMs":              ttft,
        "tokensPerSec":        round(out / (duration / 1000), 6) if duration > 0 else 0.0,
        "contextPeakTokens":   inp + cread + cwrite,
        "contextWindowTokens": context_window(models, model),
        "turn":                turn,
        "step":                step,
        "accountUuid":         acct,
        "organizationUuid":    org,
        "accountEmail":        email,
        "accountSource":       src,
        "source":              SOURCE,
        "recordedAt":          datetime.fromtimestamp(ts_last / 1000, timezone.utc)
                                       .isoformat().replace("+00:00", "Z"),
    }


def collect(rebuild=False):
    os.makedirs(OUT_DIR, exist_ok=True)
    models = load_json(CATALOG, {}).get("models", {})
    amap, cur = account_map()
    state  = {} if rebuild else load_json(STATE, {})
    files  = state.setdefault("files", {})
    if rebuild and os.path.exists(EVENTS):
        os.remove(EVENTS)

    seen = set()
    if rebuild:
        if os.path.exists(SEEN):
            os.remove(SEEN)
    elif os.path.exists(SEEN):
        with open(SEEN, "r", encoding="utf-8") as fh:
            seen = {ln.strip() for ln in fh if ln.strip()}

    written = 0
    out_fh  = open(EVENTS, "a", encoding="utf-8", newline="\n")
    seen_fh = open(SEEN, "a", encoding="utf-8", newline="\n")
    try:
        for path in session_files():
            st = files.get(path) or {"offset": 0, "prev_ts": 0, "turn": 0, "step": 0}
            try:
                size = os.path.getsize(path)
            except OSError:
                continue
            if size < st["offset"]:          # 文件被截断/轮转，重来
                st = {"offset": 0, "prev_ts": 0, "turn": 0, "step": 0}
            if size == st["offset"]:
                files[path] = st
                continue

            with open(path, "r", encoding="utf-8", errors="ignore") as fh:
                fh.seek(st["offset"])
                group, group_key, group_start = [], None, fh.tell()
                prev_ts, turn, step = st["prev_ts"], st["turn"], st["step"]
                consumed = st["offset"]

                def emit(g):
                    nonlocal prev_ts, step, written
                    ev = flush_group(g, prev_ts, turn, step, models, amap, cur)
                    prev_ts = ev["ts"]
                    if ev["id"] in seen:      # 同一次 API 调用可能被复制进多个会话文件
                        return
                    seen.add(ev["id"])
                    seen_fh.write(ev["id"] + "\n")
                    out_fh.write(json.dumps(ev, ensure_ascii=False) + "\n")
                    written += 1

                while True:
                    pos_before = fh.tell()
                    line = fh.readline()
                    if not line:
                        break
                    if not line.endswith("\n"):   # 半行，说明正在写入，留到下次
                        break
                    try:
                        rec = json.loads(line)
                    except Exception:
                        consumed = fh.tell()
                        continue

                    if rec.get("type") == "user" and not rec.get("isSidechain"):
                        if group:
                            emit(group); group, group_key = [], None
                            consumed = pos_before
                        turn += 1
                        step = 0
                        ts = to_ms(rec.get("timestamp"))
                        if ts:
                            prev_ts = ts
                        consumed = fh.tell()
                        continue

                    msg = rec.get("message") or {}
                    if not (msg.get("usage") and rec.get("type") == "assistant"):
                        consumed = fh.tell()
                        continue

                    if (msg.get("model") or "").startswith("<"):
                        consumed = fh.tell()      # <synthetic> 不是真实 API 调用
                        continue
                    key = msg.get("id") or rec.get("requestId")
                    if group and key != group_key:
                        emit(group)
                        consumed = group_end
                        group = []
                    if not group:
                        group_key, group_start = key, pos_before
                        step += 1
                    group.append(rec)
                    group_end = fh.tell()

                # 末尾那组可能还在写，回退到它的起点，下次重读
                st = {"offset": group_start if group else fh.tell(),
                      "prev_ts": prev_ts, "turn": turn, "step": step}
                files[path] = st
    finally:
        out_fh.close()
        seen_fh.close()

    state["files"] = files
    state["updatedAt"] = datetime.now(timezone.utc).isoformat()
    tmp = STATE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(state, fh, ensure_ascii=False, indent=2)
    os.replace(tmp, STATE)
    return written


def upload():
    """把未上报的事件推给本机 DSH 的 /usage-analytics/ingest。
    DSH 那边负责往服务器传，这里只管把数据交到 DSH 手上。
    幂等：DSH 按事件 id 去重，重传不会重复计账。"""
    cfg = load_json(CONFIG, {})
    if not cfg.get("enabled") or not cfg.get("endpoint"):
        return 0, "未启用上报（config.json）"
    if not os.path.exists(EVENTS):
        return 0, "没有事件"

    state  = load_json(STATE, {})
    cursor = 0 if "--all" in sys.argv else int(state.get("uploadedLines") or 0)
    batch  = int(cfg.get("batchSize") or 400)
    tries  = int(cfg.get("maxRetries") or 3)

    pending = []
    with open(EVENTS, encoding="utf-8") as fh:
        for i, line in enumerate(fh):
            if i >= cursor and line.strip():
                pending.append(json.loads(line))
    if not pending:
        return 0, "已是最新"

    headers = {"Content-Type": "application/json"}
    headers.update(cfg.get("headers") or {})
    if cfg.get("token"):
        headers["Authorization"] = "Bearer " + cfg["token"]

    def save(n):
        state["uploadedLines"] = cursor + n
        tmp = STATE + ".tmp"
        json.dump(state, open(tmp, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
        os.replace(tmp, STATE)

    sent = acc = dup = rej = 0
    for off in range(0, len(pending), batch):
        chunk = pending[off:off + batch]
        body  = json.dumps({"events": chunk}, ensure_ascii=False).encode("utf-8")
        req   = urllib.request.Request(cfg["endpoint"], data=body,
                                       headers=headers, method="POST")
        for attempt in range(tries):
            try:
                with urllib.request.urlopen(req, timeout=int(cfg.get("timeout") or 60)) as resp:
                    out = json.loads(resp.read().decode("utf-8") or "{}")
                if not out.get("ok"):
                    raise RuntimeError((out.get("error") or {}).get("message") or "DSH 拒绝")
                d = out.get("data") or {}
                acc += int(d.get("accepted") or 0)
                dup += int(d.get("duplicated") or 0)
                rej += int(d.get("rejected") or 0)
                break
            except Exception as exc:
                if attempt == tries - 1:
                    save(sent)
                    return sent, f"中断于第 {cursor + sent} 条：{exc}"
                time.sleep(2 ** attempt)
        sent += len(chunk)

    save(sent)
    return sent, f"DSH 接收 {acc} 条 / 去重 {dup} / 拒收 {rej}"


def price_for(pricing, vendor, model):
    live = [p for p in pricing if p.get("vendor") == vendor]
    exact = [p for p in live if p.get("model") == model and (p.get("matchType") or "exact") == "exact"]
    if exact:
        return exact[0]
    pre = [p for p in live if (p.get("matchType") or "exact") == "prefix"
           and p.get("model") and model.startswith(p["model"])]
    if pre:
        return max(pre, key=lambda p: len(p["model"]))
    return None


def report():
    cat = load_json(CATALOG, {})
    pricing = cat.get("pricing", [])
    agg = {}
    if not os.path.exists(EVENTS):
        print("还没有采集到数据，先运行一次 collect.py"); return
    for line in open(EVENTS, encoding="utf-8"):
        try:
            e = json.loads(line)
        except Exception:
            continue
        day = datetime.fromtimestamp(e["ts"] / 1000).strftime("%Y-%m-%d")
        k = (day, e["model"])
        a = agg.setdefault(k, {"calls": 0, "in": 0, "out": 0, "cr": 0, "cw": 0, "ms": 0})
        a["calls"] += 1; a["in"] += e["inputTokens"]; a["out"] += e["outputTokens"]
        a["cr"] += e["cacheReadTokens"]; a["cw"] += e["cacheWriteTokens"]; a["ms"] += e["durationMs"]

    print(f"{'日期':<12}{'模型':<20}{'调用':>6}{'输入':>10}{'输出':>10}{'缓存读':>12}{'均时ms':>9}{'等价$':>9}")
    print("-" * 90)
    tot = 0.0
    for (day, model), a in sorted(agg.items()):
        p = price_for(pricing, VENDOR, model)
        cost = 0.0
        if p:
            cost = (a["in"] * p["inputPer1M"] + a["out"] * p["outputPer1M"]
                    + a["cr"] * p["cacheReadPer1M"] + a["cw"] * p["cacheWritePer1M"]) / 1_000_000
        tot += cost
        avg = a["ms"] // a["calls"] if a["calls"] else 0
        print(f"{day:<12}{model:<20}{a['calls']:>6}{a['in']:>10,}{a['out']:>10,}{a['cr']:>12,}{avg:>9,}{cost:>9.2f}")
    print("-" * 90)
    print(f"{'合计等价成本（按官方原价折算，订阅实付为月费）':<60}${tot:.2f}")


if __name__ == "__main__":
    if "--report" in sys.argv:
        report()
    elif "--upload" in sys.argv:
        guard = acquire()
        if guard is None:
            print("另一个采集器正在运行，跳过"); sys.exit(0)
        try:
            n, msg = upload(); print(f"上传 {n} 条 —— {msg}")
        finally:
            guard.close()
    else:
        guard = acquire()
        if guard is None:
            print("另一个采集器正在运行，跳过")
            sys.exit(0)
        try:
            n = collect(rebuild="--rebuild" in sys.argv)
            print(f"新增事件 {n} 条 -> {EVENTS}")
            if load_json(CONFIG, {}).get("enabled"):
                u, msg = upload()
                print(f"上传 {u} 条 —— {msg}")
        finally:
            guard.close()
