import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
//#region server/config.ts
function int(v, dflt, min, max) {
	const n = Number(v);
	return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.floor(n))) : dflt;
}
function loadConfig(env = process.env) {
	return {
		port: int(env.PORT, 8787, 1, 65535),
		dataDir: env.DATA_DIR || join(process.cwd(), "data"),
		webDir: env.WEB_DIR || join(process.cwd(), "web"),
		webVariantsDir: env.WEB_VARIANTS_DIR || join(process.cwd(), "web-variants"),
		authUser: (env.AUTH_USER || "admin").trim(),
		authPassword: env.AUTH_PASSWORD || null,
		sessionTtlHours: int(env.SESSION_TTL_HOURS, 168, 1, 8760),
		cookieSecure: env.COOKIE_SECURE === "true",
		trustProxy: env.TRUST_PROXY === "true",
		syncIntervalMin: int(env.SYNC_INTERVAL_MIN, 15, 5, 1440),
		gitLookbackDays: int(env.GIT_LOOKBACK_DAYS, 30, 1, 3650),
		syncDetailMax: int(env.SYNC_DETAIL_MAX, 60, 0, 500),
		giteeToken: (env.GITEE_TOKEN || "").trim(),
		giteeApi: (env.GITEE_API || "https://gitee.com/api/v5").replace(/\/+$/, ""),
		autoImportGitee: env.AUTO_IMPORT_GITEE === "true",
		autoImportGithub: env.AUTO_IMPORT_GITHUB === "true",
		githubToken: (env.GITHUB_TOKEN || "").trim(),
		githubApi: (env.GITHUB_API || "https://api.github.com").replace(/\/+$/, "")
	};
}
//#endregion
//#region server/store.ts
const STATUSES = [
	"idea",
	"active",
	"paused",
	"done"
];
function repoFullName(r) {
	return `${r.owner}/${r.repo}`;
}
function serializeRepo(r) {
	return `${r.provider}:${r.owner}/${r.repo}`;
}
/** 解析用户输入：完整 URL（可带 .git）或 gitee:owner/repo / github:owner/repo 缩写。 */
function parseRepoRef(input) {
	const v = (input || "").trim();
	if (!v) return null;
	let m = v.match(/^https?:\/\/(?:www\.)?gitee\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/i);
	if (m) return {
		provider: "gitee",
		owner: m[1],
		repo: m[2]
	};
	m = v.match(/^https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/i);
	if (m) return {
		provider: "github",
		owner: m[1],
		repo: m[2]
	};
	m = v.match(/^(gitee|github)[:/]([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?$/i);
	if (m) return {
		provider: m[1].toLowerCase(),
		owner: m[2],
		repo: m[3]
	};
	return null;
}
/** 把「仓库输入数组」规范成 RepoRef[]；遇到解析失败的原样报错。 */
function parseRepoList(inputs) {
	if (!Array.isArray(inputs)) return {
		refs: [],
		error: "repos 必须是数组"
	};
	const refs = [];
	for (const raw of inputs) {
		const ref = parseRepoRef(String(raw));
		if (!ref) return {
			refs: [],
			error: `无法识别的仓库标识: ${String(raw)}`
		};
		if (!refs.some((r) => r.provider === ref.provider && r.owner === ref.owner && r.repo === ref.repo)) refs.push(ref);
	}
	return { refs };
}
function emptyStore() {
	return {
		seq: 0,
		projects: [],
		meta: { lastSyncAt: null }
	};
}
function loadStore(file) {
	try {
		const raw = JSON.parse(readFileSync(file, "utf8"));
		return {
			...emptyStore(),
			...raw,
			meta: {
				lastSyncAt: null,
				...raw?.meta
			}
		};
	} catch {
		return emptyStore();
	}
}
var ProjectStore = class {
	file;
	data;
	constructor(file) {
		this.file = file;
		this.data = loadStore(file);
	}
	save() {
		mkdirSync(dirname(this.file), { recursive: true });
		const tmp = this.file + ".tmp";
		writeFileSync(tmp, JSON.stringify(this.data, null, 2));
		renameSync(tmp, this.file);
	}
	all() {
		return this.data.projects;
	}
	meta() {
		return this.data.meta;
	}
	touchMeta(patch) {
		this.data.meta = {
			...this.data.meta,
			...patch
		};
		this.save();
	}
	find(id) {
		const p = this.data.projects.find((x) => x.id === id);
		if (!p) throw new Error("项目不存在: " + id);
		return p;
	}
	create(input) {
		const name = String(input.name ?? "").trim();
		if (!name) throw new Error("项目名称不能为空");
		let repos = [];
		if (input.repos !== void 0) {
			const parsed = parseRepoList(input.repos);
			if (parsed.error) throw new Error(parsed.error);
			repos = parsed.refs;
		}
		this.data.seq += 1;
		const now = (/* @__PURE__ */ new Date()).toISOString();
		const p = {
			id: "PH-" + this.data.seq,
			name,
			description: String(input.description ?? "").trim(),
			status: STATUSES.includes(input.status) ? input.status : "idea",
			progress: Math.max(0, Math.min(100, Number(input.progress ?? 0) || 0)),
			repos,
			lastGitSyncAt: null,
			createdAt: now,
			updatedAt: now,
			log: []
		};
		this.data.projects.push(p);
		this.save();
		return p;
	}
	update(id, patch) {
		const p = this.find(id);
		if (patch.name !== void 0) {
			const v = String(patch.name).trim();
			if (v) p.name = v;
		}
		if (patch.description !== void 0) p.description = String(patch.description);
		if (patch.status !== void 0 && STATUSES.includes(patch.status)) p.status = patch.status;
		if (patch.progress !== void 0) p.progress = Math.max(0, Math.min(100, Number(patch.progress) || 0));
		if (patch.repos !== void 0) {
			const parsed = parseRepoList(patch.repos);
			if (parsed.error) throw new Error(parsed.error);
			const oldKeys = p.repos.map(serializeRepo);
			const newKeys = parsed.refs.map(serializeRepo);
			const removed = oldKeys.filter((k) => !newKeys.includes(k));
			if (removed.length > 0) this.data.meta.importSkip = [.../* @__PURE__ */ new Set([...this.data.meta.importSkip ?? [], ...removed])];
			p.repos = parsed.refs;
		}
		if (patch.lastGitSyncAt !== void 0) p.lastGitSyncAt = patch.lastGitSyncAt;
		p.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
		this.save();
		return p;
	}
	delete(id) {
		const removedKeys = this.find(id).repos.map(serializeRepo);
		const n = this.data.projects.length;
		this.data.projects = this.data.projects.filter((x) => x.id !== id);
		if (this.data.projects.length === n) throw new Error("项目不存在: " + id);
		if (removedKeys.length > 0) this.data.meta.importSkip = [.../* @__PURE__ */ new Set([...this.data.meta.importSkip ?? [], ...removedKeys])];
		this.save();
	}
	addLog(id, text, kind = "manual", commit) {
		const p = this.find(id);
		const entry = {
			id: "E" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
			at: commit?.at ?? (/* @__PURE__ */ new Date()).toISOString(),
			kind,
			text: String(text ?? "").trim(),
			commit
		};
		if (!entry.text) throw new Error("动态内容不能为空");
		p.log.push(entry);
		p.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
		this.save();
		return entry;
	}
	/** 该项目已记录的提交 hash 集合——增量同步的去重依据。 */
	knownHashes(id) {
		return new Set(this.find(id).log.map((e) => e.commit?.hash).filter(Boolean));
	}
};
function openStore(dataDir) {
	mkdirSync(dataDir, { recursive: true });
	return new ProjectStore(join(dataDir, "projects.json"));
}
//#endregion
//#region server/auth.ts
const SCRYPT_KEYLEN = 64;
const LOCK_FAILS = 8;
const LOCK_MS = 6e5;
const USERNAME_RE = /^[a-zA-Z0-9_-]{2,32}$/;
function hashPassword(password, saltHex) {
	return scryptSync(password, Buffer.from(saltHex, "hex"), SCRYPT_KEYLEN).toString("hex");
}
function randomHex(n) {
	return randomBytes(n).toString("hex");
}
function readJson(file) {
	try {
		return JSON.parse(readFileSync(file, "utf8"));
	} catch {
		return null;
	}
}
function writeJsonAtomic(file, value) {
	mkdirSync(dirname(file), { recursive: true });
	const tmp = file + ".tmp";
	writeFileSync(tmp, JSON.stringify(value, null, 2));
	renameSync(tmp, file);
}
var Auth = class {
	username;
	credFile;
	users = /* @__PURE__ */ new Map();
	sessionsFile;
	sessions = /* @__PURE__ */ new Map();
	ttlMs;
	attempts = /* @__PURE__ */ new Map();
	constructor(dataDir, username, initialPassword, ttlMs) {
		this.credFile = join(dataDir, "auth.json");
		this.sessionsFile = join(dataDir, "sessions.json");
		this.ttlMs = ttlMs;
		mkdirSync(dataDir, { recursive: true });
		if (existsSync(this.credFile)) {
			const raw = readJson(this.credFile);
			if (raw?.version === 2 && Array.isArray(raw.users)) {
				for (const u of raw.users) if (u?.username && u.salt && u.hash) this.users.set(String(u.username), {
					username: String(u.username),
					salt: String(u.salt),
					hash: String(u.hash),
					role: u.role === "viewer" ? "viewer" : "admin",
					updatedAt: String(u.updatedAt ?? (/* @__PURE__ */ new Date()).toISOString())
				});
			} else if (raw?.username && raw.salt && raw.hash) {
				this.users.set(String(raw.username), {
					username: String(raw.username),
					salt: String(raw.salt),
					hash: String(raw.hash),
					role: "admin",
					updatedAt: (/* @__PURE__ */ new Date()).toISOString()
				});
				this.persist();
			}
		}
		if (this.users.size === 0) {
			const password = initialPassword && initialPassword.length >= 6 ? initialPassword : randomHex(8);
			this.upsertUser(username, password, "admin");
			if (!initialPassword) {
				console.warn(`[auth] 已生成初始账号。用户名: ${username}  初始密码: ${password}`);
				console.warn("[auth] 请登录后在面板中修改密码。此密码不会再次显示。");
			}
		}
		const admin = [...this.users.values()].find((u) => u.role === "admin");
		this.username = admin?.username ?? username;
		this.loadSessions();
	}
	persist() {
		writeJsonAtomic(this.credFile, {
			version: 2,
			users: [...this.users.values()]
		});
	}
	loadSessions() {
		const raw = readJson(this.sessionsFile);
		if (!raw) return;
		const now = Date.now();
		for (const [token, v] of Object.entries(raw)) if (v && typeof v === "object" && typeof v.user === "string") {
			const s = v;
			if (typeof s.exp === "number" && s.exp > now && this.users.has(s.user)) this.sessions.set(token, {
				user: s.user,
				exp: s.exp
			});
		} else if (typeof v === "number" && v > now && this.username) this.sessions.set(token, {
			user: this.username,
			exp: v
		});
	}
	persistSessions() {
		writeJsonAtomic(this.sessionsFile, Object.fromEntries(this.sessions));
	}
	verify(username, password) {
		const u = this.users.get(username.trim());
		if (!u) return null;
		const expect = Buffer.from(u.hash, "hex");
		const got = Buffer.from(hashPassword(password, u.salt), "hex");
		return expect.length === got.length && timingSafeEqual(expect, got) ? u : null;
	}
	changePassword(username, oldPassword, newPassword) {
		const u = this.users.get(username);
		if (!u) throw new Error("账户不存在");
		if (!this.verify(username, oldPassword)) throw new Error("原密码不正确");
		if (typeof newPassword !== "string" || newPassword.length < 6) throw new Error("新密码至少 6 位");
		u.salt = randomHex(16);
		u.hash = hashPassword(newPassword, u.salt);
		u.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
		this.persist();
	}
	/** 新建/更新账户（仅 admin 调用）。 */
	upsertUser(username, password, role) {
		const name = String(username ?? "").trim();
		if (!USERNAME_RE.test(name)) throw new Error("用户名只能是 2-32 位字母/数字/下划线/短横线");
		if (typeof password !== "string" || password.length < 6) throw new Error("密码至少 6 位");
		const existing = this.users.get(name);
		const u = {
			username: name,
			salt: randomHex(16),
			hash: "",
			role: role === "viewer" ? "viewer" : "admin",
			updatedAt: (/* @__PURE__ */ new Date()).toISOString()
		};
		u.hash = hashPassword(password, u.salt);
		this.users.set(name, u);
		this.persist();
		if (existing && existing.role !== u.role) {
			for (const [t, s] of this.sessions) if (s.user === name) this.sessions.delete(t);
			this.persistSessions();
		}
		return u;
	}
	deleteUser(username) {
		const u = this.users.get(username);
		if (!u) throw new Error("账户不存在");
		if (u.role === "admin" && [...this.users.values()].filter((x) => x.role === "admin").length <= 1) throw new Error("不能删除最后一个管理员");
		this.users.delete(username);
		for (const [t, s] of this.sessions) if (s.user === username) this.sessions.delete(t);
		this.persist();
	}
	listUsers() {
		return [...this.users.values()].map((u) => ({
			username: u.username,
			role: u.role,
			updatedAt: u.updatedAt
		}));
	}
	createSession(username) {
		const token = randomBytes(32).toString("base64url");
		this.sessions.set(token, {
			user: username,
			exp: Date.now() + this.ttlMs
		});
		this.persistSessions();
		return {
			token,
			maxAge: Math.floor(this.ttlMs / 1e3)
		};
	}
	/** 校验会话；剩余不足半程时顺绪续期（滑动过期）。 */
	checkSession(token) {
		if (!token) return null;
		const s = this.sessions.get(token);
		if (!s) return null;
		const now = Date.now();
		if (s.exp <= now) {
			this.sessions.delete(token);
			this.persistSessions();
			return null;
		}
		if (s.exp - now < this.ttlMs / 2) {
			s.exp = now + this.ttlMs;
			this.persistSessions();
		}
		const u = this.users.get(s.user);
		if (!u) return null;
		return {
			username: u.username,
			role: u.role
		};
	}
	dropSession(token) {
		if (!token) return;
		this.sessions.delete(token);
		this.persistSessions();
	}
	lockRemaining(key) {
		const a = this.attempts.get(key);
		if (!a) return 0;
		return Math.max(0, a.lockUntil - Date.now());
	}
	recordLoginResult(key, ok) {
		const a = this.attempts.get(key) ?? {
			fails: 0,
			lockUntil: 0
		};
		if (ok) {
			this.attempts.delete(key);
			return;
		}
		a.fails += 1;
		if (a.fails >= LOCK_FAILS) {
			a.lockUntil = Date.now() + LOCK_MS;
			a.fails = 0;
		}
		this.attempts.set(key, a);
	}
};
//#endregion
//#region server/providers/http.ts
/** 两个 Git 托管源共用的形状与 HTTP 帮手（超时 + 重试 + 分页惯例）。 */
var HttpError = class extends Error {
	status;
	constructor(status, message) {
		super(message || `HTTP ${status}`);
		this.status = status;
	}
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/**
* 拉一个 JSON 接口。网络错误 / 5xx / 429 重试（线性退避），其余 4xx 直接抛 HttpError。
* 服务器在国内访问 GitHub 偶发抖动，重试是保命手段。
*/
async function fetchJson(url, headers, timeoutMs = 15e3, retries = 2) {
	let lastErr;
	for (let attempt = 0; attempt <= retries; attempt++) {
		const ctrl = new AbortController();
		const timer = setTimeout(() => ctrl.abort(), timeoutMs);
		try {
			const res = await fetch(url, {
				headers,
				signal: ctrl.signal,
				redirect: "follow"
			});
			if (res.status === 429 || res.status >= 500) {
				lastErr = new HttpError(res.status, `HTTP ${res.status}`);
				if (attempt < retries) {
					await sleep(700 * (attempt + 1) + Math.random() * 400);
					continue;
				}
				throw lastErr;
			}
			if (!res.ok) {
				let detail = "";
				try {
					const j = await res.json();
					detail = String(j?.message || j?.error?.message || j?.error || "");
				} catch {}
				throw new HttpError(res.status, detail.slice(0, 300));
			}
			return await res.json();
		} catch (e) {
			if (e instanceof HttpError) throw e;
			lastErr = e;
			if (attempt < retries) {
				await sleep(700 * (attempt + 1) + Math.random() * 400);
				continue;
			}
			const msg = e instanceof Error ? e.message : String(e);
			throw new Error(ctrl.signal.aborted ? `请求超时（${timeoutMs}ms）` : msg);
		} finally {
			clearTimeout(timer);
		}
	}
	throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}
/** commit message → subject（首行）+ body（其余，截断）。 */
function splitMessage(msg) {
	const clean = String(msg || "").replace(/\r/g, "");
	const nl = clean.indexOf("\n");
	if (nl < 0) return { subject: clean.trim().slice(0, 200) };
	const body = clean.slice(nl + 1).trim();
	return {
		subject: clean.slice(0, nl).trim().slice(0, 200),
		body: body ? body.slice(0, 600) : void 0
	};
}
/** 把 provider 错误翻译成面板上能读懂的话。 */
function friendlyError(e, providerLabel) {
	if (e instanceof HttpError) {
		if (e.status === 404) return `仓库不存在，或 ${providerLabel} 令牌无权访问（私有仓库需配置令牌）`;
		if (e.status === 401 || e.status === 403) return `${providerLabel} 拒绝访问（令牌无效或无权限）`;
		return `${providerLabel} 接口错误: HTTP ${e.status} ${e.message}`.trim();
	}
	return `${providerLabel} 请求失败: ${e instanceof Error ? e.message : String(e)}`;
}
//#endregion
//#region server/git-sync.ts
/**
* 同步引擎：把绑定仓库的新提交收集成 CommitInfo[]（不改 store，写入由调用方做）。
*  - 水位线：项目 lastGitSyncAt，往前留 24h 重叠窗口，配合 hash 去重防漏拉
*  - 镜像去重：Gitee 和 GitHub 是同一仓库的镜像时，同 hash 只记一次，谁先拉到归谁
*  - 文件统计有预算（syncDetailMax）：只有最新的 N 条会去拿 detail，更老的只有标题
*/
const OVERLAP_MS = 864e5;
function commitText(c) {
	const stat = c.files > 0 ? ` （${c.files} 文件 +${c.insertions}/-${c.deletions}）` : "";
	return `${c.repoName} · ${c.short} ${c.subject}${stat}`;
}
function createSyncer(cfg, providers) {
	let running = false;
	function sinceFor(p, full) {
		const lookbackMs = cfg.gitLookbackDays * 864e5;
		if (full || !p.lastGitSyncAt) return new Date(Date.now() - lookbackMs).toISOString();
		const waterline = Date.parse(p.lastGitSyncAt);
		if (!Number.isFinite(waterline)) return new Date(Date.now() - lookbackMs).toISOString();
		return new Date(Math.max(waterline - OVERLAP_MS, Date.now() - lookbackMs)).toISOString();
	}
	async function collect(p, known, opts = {}) {
		const since = sinceFor(p, Boolean(opts.full));
		const outcomes = [];
		const gathered = [];
		const seen = new Set(known);
		const staged = [];
		for (const ref of p.repos) {
			const provider = providers[ref.provider];
			if (!provider) {
				outcomes.push({
					provider: ref.provider,
					fullName: repoFullName(ref),
					scanned: 0,
					added: 0,
					ok: false,
					error: "该来源未启用（缺少令牌或配置）"
				});
				continue;
			}
			let lites;
			try {
				lites = await provider.listCommits(ref, since);
			} catch (e) {
				outcomes.push({
					provider: provider.label,
					fullName: repoFullName(ref),
					scanned: 0,
					added: 0,
					ok: false,
					error: friendlyError(e, provider.label)
				});
				continue;
			}
			let added = 0;
			for (const lite of lites) {
				if (seen.has(lite.hash)) continue;
				seen.add(lite.hash);
				added += 1;
				gathered.push({
					hash: lite.hash,
					short: lite.hash.slice(0, 8),
					provider: ref.provider,
					owner: ref.owner,
					repo: ref.repo,
					repoName: repoFullName(ref),
					author: lite.author,
					at: lite.at,
					subject: lite.subject,
					body: lite.body,
					files: 0,
					insertions: 0,
					deletions: 0,
					url: lite.url
				});
			}
			outcomes.push({
				provider: provider.label,
				fullName: repoFullName(ref),
				scanned: lites.length,
				added,
				ok: true
			});
			if (added > 0) staged.push({
				ref,
				provider,
				lites
			});
		}
		let budget = cfg.syncDetailMax;
		gathered.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
		for (const c of gathered) {
			if (budget <= 0) break;
			const provider = providers[c.provider];
			if (!provider) continue;
			const ref = {
				provider: c.provider,
				owner: c.owner,
				repo: c.repo
			};
			const detail = await provider.getCommitDetail(ref, c.hash);
			if (detail) {
				c.files = detail.files;
				c.insertions = detail.insertions;
				c.deletions = detail.deletions;
				c.fileList = detail.fileList.length ? detail.fileList : void 0;
			}
			budget -= 1;
		}
		gathered.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
		return {
			commits: gathered,
			outcomes
		};
	}
	return {
		collect,
		isRunning: () => running,
		setRunning: (v) => {
			running = v;
		}
	};
}
//#endregion
//#region server/providers/gitee.ts
const PAGE_CAP$1 = 10;
function createGiteeProvider(token, apiBase) {
	const headers = { accept: "application/json" };
	if (token) headers.authorization = `Bearer ${token}`;
	return {
		kind: "gitee",
		label: "Gitee",
		configured: Boolean(token),
		async listOwnedRepos() {
			const out = [];
			for (let page = 1; page <= PAGE_CAP$1; page++) {
				const batch = await fetchJson(`${apiBase}/user/repos?visibility=all&sort=updated&direction=desc&page=${page}&per_page=100`, headers);
				if (!Array.isArray(batch) || batch.length === 0) break;
				for (const r of batch) {
					const owner = String(r?.namespace?.path || r?.owner?.login || "");
					const repo = String(r?.path || "");
					if (!owner || !repo) continue;
					out.push({
						owner,
						repo,
						name: String(r?.name || repo),
						description: r?.description ? String(r.description).slice(0, 300) : void 0,
						updatedAt: r?.updated_at ? String(r.updated_at) : void 0,
						isFork: Boolean(r?.fork)
					});
				}
				if (batch.length < 100) break;
			}
			return out;
		},
		async listPulls(ref) {
			const list = await fetchJson(`${apiBase}/repos/${ref.owner}/${ref.repo}/pulls?state=open&sort=updated&direction=desc&per_page=20`, headers);
			if (!Array.isArray(list)) return [];
			return list.map((p) => ({
				provider: "gitee",
				fullName: repoFullName(ref),
				number: Number(p?.number) || 0,
				title: String(p?.title ?? ""),
				author: String(p?.user?.login ?? ""),
				branch: String(p?.head?.ref ?? ""),
				createdAt: String(p?.created_at ?? ""),
				updatedAt: String(p?.updated_at ?? ""),
				draft: Boolean(p?.draft),
				url: String(p?.html_url ?? `https://gitee.com/${ref.owner}/${ref.repo}/pulls/${p?.number ?? ""}`)
			}));
		},
		async listCommits(ref, sinceIso) {
			const out = [];
			for (let page = 1; page <= PAGE_CAP$1; page++) {
				const batch = await fetchJson(`${apiBase}/repos/${ref.owner}/${ref.repo}/commits?since=${encodeURIComponent(sinceIso)}&page=${page}&per_page=100&direction=desc`, headers);
				if (!Array.isArray(batch) || batch.length === 0) break;
				for (const c of batch) {
					const { subject, body } = splitMessage(String(c?.commit?.message ?? ""));
					const dateRaw = c?.commit?.author?.date || c?.commit?.committer?.date;
					const t = Date.parse(String(dateRaw ?? ""));
					out.push({
						hash: String(c?.sha ?? ""),
						at: Number.isFinite(t) ? new Date(t).toISOString() : (/* @__PURE__ */ new Date()).toISOString(),
						author: String(c?.commit?.author?.name ?? ""),
						subject,
						body,
						url: c?.html_url ? String(c.html_url) : void 0
					});
				}
				if (batch.length < 100) break;
			}
			return out.filter((c) => c.hash);
		},
		async getCommitDetail(ref, hash) {
			try {
				const d = await fetchJson(`${apiBase}/repos/${ref.owner}/${ref.repo}/commits/${hash}`, headers);
				const files = Array.isArray(d?.files) ? d.files : [];
				let insertions = 0;
				let deletions = 0;
				const fileList = [];
				for (const f of files) {
					insertions += Number(f?.additions) || 0;
					deletions += Number(f?.deletions) || 0;
					if (fileList.length < 12 && f?.filename) fileList.push(String(f.filename));
				}
				return {
					files: files.length,
					insertions,
					deletions,
					fileList
				};
			} catch {
				return null;
			}
		},
		async getRepoSummary(ref) {
			const base = {
				provider: "gitee",
				fullName: repoFullName(ref),
				ok: false
			};
			try {
				const r = await fetchJson(`${apiBase}/repos/${ref.owner}/${ref.repo}`, headers);
				const summary = {
					...base,
					ok: true,
					defaultBranch: r?.default_branch || void 0,
					description: r?.description ? String(r.description).slice(0, 300) : void 0,
					isPrivate: Boolean(r?.private),
					htmlUrl: r?.html_url ? String(r.html_url).replace(/\.git$/, "") : `https://gitee.com/${ref.owner}/${ref.repo}`,
					pushedAt: r?.pushed_at || r?.updated_at || null
				};
				try {
					const last = await fetchJson(`${apiBase}/repos/${ref.owner}/${ref.repo}/commits?page=1&per_page=1&direction=desc`, headers);
					if (Array.isArray(last) && last[0]) {
						const { subject } = splitMessage(String(last[0]?.commit?.message ?? ""));
						const t = Date.parse(String(last[0]?.commit?.author?.date ?? ""));
						summary.lastCommitAt = Number.isFinite(t) ? new Date(t).toISOString() : null;
						summary.lastSubject = subject;
					}
				} catch {}
				return summary;
			} catch (e) {
				return {
					...base,
					error: friendlyError(e, "Gitee")
				};
			}
		}
	};
}
//#endregion
//#region server/providers/github.ts
const PAGE_CAP = 10;
function createGithubProvider(token, apiBase) {
	const headers = {
		accept: "application/vnd.github+json",
		"x-github-api-version": "2022-11-28",
		"user-agent": "project-hub/0.1"
	};
	if (token) headers.authorization = `Bearer ${token}`;
	return {
		kind: "github",
		label: "GitHub",
		configured: Boolean(token),
		async listOwnedRepos() {
			const out = [];
			for (let page = 1; page <= PAGE_CAP; page++) {
				const batch = await fetchJson(`${apiBase}/user/repos?visibility=all&affiliation=owner&sort=updated&direction=desc&page=${page}&per_page=100`, headers);
				if (!Array.isArray(batch) || batch.length === 0) break;
				for (const r of batch) {
					const owner = String(r?.owner?.login || "");
					const repo = String(r?.name || "");
					if (!owner || !repo) continue;
					out.push({
						owner,
						repo,
						name: repo,
						description: r?.description ? String(r.description).slice(0, 300) : void 0,
						updatedAt: r?.updated_at ? String(r.updated_at) : void 0,
						isFork: Boolean(r?.fork)
					});
				}
				if (batch.length < 100) break;
			}
			return out;
		},
		async listPulls(ref) {
			const list = await fetchJson(`${apiBase}/repos/${ref.owner}/${ref.repo}/pulls?state=open&sort=updated&direction=desc&per_page=20`, headers);
			if (!Array.isArray(list)) return [];
			return list.map((p) => ({
				provider: "github",
				fullName: repoFullName(ref),
				number: Number(p?.number) || 0,
				title: String(p?.title ?? ""),
				author: String(p?.user?.login ?? ""),
				branch: String(p?.head?.ref ?? ""),
				createdAt: String(p?.created_at ?? ""),
				updatedAt: String(p?.updated_at ?? ""),
				draft: Boolean(p?.draft),
				url: String(p?.html_url ?? `https://github.com/${ref.owner}/${ref.repo}/pull/${p?.number ?? ""}`)
			}));
		},
		async listCommits(ref, sinceIso) {
			const out = [];
			for (let page = 1; page <= PAGE_CAP; page++) {
				const batch = await fetchJson(`${apiBase}/repos/${ref.owner}/${ref.repo}/commits?since=${encodeURIComponent(sinceIso)}&per_page=100&page=${page}`, headers);
				if (!Array.isArray(batch) || batch.length === 0) break;
				for (const c of batch) {
					const { subject, body } = splitMessage(String(c?.commit?.message ?? ""));
					const t = Date.parse(String(c?.commit?.author?.date ?? ""));
					out.push({
						hash: String(c?.sha ?? ""),
						at: Number.isFinite(t) ? new Date(t).toISOString() : (/* @__PURE__ */ new Date()).toISOString(),
						author: String(c?.commit?.author?.name ?? ""),
						subject,
						body,
						url: c?.html_url ? String(c.html_url) : void 0
					});
				}
				if (batch.length < 100) break;
			}
			return out.filter((c) => c.hash);
		},
		async getCommitDetail(ref, hash) {
			try {
				const d = await fetchJson(`${apiBase}/repos/${ref.owner}/${ref.repo}/commits/${hash}`, headers);
				const files = Array.isArray(d?.files) ? d.files : [];
				const insertions = Number(d?.stats?.additions) || 0;
				const deletions = Number(d?.stats?.deletions) || 0;
				const fileList = [];
				for (const f of files) if (fileList.length < 12 && f?.filename) fileList.push(String(f.filename));
				return {
					files: files.length,
					insertions,
					deletions,
					fileList
				};
			} catch {
				return null;
			}
		},
		async getRepoSummary(ref) {
			const base = {
				provider: "github",
				fullName: repoFullName(ref),
				ok: false
			};
			try {
				const r = await fetchJson(`${apiBase}/repos/${ref.owner}/${ref.repo}`, headers);
				const summary = {
					...base,
					ok: true,
					defaultBranch: r?.default_branch || void 0,
					description: r?.description ? String(r.description).slice(0, 300) : void 0,
					isPrivate: Boolean(r?.private),
					htmlUrl: r?.html_url ? String(r.html_url) : `https://github.com/${ref.owner}/${ref.repo}`,
					pushedAt: r?.pushed_at || null
				};
				try {
					const last = await fetchJson(`${apiBase}/repos/${ref.owner}/${ref.repo}/commits?per_page=1&page=1`, headers);
					if (Array.isArray(last) && last[0]) {
						const { subject } = splitMessage(String(last[0]?.commit?.message ?? ""));
						const t = Date.parse(String(last[0]?.commit?.author?.date ?? ""));
						summary.lastCommitAt = Number.isFinite(t) ? new Date(t).toISOString() : null;
						summary.lastSubject = subject;
					}
				} catch {}
				return summary;
			} catch (e) {
				return {
					...base,
					error: friendlyError(e, "GitHub")
				};
			}
		}
	};
}
//#endregion
//#region server/index.ts
/**
* project-hub 独立服务：
*  GET  / + /main.js + /favicon.svg        静态面板（登录页由前端渲染）
*  POST /api/auth/login|logout|password    账号密码会话（其余 /api 均需登录）
*  GET  /api/health                        探活（公开）
*  ……业务 API 见下方路由表。
*/
const API_PREFIX = "/api";
const BODY_LIMIT = 1048576;
const COOKIE_NAME = "ph_session";
const cfg = loadConfig();
const store = openStore(cfg.dataDir);
const auth = new Auth(cfg.dataDir, cfg.authUser, cfg.authPassword, cfg.sessionTtlHours * 3600 * 1e3);
const providers = {
	gitee: cfg.giteeToken ? createGiteeProvider(cfg.giteeToken, cfg.giteeApi) : void 0,
	github: cfg.githubToken ? createGithubProvider(cfg.githubToken, cfg.githubApi) : void 0
};
const syncer = createSyncer(cfg, providers);
function send(res, code, body, extraHeaders = {}) {
	const payload = JSON.stringify(body);
	res.writeHead(code, {
		"content-type": "application/json; charset=utf-8",
		"cache-control": "no-store",
		"x-content-type-options": "nosniff",
		...extraHeaders
	});
	res.end(payload);
}
const ok = (res, body = {}, extra) => send(res, 200, {
	ok: true,
	...body
}, extra);
const fail = (res, code, message) => send(res, code, {
	ok: false,
	error: String(message instanceof Error ? message.message : message)
});
function readBody(req) {
	return new Promise((resolve, reject) => {
		let size = 0;
		const chunks = [];
		req.on("data", (c) => {
			size += c.length;
			if (size > BODY_LIMIT) {
				reject(/* @__PURE__ */ new Error("请求体过大"));
				req.destroy();
				return;
			}
			chunks.push(c);
		});
		req.on("end", () => {
			try {
				resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
			} catch {
				resolve({});
			}
		});
		req.on("error", (e) => reject(e));
	});
}
function readCookie(req, name) {
	const raw = req.headers.cookie;
	if (!raw) return void 0;
	for (const part of raw.split(";")) {
		const eq = part.indexOf("=");
		if (eq < 0) continue;
		if (part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
	}
}
function clientKey(req) {
	if (cfg.trustProxy) {
		const real = req.headers["x-real-ip"];
		if (typeof real === "string" && real.trim()) return real.trim();
	}
	return req.socket.remoteAddress || "unknown";
}
function sessionCookie(token, maxAge) {
	const parts = [
		`${COOKIE_NAME}=${token}`,
		"Path=/",
		"HttpOnly",
		"SameSite=Lax",
		`Max-Age=${maxAge}`
	];
	if (cfg.cookieSecure) parts.push("Secure");
	return parts.join("; ");
}
const clearCookie = `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
const MIME = {
	".html": "text/html; charset=utf-8",
	".js": "text/javascript; charset=utf-8",
	".svg": "image/svg+xml",
	".png": "image/png",
	".webp": "image/webp"
};
function extractTitle(html) {
	return (html.match(/<title>([^<]+)<\/title>/i)?.[1] ?? "").trim().split("·")[0].trim() || "未命名";
}
function listVariants(rootDir) {
	try {
		return readdirSync(rootDir, { withFileTypes: true }).filter((e) => e.isDirectory() && /^[a-z0-9][a-z0-9-]*$/i.test(e.name)).filter((e) => existsSync(join(rootDir, e.name, "index.html"))).map((e) => {
			const html = readFileSync(join(rootDir, e.name, "index.html"), "utf8");
			return {
				id: e.name.replace(/^ui-/, ""),
				dir: e.name,
				label: extractTitle(html)
			};
		});
	} catch {
		return [];
	}
}
const uiVariants = listVariants(cfg.webVariantsDir);
const defaultUiLabel = existsSync(join(cfg.webDir, "index.html")) ? extractTitle(readFileSync(join(cfg.webDir, "index.html"), "utf8")) : "默认";
/** 浮空气泡切换器（注入到每个 UI 页面底部；样式带 phvs- 前缀，避免与宿主 UI 冲突）。 */
function switcherWidget() {
	return `<style id="phvs-style">
.phvs-bubble{position:fixed;right:18px;bottom:18px;width:44px;height:44px;border-radius:50%;
  background:rgba(22,28,48,0.42);border:1px solid rgba(255,255,255,0.35);backdrop-filter:blur(8px);
  -webkit-backdrop-filter:blur(8px);color:#fff;font-size:19px;display:flex;align-items:center;justify-content:center;
  cursor:pointer;z-index:2147483000;opacity:.42;transition:opacity .25s,transform .25s;user-select:none;
  box-shadow:0 4px 18px rgba(0,0,0,0.35);font-family:system-ui,sans-serif}
.phvs-bubble:hover{opacity:1;transform:translateY(-2px)}
.phvs-badge{position:absolute;top:-4px;right:-4px;min-width:18px;height:18px;border-radius:9px;
  background:#e5484d;color:#fff;font-size:11px;font-weight:700;display:none;align-items:center;
  justify-content:center;padding:0 5px;box-shadow:0 2px 6px rgba(0,0,0,0.4)}
.phvs-badge.on{display:flex}
.phvs-menu{position:fixed;right:18px;bottom:72px;min-width:210px;max-width:340px;max-height:min(480px,64vh);overflow:auto;
  background:rgba(14,19,38,0.88);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);
  border:1px solid rgba(255,255,255,0.22);border-radius:12px;padding:6px;z-index:2147483000;
  box-shadow:0 12px 40px rgba(0,0,0,0.5);display:none;font-family:system-ui,sans-serif}
.phvs-menu.open{display:block}
.phvs-menu .phvs-item{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 12px;
  border-radius:8px;color:#dfe6f5;font-size:13px;cursor:pointer;white-space:nowrap}
.phvs-menu .phvs-item:hover{background:rgba(255,255,255,0.10)}
.phvs-menu .phvs-item.on{color:#f2d492;background:rgba(242,212,146,0.12);font-weight:600}
.phvs-menu .phvs-cap{padding:8px 12px 4px;font-size:10px;letter-spacing:.14em;color:#8d99bb}
.phvs-pr{display:block;padding:8px 12px;border-radius:8px;color:#dfe6f5;text-decoration:none}
.phvs-pr:hover{background:rgba(255,255,255,0.10)}
.phvs-pr .t{font-size:12.5px;line-height:1.45;white-space:normal}
.phvs-pr .m{font-size:10.5px;color:#8d99bb;margin-top:3px;display:flex;gap:8px;flex-wrap:wrap}
.phvs-div{height:1px;background:rgba(255,255,255,0.10);margin:6px 4px}
</style>
<script id="phvs-script">(function(){
  var b=document.createElement('div');b.className='phvs-bubble';b.title='界面切换 / 待审拉取请求';b.textContent='◈';
  var badge=document.createElement('span');badge.className='phvs-badge';b.appendChild(badge);
  var m=document.createElement('div');m.className='phvs-menu';
  var uis=[],pulls=[];
  function path(){return location.pathname.replace(/\\/$/,'')}
  function esc(s){return String(s).replace(/</g,'&lt;')}
  function ago(iso){var s=(Date.now()-Date.parse(iso))/1000;if(s<3600)return Math.max(1,s/60|0)+' 分钟前';if(s<86400)return (s/3600|0)+' 小时前';return (s/86400|0)+' 天前'}
  function render(){
    var html='';
    if(pulls.length){
      html+='<div class="phvs-cap">待审拉取请求 · PULL REQUESTS ('+pulls.length+')</div>';
      pulls.slice(0,15).forEach(function(p){
        html+='<a class="phvs-pr" href="'+esc(p.url)+'" target="_blank" rel="noreferrer">'
          +'<div class="t">'+(p.draft?'[草稿] ':'')+esc(p.fullName)+' #'+p.number+' · '+esc(p.title)+'</div>'
          +'<div class="m"><span>'+esc(p.provider==='github'?'GitHub':'Gitee')+'</span><span>⑂ '+esc(p.branch)+'</span><span>@'+esc(p.author)+'</span><span>'+ago(p.updatedAt)+'</span></div></a>';
      });
      if(pulls.length>15)html+='<div class="phvs-cap">…另有 '+(pulls.length-15)+' 条</div>';
      html+='<div class="phvs-div"></div>';
    }
    html+='<div class="phvs-cap">界面 · UI SKINS</div>';
    var cur=path();
    uis.forEach(function(u){
      var on=cur===u.path.replace(/\\/$/,'');
      html+='<div class="phvs-item'+(on?' on':'')+'" data-p="'+u.path+'"><span>'+esc(u.label)+'</span><span style="opacity:.45;font-size:11px">'+(u.path==='/'?'默认':u.path)+'</span></div>';
    });
    m.innerHTML=html;
    m.querySelectorAll('.phvs-item').forEach(function(i){i.onclick=function(){location.href=i.getAttribute('data-p')}});
    badge.textContent=pulls.length>99?'99+':String(pulls.length);
    badge.classList.toggle('on',pulls.length>0);
  }
  fetch('/api/uis').then(function(r){return r.json()}).then(function(d){uis=d.uis||[];render()}).catch(function(){});
  function loadPulls(){fetch('/api/pulls').then(function(r){if(!r.ok)throw 0;return r.json()}).then(function(d){pulls=d.pulls||[];render()}).catch(function(){pulls=[];render()})}
  loadPulls();
  b.onclick=function(e){e.stopPropagation();m.classList.toggle('open');loadPulls()};
  document.addEventListener('click',function(){m.classList.remove('open')});
  m.onclick=function(e){e.stopPropagation()};
  // 挂在 documentElement 上：宿主 UI 若重写 body.innerHTML（登录流程常见）也冲不掉
  function boot(){document.documentElement.appendChild(b);document.documentElement.appendChild(m)}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
})();<\/script>`;
}
/** 绝对引用改写到 variant 前缀下，并注入气泡。 */
function serveUiHtml(fullPath, prefix, res) {
	let html = readFileSync(fullPath, "utf8");
	if (prefix) html = html.replace(/(src|href)=(["'])\/main\.js\2/gi, `$1=$2${prefix}/main.js$2`).replace(/(src|href)=(["'])\/favicon\.svg\2/gi, `$1=$2${prefix}/favicon.svg$2`);
	const rawTitle = html.match(/<title>([^<]*)<\/title>/i)?.[1] ?? "";
	const theme = rawTitle.split("·")[0].trim();
	if (rawTitle) html = html.replace(/<title>[^<]*<\/title>/i, `<title>项目管理面板 · ${theme}</title>`);
	html = html.replace(/<\/body>/i, () => switcherWidget() + "</body>");
	if (!html.includes("phvs-bubble")) html += switcherWidget();
	res.writeHead(200, {
		"content-type": "text/html; charset=utf-8",
		"cache-control": "no-cache",
		"x-content-type-options": "nosniff",
		"x-frame-options": "DENY",
		"referrer-policy": "same-origin"
	});
	res.end(html);
}
function serveFile(fullPath, res) {
	if (!existsSync(fullPath)) return false;
	const ext = fullPath.slice(fullPath.lastIndexOf("."));
	res.writeHead(200, {
		"content-type": MIME[ext] || "application/octet-stream",
		"cache-control": "no-cache",
		"x-content-type-options": "nosniff",
		"x-frame-options": "DENY",
		"referrer-policy": "same-origin"
	});
	res.end(readFileSync(fullPath));
	return true;
}
function serveStatic(req, res) {
	if (req.method !== "GET") return false;
	const path = decodeURIComponent((req.url ?? "/").split("?")[0]);
	const vm = path.match(/^\/ui\/([a-z0-9-]+)(\/(?:index\.html|main\.js|favicon\.svg)?)?\/?$/i);
	if (vm) {
		const v = uiVariants.find((x) => x.id === vm[1]);
		if (!v) return false;
		const base = join(cfg.webVariantsDir, v.dir);
		const sub = (vm[2] || "/").replace(/^\//, "");
		if (sub === "" || sub === "index.html") {
			serveUiHtml(join(base, "index.html"), `/ui/${v.id}`, res);
			return true;
		}
		return serveFile(join(base, sub), res);
	}
	if (path === "/" || path === "/index.html") {
		if (!existsSync(join(cfg.webDir, "index.html"))) return false;
		serveUiHtml(join(cfg.webDir, "index.html"), "", res);
		return true;
	}
	if (path === "/main.js" || path === "/favicon.svg") return serveFile(join(cfg.webDir, path.slice(1)), res);
	return false;
}
const repoSummaryCache = /* @__PURE__ */ new Map();
const SUMMARY_TTL_OK = 6e5;
const SUMMARY_TTL_ERR = 9e4;
async function getRepoSummaryCached(ref) {
	const key = `${ref.provider}:${ref.owner}/${ref.repo}`;
	const hit = repoSummaryCache.get(key);
	const ttl = hit && hit.data?.ok ? SUMMARY_TTL_OK : SUMMARY_TTL_ERR;
	if (hit && Date.now() - hit.at < ttl) return hit.data;
	const provider = providers[ref.provider];
	let data;
	if (!provider) data = {
		provider: ref.provider,
		fullName: `${ref.owner}/${ref.repo}`,
		ok: false,
		error: "该来源未启用"
	};
	else data = await provider.getRepoSummary(ref);
	repoSummaryCache.set(key, {
		at: Date.now(),
		data
	});
	if (!data.ok && hit?.data?.ok) return {
		...hit.data,
		stale: true
	};
	return data;
}
async function syncProject(p, opts = {}) {
	const known = store.knownHashes(p.id);
	const { commits, outcomes } = await syncer.collect(p, known, opts);
	for (const c of commits) try {
		store.addLog(p.id, commitText(c), "git-commit", c);
	} catch {}
	if (p.repos.length > 0) store.update(p.id, { lastGitSyncAt: (/* @__PURE__ */ new Date()).toISOString() });
	return {
		id: p.id,
		name: p.name,
		added: commits.length,
		outcomes
	};
}
/**
* 自动立项：把 Gitee / GitHub 账号下尚未绑定到任何项目的非 fork 仓库导入为项目。
* 用户主动解绑/销毁过的仓库在 meta.importSkip 里，不再复活。
*/
async function importMissing(kind) {
	const provider = providers[kind];
	if (!(kind === "gitee" ? cfg.autoImportGitee : cfg.autoImportGithub) || !provider?.configured || !provider.listOwnedRepos) return [];
	let owned;
	try {
		owned = await provider.listOwnedRepos();
	} catch (e) {
		console.warn(`[import] ${kind} 仓库枚举失败:`, e instanceof Error ? e.message : e);
		return [];
	}
	const bound = new Set(store.all().flatMap((p) => p.repos.map(serializeRepo)));
	const skip = new Set(store.meta().importSkip ?? []);
	const created = [];
	for (const r of owned) {
		if (r.isFork && kind === "gitee") continue;
		const key = `${kind}:${r.owner}/${r.repo}`;
		if (bound.has(key) || skip.has(key)) continue;
		const p = store.create({
			name: r.name || r.repo,
			description: r.description || "",
			status: "active",
			repos: [key]
		});
		created.push(`${p.id} ${p.name} (${r.owner}/${r.repo})`);
	}
	if (created.length > 0) console.log(`[import] 自 ${provider.label} 自动立项 ${created.length} 个: ` + created.join("、"));
	return created;
}
const pullsCache = /* @__PURE__ */ new Map();
const PULLS_TTL = 3e5;
const PULLS_TTL_ERR = 9e4;
async function pullsForRef(ref) {
	const key = `${ref.provider}:${ref.owner}/${ref.repo}`;
	const isErr = (d) => d.length === 1 && d[0]?.err === true;
	const hit = pullsCache.get(key);
	if (hit && Date.now() - hit.at < (isErr(hit.data) ? PULLS_TTL_ERR : PULLS_TTL)) return hit.data;
	const provider = providers[ref.provider];
	let data = [];
	if (provider?.listPulls) try {
		data = await provider.listPulls(ref);
	} catch (e) {
		data = [{
			err: true,
			fullName: repoFullName(ref),
			provider: ref.provider,
			error: e instanceof Error ? e.message : String(e)
		}];
	}
	pullsCache.set(key, {
		at: Date.now(),
		data
	});
	return data;
}
async function pullsForRefs(refs) {
	const unique = /* @__PURE__ */ new Map();
	for (const r of refs) unique.set(serializeRepo(r), r);
	return (await Promise.all([...unique.values()].map((r) => pullsForRef(r)))).flat().filter((x) => !x.err).sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
}
async function syncAllProjects(opts = {}) {
	const imported = [...await importMissing("gitee"), ...await importMissing("github")];
	const reports = [];
	for (const p of store.all()) {
		if (p.repos.length === 0) continue;
		try {
			reports.push(await syncProject(p, opts));
		} catch (e) {
			reports.push({
				id: p.id,
				name: p.name,
				added: 0,
				outcomes: [{
					provider: "-",
					fullName: "-",
					scanned: 0,
					added: 0,
					ok: false,
					error: String(e instanceof Error ? e.message : e)
				}]
			});
		}
	}
	store.touchMeta({ lastSyncAt: (/* @__PURE__ */ new Date()).toISOString() });
	return {
		projects: reports,
		added: reports.reduce((n, r) => n + r.added, 0),
		imported
	};
}
let timer = null;
function scheduleSync() {
	if (!Object.values(providers).some(Boolean) || cfg.syncIntervalMin <= 0) return;
	const run = async (reason) => {
		if (syncer.isRunning()) return;
		if (store.all().every((p) => p.repos.length === 0)) return;
		syncer.setRunning(true);
		try {
			const { added } = await syncAllProjects();
			console.log(`[sync] 定时同步完成（${reason}）：新增 ${added} 条提交`);
		} catch (e) {
			console.warn("[sync] 定时同步失败:", e instanceof Error ? e.message : e);
		} finally {
			syncer.setRunning(false);
		}
	};
	setTimeout(() => void run("启动首轮"), 3e4).unref?.();
	timer = setInterval(() => void run("定时"), cfg.syncIntervalMin * 60 * 1e3);
	timer.unref?.();
}
async function handleApi(req, res) {
	const url = new URL(req.url ?? "/", "http://localhost");
	const path = url.pathname.slice(4);
	const method = req.method ?? "GET";
	if (method === "GET" && path === "/health") return ok(res, {
		uptime: Math.floor(process.uptime()),
		providers: {
			gitee: providers.gitee?.configured ?? false,
			github: providers.github?.configured ?? false
		}
	});
	if (method === "GET" && path === "/uis") return ok(res, { uis: [{
		label: defaultUiLabel,
		path: "/"
	}, ...uiVariants.map((v) => ({
		label: v.label,
		path: `/ui/${v.id}/`
	}))] });
	if (method === "POST" && path === "/auth/login") {
		const key = clientKey(req);
		const locked = auth.lockRemaining(key);
		if (locked > 0) return send(res, 429, {
			ok: false,
			error: `尝试过于频繁，请 ${Math.ceil(locked / 6e4)} 分钟后再试`
		}, { "retry-after": String(Math.ceil(locked / 1e3)) });
		const body = await readBody(req);
		const u = auth.verify(String(body.username ?? ""), String(body.password ?? ""));
		auth.recordLoginResult(key, Boolean(u));
		if (!u) return fail(res, 401, "用户名或密码不正确");
		const { token, maxAge } = auth.createSession(u.username);
		return ok(res, {
			username: u.username,
			role: u.role
		}, { "set-cookie": sessionCookie(token, maxAge) });
	}
	const session = auth.checkSession(readCookie(req, COOKIE_NAME));
	if (!session) return send(res, 401, {
		ok: false,
		error: "未登录或会话已过期"
	});
	const isAdmin = session.role === "admin";
	if (!isAdmin && method === "POST" && path !== "/auth/logout" && path !== "/auth/password") return fail(res, 403, "临时账户为只读，仅可浏览");
	if (method === "POST" && path === "/auth/logout") {
		auth.dropSession(readCookie(req, COOKIE_NAME));
		return ok(res, {}, { "set-cookie": clearCookie });
	}
	if (method === "GET" && path === "/auth/me") return ok(res, {
		username: session.username,
		role: session.role
	});
	if (method === "POST" && path === "/auth/password") {
		const body = await readBody(req);
		auth.changePassword(session.username, String(body.oldPassword ?? ""), String(body.newPassword ?? ""));
		return ok(res);
	}
	if (isAdmin && method === "GET" && path === "/users") return ok(res, { users: auth.listUsers() });
	if (isAdmin && method === "POST" && path === "/users") {
		const body = await readBody(req);
		const u = auth.upsertUser(String(body.username ?? ""), String(body.password ?? ""), body.role === "viewer" ? "viewer" : "admin");
		return ok(res, { user: {
			username: u.username,
			role: u.role
		} });
	}
	if (isAdmin && method === "POST" && path === "/users/delete") {
		const body = await readBody(req);
		const name = String(body.username ?? "");
		if (name === session.username) return fail(res, 400, "不能删除当前登录的账户");
		auth.deleteUser(name);
		return ok(res);
	}
	if (method === "GET" && path === "/state") return ok(res, {
		projects: store.all(),
		meta: store.meta()
	});
	if (method === "GET" && path === "/pulls") {
		const refs = store.all().flatMap((p) => p.repos);
		return ok(res, { pulls: await pullsForRefs(refs) });
	}
	if (method === "GET" && path === "/project/pulls") {
		const id = String(url.searchParams.get("id") ?? "");
		const p = store.find(id);
		return ok(res, { pulls: await pullsForRefs(p.repos) });
	}
	if (method === "GET" && path === "/providers") return ok(res, { providers: {
		gitee: {
			label: "Gitee",
			configured: Boolean(providers.gitee?.configured)
		},
		github: {
			label: "GitHub",
			configured: Boolean(providers.github?.configured)
		}
	} });
	if (method === "POST" && path === "/project") {
		const body = await readBody(req);
		return ok(res, { project: store.create(body) });
	}
	if (method === "POST" && path === "/project/update") {
		const body = await readBody(req);
		return ok(res, { project: store.update(String(body.id ?? ""), body) });
	}
	if (method === "POST" && path === "/project/delete") {
		const body = await readBody(req);
		store.delete(String(body.id ?? ""));
		return ok(res);
	}
	if (method === "POST" && path === "/project/log") {
		const body = await readBody(req);
		return ok(res, { entry: store.addLog(String(body.id ?? ""), String(body.text ?? "")) });
	}
	if (method === "GET" && path === "/project/repos") {
		const id = String(url.searchParams.get("id") ?? "");
		const p = store.find(id);
		const summaries = await Promise.all(p.repos.map((r) => getRepoSummaryCached(r)));
		return ok(res, {
			repos: summaries,
			lastGitSyncAt: p.lastGitSyncAt ?? null
		});
	}
	if (method === "POST" && path === "/project/sync") {
		const body = await readBody(req);
		const report = await syncProject(store.find(String(body.id ?? "")), { full: Boolean(body.full) });
		return ok(res, {
			added: report.added,
			repos: report.outcomes.filter((o) => o.ok).length,
			outcomes: report.outcomes
		});
	}
	if (method === "POST" && path === "/sync") {
		const body = await readBody(req);
		if (syncer.isRunning()) return fail(res, 409, "已有同步在进行中");
		syncer.setRunning(true);
		try {
			const { projects, added, imported } = await syncAllProjects({ full: Boolean(body.full) });
			return ok(res, {
				added,
				imported,
				projects
			});
		} finally {
			syncer.setRunning(false);
		}
	}
	if (method === "GET" && path === "/validate-repo") {
		const raw = String(url.searchParams.get("ref") ?? "");
		const ref = parseRepoRef(raw);
		if (!ref) return fail(res, 400, `无法识别的仓库标识: ${raw}`);
		const provider = providers[ref.provider];
		if (!provider) return fail(res, 400, `${ref.provider} 来源未启用`);
		const summary = await provider.getRepoSummary(ref);
		return ok(res, { summary });
	}
	return send(res, 404, {
		ok: false,
		error: "not found"
	});
}
const server = createServer((req, res) => {
	(async () => {
		try {
			if (serveStatic(req, res)) return;
			if ((req.url ?? "").startsWith(API_PREFIX)) {
				await handleApi(req, res);
				return;
			}
			res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
			res.end("not found");
		} catch (e) {
			const msg = e instanceof Error ? e.message : String(e);
			if (!res.headersSent) fail(res, 400, msg);
			else res.end();
		}
	})();
});
server.listen(cfg.port, "0.0.0.0", () => {
	console.log(`[project-hub] 已启动: http://0.0.0.0:${cfg.port}`);
	console.log(`[project-hub] 数据目录: ${cfg.dataDir}`);
	console.log(`[project-hub] Gitee 令牌: ${providers.gitee ? "已配置" : "未配置（Gitee 同步已禁用）"}`);
	console.log(`[project-hub] GitHub 令牌: ${providers.github ? "已配置" : "未配置（GitHub 同步已禁用）"}`);
	if (cfg.syncIntervalMin > 0) console.log(`[project-hub] 定时同步: 每 ${cfg.syncIntervalMin} 分钟`);
	scheduleSync();
});
for (const sig of ["SIGTERM", "SIGINT"]) process.on(sig, () => {
	if (timer) clearInterval(timer);
	server.close(() => process.exit(0));
	setTimeout(() => process.exit(0), 3e3).unref();
});
//#endregion
export {};
