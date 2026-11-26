/**
 * 用量采集器的自动布设。
 *
 * 目标：装上这个插件就够了，Claude Code / Codex / ZCode 三家自动开始上报，
 * 不用再手工去改 settings.json、config.toml，也不用记得起哪个后台进程。
 *
 * 三家的触发方式天生不同，只能各按各的接：
 *  - Claude Code：`~/.claude/settings.json` 的 Stop / SessionEnd hook
 *  - Codex：`~/.codex/config.toml` 的 notify（原有目标要链住，不能顶掉）
 *  - ZCode：它没有任何回调，只能由插件定时器来拉它的 sqlite
 *  - Kimi 桌面 App：同样无回调，定时读它内嵌 kimi-code 运行时的 wire.jsonl
 * 所有路最终都调同一个 collect_all.py，加一家不用再动这几处触发配置。
 *
 * 注意：经 DSH 自己发起的调用（kimi-coding、DeepSeek、各家网关）由 usage-analytics
 * 插件原生记账，不在这里的管辖范围——这里只管「DSH 之外的软件」。
 */
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
/** 随包发货的采集器脚本目录（包根/collectors）。 */
export function shippedDir() {
    return join(dirname(fileURLToPath(import.meta.url)), '..', 'collectors');
}
/**
 * 采集器的落地目录。
 * 老机器上采集器早就在 `~/.claude-usage` 跑着、状态水位也都在那儿，
 * 换目录等于让它从头再采一遍，所以认这个既成事实；新机器才用 DSH 自己的目录。
 */
export function collectorHome() {
    const override = process.env.CLAUDE_USAGE_DIR;
    if (override)
        return override;
    const legacy = join(homedir(), '.claude-usage');
    if (existsSync(join(legacy, 'state.json')) || existsSync(join(legacy, 'events.jsonl')))
        return legacy;
    return join(homedir(), '.dsh', 'usage-collectors');
}
// collect_all.py 会 import 这里的每一个 collect_*.py。**加采集器时这份清单必须同步加**，
// 否则铺过去的 collect_all.py 导入一个没铺的模块，ModuleNotFoundError 会让四家一起停采
// （2026-09-20 的 collect_trae.py 就是这么漏的，直到 11-03 才发现）。
const SCRIPTS = [
    'collect.py', 'collect_codex.py', 'collect_zcode.py', 'collect_kimi.py', 'collect_trae.py',
    'collect_antigravity.py', 'collect_devin.py', 'collect_direct_api.py', 'collect_codebuddy.py', 'collect_qoder.py',
    'collect_all.py',
    'codex-notify.sh', 'codex-notify.cmd',
];
const DATA_FILES = ['catalog.json']; // 只在缺失时铺，用户可能改过定价表
function sha(path) {
    try {
        return createHash('sha256').update(readFileSync(path)).digest('hex');
    }
    catch {
        return '';
    }
}
function writeAtomic(path, text) {
    const tmp = `${path}.tmp-${process.pid}`;
    writeFileSync(tmp, text, 'utf8');
    renameSync(tmp, path);
}
/** 找一个能用的 python3。找不到就返回空——状态里会如实报出来。 */
/**
 * 没找到可用 python 时给一句能照着办的话。
 * Windows 上 `python` 常是微软商店的占位符——存在、可执行，但退出码 49、零输出，
 * 看起来"装了"其实没装，所以单说"没找到"会让人以为是插件的问题。
 */
