/** 随包发货的采集器脚本目录（包根/collectors）。 */
export declare function shippedDir(): string;
/**
 * 采集器的落地目录。
 * 老机器上采集器早就在 `~/.claude-usage` 跑着、状态水位也都在那儿，
 * 换目录等于让它从头再采一遍，所以认这个既成事实；新机器才用 DSH 自己的目录。
 */
export declare function collectorHome(): string;
/** 找一个能用的 python3。找不到就返回空——状态里会如实报出来。 */
/**
 * 没找到可用 python 时给一句能照着办的话。
 * Windows 上 `python` 常是微软商店的占位符——存在、可执行，但退出码 49、零输出，
 * 看起来"装了"其实没装，所以单说"没找到"会让人以为是插件的问题。
 */
export declare function pythonHint(): string;
export declare function findPython(): string;
export declare function materialize(dir: string): {
    copied: string[];
    missing: string[];
};
/** 投递目标指向本机 DSH 自己的 ingest；服务器那一跳由插件的中枢同步负责。 */
export declare function writeCollectorConfig(dir: string, port: number): void;
export declare function ensureClaudeHooks(dir: string, python: string): {
    changed: boolean;
    detail: string;
};
export declare function claudeHookInstalled(dir: string): boolean;
export declare function ensureCodexNotify(dir: string): {
    changed: boolean;
    detail: string;
};
export declare function codexNotifyInstalled(dir: string): boolean;
export interface RunResult {
    ok: boolean;
    output: string;
    collected?: Record<string, number>;
    uploaded?: number;
}
export declare function runCollectors(dir: string, python: string, timeoutMs?: number): Promise<RunResult>;
export interface ProvisionReport {
    dir: string;
    python: string;
    copied: string[];
    missing: string[];
    claude: {
        changed: boolean;
        detail: string;
    };
    codex: {
        changed: boolean;
        detail: string;
    };
}
export declare function provision(port: number): ProvisionReport;
export interface SourceStatus {
    key: string;
    label: string;
    installed: boolean;
    wired: boolean;
    trigger: string;
    lastAt: string | null;
    note: string;
}
export declare function collectorStatus(): {
    dir: string;
    python: string;
    pythonHint: string;
    ready: boolean;
    events: number;
    uploadedLines: number;
    sources: SourceStatus[];
};
