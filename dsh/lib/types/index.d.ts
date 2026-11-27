/**
 * @dsh-external/dsh-project-hub — 个人项目管理面板（host 半边）。
 *
 * 三块能力：
 *  ① 数据层：DSH_HOME/project-hub/projects.json（全局，跨工作区）
 *  ② 工具层：project_create / project_list / project_update / project_log
 *  ③ 归档 daemon：timer 驱动，每日把各工作区当日会话经 LLM 摘要后
 *     按「工作区↔项目」绑定归档进项目动态；未绑定的进未分配箱。
 *  ④ HTTP API：/dsh-project-hub/api/* 供 client 面板读写。
 */
import type { Context } from 'cordis';
import type LlmService from '@deepseek-ai/dsh-llm';
import type { IncomingMessage, ServerResponse } from 'node:http';
import z from 'schemastery';
export type ProjectStatus = 'idea' | 'active' | 'paused' | 'done';
export type EntryKind = 'manual' | 'auto-archive' | 'git-commit';
/** 一条 Git 提交的归档快照——项目进展的主记录形态。 */
export interface CommitInfo {
    hash: string;
    short: string;
    repo: string;
    repoName: string;
    branch?: string;
    author: string;
    at: string;
    subject: string;
    body?: string;
    files: number;
    insertions: number;
    deletions: number;
    fileList?: string[];
}
export interface ProgressEntry {
    id: string;
    at: string;
    kind: EntryKind;
    source?: string;
    sessionId?: string;
    text: string;
    commit?: CommitInfo;
}
export interface Project {
    id: string;
    name: string;
    description: string;
    status: ProjectStatus;
    progress: number;
    workspaces: string[];
    /** 显式绑定的 Git 仓库绝对路径；为空时按 workspaces 自动探测。 */
    repos?: string[];
    /** 上次 Git 同步的截止时间；下次从这里往后拉，首轮回看 lookbackDays。 */
    lastGitSyncAt?: string | null;
    createdAt: string;
    updatedAt: string;
    log: ProgressEntry[];
}
type AppContext = Context & {
    llm: LlmService;
    setInterval(fn: () => void, ms: number): any;
    tools: {
        register(def: unknown): () => void;
    };
    webServer: {
        register(route: {
            kind: 'prefix';
            path: string;
            handler: (req: IncomingMessage, res: ServerResponse) => void | Promise<void>;
        }): () => void;
    };
    sessionQuery: {
        listSessions(signal?: AbortSignal): Promise<Array<{
            header: any;
            live: boolean;
        }>>;
        readSession(sessionId: string): Promise<{
            events: unknown[];
        }>;
        observeSessionTitle?(sessionId: string): Promise<{
            title?: string;
        } | string | undefined>;
    };
    workspaceRegistry: {
        list(): Array<{
            id: string;
            path: string;
            title: string;
        }>;
    };
    logger?: {
        info?(...a: unknown[]): void;
        warn?(...a: unknown[]): void;
    };
};
export declare const name = "@dsh-external/dsh-project-hub";
export declare const inject: string[];
export interface Config {
    autoArchive: boolean;
    archiveIntervalHours: number;
    /** 同步时是否抓取绑定仓库的 Git 提交（项目进展的主记录）。 */
    gitSync: boolean;
    /** 首轮 Git 同步回看天数。 */
    gitLookbackDays: number;
    /** 工作区下自动探测仓库的扫描深度（1=只看工作区本身与直接子目录）。 */
    gitScanDepth: number;
    /** 向自建中枢推送用量与项目的间隔（分钟）。未入网时不生效。 */
    hubSyncIntervalMin: number;
    /** 装上插件就自动给 Claude Code / Codex / ZCode / Kimi 布设用量采集。 */
    autoCollectors: boolean;
    /** 定时跑一遍采集器的间隔（分钟）。无回调的那几家全靠它。 */
    collectorIntervalMin: number;
    /** 本机 DSH 的端口，采集器把数据投到这里。 */
    dshPort: number;
}
export declare const Config: z<Schemastery.ObjectS<NoInfer<{
    autoArchive: z<boolean, boolean, "defined">;
    archiveIntervalHours: z<number, number, "defined">;
    gitSync: z<boolean, boolean, "defined">;
    gitLookbackDays: z<number, number, "defined">;
    gitScanDepth: z<number, number, "defined">;
    hubSyncIntervalMin: z<number, number, "defined">;
    autoCollectors: z<boolean, boolean, "defined">;
    collectorIntervalMin: z<number, number, "defined">;
    dshPort: z<number, number, "defined">;
}>>, Schemastery.ObjectT<NoInfer<{
    autoArchive: z<boolean, boolean, "defined">;
    archiveIntervalHours: z<number, number, "defined">;
    gitSync: z<boolean, boolean, "defined">;
    gitLookbackDays: z<number, number, "defined">;
    gitScanDepth: z<number, number, "defined">;
    hubSyncIntervalMin: z<number, number, "defined">;
    autoCollectors: z<boolean, boolean, "defined">;
    collectorIntervalMin: z<number, number, "defined">;
    dshPort: z<number, number, "defined">;
}>>, "plain">;
export declare function apply(ctx: AppContext, config: Config): void;
export {};