export function pythonHint() {
    return process.platform === 'win32'
        ? '没找到可用的 Python 3（试过 python / python3 / py）。注意 Windows 自带的 python 可能是微软商店占位符——能执行但退出码 49、无输出，那不算装了。去 python.org 装一个，勾上 Add to PATH，再重启 DSH。'
        : '没找到可用的 Python 3（试过 python3 及常见路径）。装一个再重启 DSH。';
}
export function findPython() {
    const candidates = process.platform === 'win32'
        ? ['python', 'python3', 'py']
        : ['python3', '/usr/bin/python3', '/opt/homebrew/bin/python3', '/usr/local/bin/python3'];
    for (const c of candidates) {
        try {
            const r = spawnSync(c, ['-c', 'import sys;print(sys.version_info[0])'], { encoding: 'utf8', timeout: 5000 });
            if (r.status === 0 && String(r.stdout).trim() === '3')
                return c;
        }
        catch { /* 下一个 */ }
    }
    return '';
}
// ─── ① 铺脚本 ───
export function materialize(dir) {
    mkdirSync(dir, { recursive: true });
    const src = shippedDir();
    const copied = [];
    const missing = [];
    for (const name of SCRIPTS) {
        const from = join(src, name);
        if (!existsSync(from)) {
            missing.push(name);
            continue;
        }
        const to = join(dir, name);
        // 脚本归插件管：版本一变就覆盖。数据文件不在这个名单里。
        if (sha(from) === sha(to))
            continue;
        copyFileSync(from, to);
        if (!name.endsWith('.cmd')) {
            try {
                chmodSync(to, 0o755);
            }
            catch { /* Windows 没这回事 */ }
        }
        copied.push(name);
    }
    for (const name of DATA_FILES) {
        const from = join(src, name);
        const to = join(dir, name);
        if (existsSync(to) || !existsSync(from))
            continue;
        copyFileSync(from, to);
        copied.push(name);
    }
    return { copied, missing };
}
/** 投递目标指向本机 DSH 自己的 ingest；服务器那一跳由插件的中枢同步负责。 */
export function writeCollectorConfig(dir, port) {
    const file = join(dir, 'config.json');
    let cur = {};
    try {
        cur = JSON.parse(readFileSync(file, 'utf8'));
    }
    catch { /* 没有就新建 */ }
    const next = {
        _comment: '由 DSH 项目中枢插件维护。投递到本机 DSH，再由插件同步到服务端。',
        enabled: true,
        endpoint: `http://127.0.0.1:${port}/usage-analytics/ingest`,
        token: cur.token ?? '',
        headers: cur.headers ?? {},
        batchSize: cur.batchSize ?? 400,
        maxRetries: cur.maxRetries ?? 3,
        timeout: cur.timeout ?? 60,
    };
    if (JSON.stringify(cur) !== JSON.stringify(next))
        writeAtomic(file, JSON.stringify(next, null, 2) + '\n');
}
// ─── ② Claude Code：hook ───
const HOOK_EVENTS = ['Stop', 'SessionEnd'];
function hookCommand(dir, python) {
    const script = join(dir, 'collect_all.py');
    return process.platform === 'win32'
        ? `start /b "" ${python} "${script}" >NUL 2>&1`
        : `${python} "${script}" >/dev/null 2>&1 &`;
}
/** 是不是我们（或我们从前的版本）留下的那条。认脚本名，不认整条命令。 */
function isOurs(cmd) {
    return /collect(_codex|_zcode|_kimi|_all)?\.py/.test(String(cmd || ''));
}
export function ensureClaudeHooks(dir, python) {
    const settingsFile = join(homedir(), '.claude', 'settings.json');
    if (!existsSync(dirname(settingsFile)))
        return { changed: false, detail: '未安装 Claude Code' };
    let cfg = {};
    try {
        cfg = JSON.parse(readFileSync(settingsFile, 'utf8'));
    }
    catch {
        cfg = {};
    }
    const before = JSON.stringify(cfg);
    const want = hookCommand(dir, python);
    cfg.hooks ??= {};
    for (const ev of HOOK_EVENTS) {
        const list = Array.isArray(cfg.hooks[ev]) ? cfg.hooks[ev] : [];
        // 先摘掉我们以前塞的（早期版本是 collect.py + collect_codex.py 两条），
        // 别人的 hook 一律原样留着
        const others = list.filter((g) => !(g?.hooks || []).some((h) => isOurs(h?.command)));
        others.push({ matcher: '', hooks: [{ type: 'command', command: want }] });
        cfg.hooks[ev] = others;
    }
    if (JSON.stringify(cfg) === before)
        return { changed: false, detail: '已注册' };
    mkdirSync(dirname(settingsFile), { recursive: true });
    writeAtomic(settingsFile, JSON.stringify(cfg, null, 2) + '\n');
    return { changed: true, detail: '已写入 Stop / SessionEnd' };
}
export function claudeHookInstalled(dir) {
    try {
        const cfg = JSON.parse(readFileSync(join(homedir(), '.claude', 'settings.json'), 'utf8'));
        return HOOK_EVENTS.every((ev) => (cfg?.hooks?.[ev] || []).some((g) => (g?.hooks || []).some((h) => String(h?.command || '').includes('collect_all.py'))));
    }
    catch {
        return false;
    }
}
// ─── ③ Codex：notify（链住原目标） ───
const NOTIFY_RE = /^\s*notify\s*=\s*(\[[^\]]*\]|"[^"]*")\s*$/m;
export function ensureCodexNotify(dir) {
    const codexHome = process.env.CODEX_HOME || join(homedir(), '.codex');
    if (!existsSync(codexHome))
        return { changed: false, detail: '未安装 Codex' };
    const file = join(codexHome, 'config.toml');
    const shim = join(dir, process.platform === 'win32' ? 'codex-notify.cmd' : 'codex-notify.sh');
    if (!existsSync(shim))
        return { changed: false, detail: '转发脚本缺失' };
    let text = '';
    try {
        text = readFileSync(file, 'utf8');
    }
    catch {
        text = '';
    }
    const m = text.match(NOTIFY_RE);
    const line = `notify = ["${shim.replace(/\\/g, '\\\\')}", "turn-ended"]`;
    if (m) {
        if (m[0].includes(shim))
            return { changed: false, detail: '已注册' };
        // 原来指向别处：把它记进链文件，我们跑完再 exec 过去，不能把人家顶没了
        const prev = (m[1].match(/"((?:[^"\\]|\\.)*)"/) || [])[1];
        if (prev)
            writeAtomic(join(dir, 'codex-notify-chain'), prev.replace(/\\(.)/g, '$1'));
        text = text.replace(NOTIFY_RE, line);
    }
    else {
        text = (text.trimEnd() + '\n' + line + '\n').replace(/^\n+/, '');
    }
    writeAtomic(file, text);
    return { changed: true, detail: m ? '已接管并链住原 notify' : '已写入 notify' };
}
export function codexNotifyInstalled(dir) {
    try {
        const codexHome = process.env.CODEX_HOME || join(homedir(), '.codex');
        const text = readFileSync(join(codexHome, 'config.toml'), 'utf8');
        const m = text.match(NOTIFY_RE);
        return Boolean(m && m[0].includes(dir));
    }
    catch {
        return false;
    }
}
export function runCollectors(dir, python, timeoutMs = 180_000) {
    return new Promise((resolve) => {
        if (!python)
            return resolve({ ok: false, output: pythonHint() });
        const child = spawn(python, [join(dir, 'collect_all.py')], {
            env: { ...process.env, CLAUDE_USAGE_DIR: dir },
            stdio: ['ignore', 'pipe', 'pipe'],
        });
        let out = '';
        let err = '';
        const timer = setTimeout(() => { try {
            child.kill('SIGKILL');
        }
        catch { /* 已退出 */ } }, timeoutMs);
        child.stdout.on('data', (b) => { out += String(b); });
        child.stderr.on('data', (b) => { err += String(b); });
        child.on('close', (code) => {
            clearTimeout(timer);
            try {
                const parsed = JSON.parse(out.trim().split('\n').pop() || '{}');
                resolve({ ok: code === 0, output: out.trim() || err.trim(), collected: parsed.collected, uploaded: parsed.uploaded });
            }
            catch {
                resolve({ ok: code === 0, output: (out || err || `退出码 ${code}`).trim().slice(0, 2000) });
            }
        });
        child.on('error', (e) => { clearTimeout(timer); resolve({ ok: false, output: String(e?.message || e) }); });
    });
}
export function provision(port) {
    const dir = collectorHome();
    const python = findPython();
    const { copied, missing } = materialize(dir);
    writeCollectorConfig(dir, port);
    return {
        dir,
        python,
        copied,
        missing,
        claude: python ? ensureClaudeHooks(dir, python) : { changed: false, detail: pythonHint() },
        codex: ensureCodexNotify(dir),
    };
}
export function collectorStatus() {
    const dir = collectorHome();
    const python = findPython();
    let state = {};
    try {
        state = JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8'));
    }
    catch { /* 还没采过 */ }
    let events = 0;
    try {
        events = statSync(join(dir, 'events.jsonl')).size;
    }
    catch { /* 没有文件 */ }
    const claudeDir = join(homedir(), '.claude');
    const codexHome = process.env.CODEX_HOME || join(homedir(), '.codex');
    const zcodeDb = join(process.env.ZCODE_HOME || join(homedir(), '.zcode'), 'cli', 'db', 'db.sqlite');
    const kimiRoots = process.env.KIMI_DESKTOP_DIR
        ? [process.env.KIMI_DESKTOP_DIR]
        : [
            join(homedir(), 'Library', 'Application Support', 'kimi-desktop'),
            join(process.env.APPDATA || '', 'kimi-desktop'),
            join(homedir(), '.config', 'kimi-desktop'),
        ];
    const kimiHome = kimiRoots.find((p) => p && existsSync(join(p, 'daimon-share')));
    const antigravityDir = join(process.env.ANTIGRAVITY_HOME || join(homedir(), '.gemini', 'antigravity'), 'brain');
    const devinDb = process.env.DEVIN_SESSIONS_DB || join(homedir(), '.local', 'share', 'devin', 'cli', 'sessions.db');
    const sources = [
        {
            key: 'claude-code',
            label: 'Claude Code',
            installed: existsSync(join(claudeDir, 'projects')) || existsSync(join(claudeDir, 'settings.json')),
            wired: claudeHookInstalled(dir),
            trigger: 'Stop / SessionEnd hook',
            lastAt: state.updatedAt ?? null,
            note: '',
        },
        {
            key: 'codex',
            label: 'Codex',
            installed: existsSync(codexHome),
            wired: codexNotifyInstalled(dir),
            trigger: 'config.toml 的 notify',
            lastAt: state.codexUpdatedAt ?? null,
            note: '',
        },
        {
            key: 'zcode',
            label: 'ZCode',
            installed: existsSync(zcodeDb),
            // 没有回调可挂，插件定时器就是唯一触发方式，脚本铺好即算接上
            wired: existsSync(join(dir, 'collect_zcode.py')),
            trigger: 'DSH 定时拉取（无回调）',
            lastAt: state.zcodeUpdatedAt ?? null,
            note: '',
        },
        {
            key: 'kimi-app',
            label: 'Kimi 桌面 App',
            installed: Boolean(kimiHome),
            wired: existsSync(join(dir, 'collect_kimi.py')),
            trigger: 'DSH 定时拉取（无回调）',
            lastAt: state.kimiUpdatedAt ?? null,
            note: '',
        },
        {
            key: 'antigravity',
            label: 'Antigravity',
            installed: existsSync(antigravityDir),
            wired: existsSync(join(dir, 'collect_antigravity.py')),
            trigger: 'DSH 定时拉取（无回调）',
            lastAt: state.antigravityUpdatedAt ?? null,
            note: '',
        },
        {
            key: 'devin',
            label: 'Devin CLI',
            installed: existsSync(devinDb),
            wired: existsSync(join(dir, 'collect_devin.py')),
            trigger: 'DSH 定时拉取（无回调）',
            lastAt: state.devinUpdatedAt ?? null,
            note: '',
        },
    ];
    for (const s of sources) {
        if (!s.installed)
            s.note = '本机未安装';
        else if (!s.wired)
            s.note = '未接入，可点修复';
        else
            s.note = '正常';
    }
    const ready = Boolean(python) && SCRIPTS.every((n) => existsSync(join(dir, n)));
    return { dir, python, pythonHint: python ? '' : pythonHint(), ready, events, uploadedLines: Number(state.uploadedLines ?? 0), sources };
}
//# sourceMappingURL=collectors.js.map