export interface HubState {
    /** 服务端地址，如 https://hub.example.com。空 = 未配置，同步整体关闭。 */
    baseUrl: string;
    /** 设备会话令牌。入网后由服务端签发，密码不留。 */
    token: string;
    /** 本机设备码，生成一次就不变。 */
    deviceCode: string;
    /** 上报给服务端的机器显示名（服务端可在面板改，不回写这里）。 */
    hostname: string;
    /** 用量事件文件已推到的字节位置。 */
    usageOffset: number;
    lastUsageAt: string | null;
    lastProjectAt: string | null;
    lastError: string | null;
    /** 无远端项目是否把本地全路径推上去；false 则推路径哈希，服务端只当不透明键。 */
    pushLocalPath: boolean;
}
export declare function loadHub(file: string): HubState;
export declare function saveHub(file: string, state: HubState): void;
export declare function ensureDeviceCode(state: HubState): string;
export declare function pathKey(path: string, pushLocalPath: boolean): string;
/** 从 git remote 里认出 github / gitee 仓库。认不出来（自建 git、无 remote）就返回空。 */
export declare function remoteRefs(repo: string, git: (repo: string, args: string[]) => string | null): string[];
export declare function hubGet(state: HubState, path: string, query: string): Promise<any>;
/** 入网：用账号密码换一枚绑本机设备码的长期令牌。密码用完即弃，不写盘。 */
export declare function enroll(state: HubState, input: {
    baseUrl: string;
    username: string;
    password: string;
    hostname: string;
}): Promise<{
    machine: any;
}>;
export declare function pushUsage(state: HubState, eventsFile: string): Promise<{
    sent: number;
    accepted: number;
    duplicated: number;
    more: boolean;
}>;
export interface LocalProject {
    /** 本机项目 id（PH-n）。无远端项目靠它 + 设备码确定身份，比路径可靠。 */
    localId: string;
    name: string;
    description?: string;
    status?: string;
    progress?: number;
    /**
     * 可以代表这个项目身份的 git 仓库绝对路径。
     * 只能是「显式绑定的」或「工作区下唯一的那一个」——
     * 宽泛工作区（比如 ~/Downloads）自动探测出的一堆仓库不算数，
     * 否则毫不相干的项目会因为共享一个父目录而在服务端并成一个。
     */
    identityRepoPaths: string[];
    /** 展示用的落脚路径，不参与身份判定。 */
    fallbackPath?: string;
    log?: any[];
}
export declare function projectPayload(p: LocalProject, state: HubState, git: (repo: string, args: string[]) => string | null): any | null;
export declare function pushProjects(state: HubState, payloads: any[]): Promise<any>;
