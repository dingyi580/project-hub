import { createServer } from "node:http";
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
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
		syncIntervalMin: env.SYNC_INTERVAL_MIN?.trim() === "0" ? 0 : int(env.SYNC_INTERVAL_MIN, 15, 5, 1440),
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
/** 仓库页面下的常见子路径：粘贴浏览器地址时一律截到仓库根。 */
const REPO_SUBPATH = /\/(?:tree|blob|commit|commits|pull|pulls|issues|releases|actions|wiki|settings|branches|tags)(\/|$)/i;
/**
* 解析用户输入：完整 URL（可带 .git、子路径、query、hash）或
* gitee:owner/repo / github:owner/repo 缩写。
* 浏览器地址栏里复制出来的常见形态——/tree/<分支>、?tab=…、#readme——都指回仓库根。
*/
function parseRepoRef(input) {
	const v = (input || "").trim();
	if (!v) return null;
	const url = v.match(/^https?:\/\/(?:www\.)?(gitee|github)\.com\/(.+)$/i);
	if (url) {
		let path = url[2].split(/[?#]/, 1)[0];
		const sub = path.match(REPO_SUBPATH);
		if (sub) path = path.slice(0, sub.index);
		const pair = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/;
		const m = path.match(pair) ?? url[2].split(/[?#]/, 1)[0].replace(/\/+$/, "").match(pair);
		if (m) return {
			provider: url[1].toLowerCase(),
			owner: m[1],
			repo: m[2]
		};
		return null;
	}
	const m = v.match(/^(gitee|github)[:/]([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?$/i);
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
/**
* 读项目库。文件不存在 → 空库；文件存在但解析失败 → 抛错拒绝启动。
* 不能退回空库：下一次任何写入都会用空库把原文件整个覆盖掉。
*/
function loadStore(file) {
	if (!existsSync(file)) return emptyStore();
	let raw;
	try {
		raw = JSON.parse(readFileSync(file, "utf8"));
	} catch (e) {
		throw new Error(corruptFileMessage(file, e));
	}
	return {
		...emptyStore(),
		...raw,
		meta: {
			lastSyncAt: null,
			...raw?.meta
		}
	};
}
function corruptFileMessage(file, cause) {
	return `数据文件无法解析: ${file}（${cause instanceof Error ? cause.message : String(cause)}）。为避免覆盖已有数据，服务拒绝启动。请修复该文件或从备份恢复；确认要从空白开始，就先把它移走再启动。`;
}
var ProjectStore = class {
	file;
	data;
	constructor(file) {
		this.file = file;
		this.data = loadStore(file);
		this.migrate();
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
	/** 老记录补齐设备字段：并库之前的项目一律算作远端来源。 */
	migrate() {
		let dirty = false;
		for (const p of this.data.projects) {
			if (p.origin === void 0) {
				p.origin = "git";
				dirty = true;
			}
			if (p.machine === void 0) {
				p.machine = "";
				dirty = true;
			}
			if (!Array.isArray(p.machines)) {
				p.machines = [];
				dirty = true;
			}
		}
		if (dirty) this.save();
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
			origin: input.origin === "device" ? "device" : "git",
			machine: String(input.machine ?? "").trim(),
			machines: String(input.machine ?? "").trim() ? [String(input.machine).trim()] : [],
			localId: input.localId ? String(input.localId) : void 0,
			localPath: input.localPath ? String(input.localPath) : void 0,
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
	/**
	* 接收某台设备推上来的项目。身份两条路：
	*  - 有远端 → 按 RepoRef 匹配，同一个仓库多机克隆自动并成一个项目
	*  - 无远端 → 按 (设备码, localPath) 匹配，天生设备私有，不与别的机器合并
	* 日志按 commit hash / 条目 id 去重，所以服务端 git 同步和设备推送谁先谁后都不会重复。
	*/
	upsertFromDevice(machine, items) {
		const out = {
			created: 0,
			updated: 0,
			logAdded: 0
		};
		if (!machine || !Array.isArray(items)) return out;
		for (const item of items) {
			const name = String(item?.name ?? "").trim();
			if (!name) continue;
			const parsed = parseRepoList(item.repos ?? []);
			const repos = parsed.error ? [] : parsed.refs;
			const localPath = item.localPath ? String(item.localPath) : "";
			const localId = String(item?.localId ?? "").trim();
			const keys = repos.map(serializeRepo);
			let p = keys.length ? this.data.projects.find((x) => x.repos.some((r) => keys.includes(serializeRepo(r)))) : this.data.projects.find((x) => x.origin === "device" && x.machine === machine && x.localId === localId);
			if (!p) {
				if (!keys.length && !localId) continue;
				p = this.create({
					name,
					description: item.description ?? "",
					status: item.status,
					progress: item.progress,
					repos: keys,
					origin: keys.length ? "git" : "device",
					machine: keys.length ? "" : machine,
					localId: keys.length ? void 0 : localId,
					localPath: localPath || void 0
				});
				out.created += 1;
			} else out.updated += 1;
			if (!p.machines.includes(machine)) p.machines.push(machine);
			if (!p.description && item.description) p.description = String(item.description);
			if (p.origin === "device" && p.machine === machine) {
				if (STATUSES.includes(item.status)) p.status = item.status;
				if (item.progress !== void 0) p.progress = Math.max(0, Math.min(100, Number(item.progress) || 0));
			}
			const hashes = this.knownHashes(p.id);
			const ids = new Set(p.log.map((l) => l.id));
			for (const raw of Array.isArray(item.log) ? item.log : []) {
				const commit = raw?.commit;
				if (commit?.hash) {
					if (hashes.has(String(commit.hash))) continue;
					hashes.add(String(commit.hash));
				} else if (raw?.id && ids.has(String(raw.id))) continue;
				const entry = {
					id: String(raw?.id ?? `D-${machine}-${p.log.length}-${Date.now()}`),
					at: String(raw?.at ?? (/* @__PURE__ */ new Date()).toISOString()),
					kind: raw?.kind === "git-commit" ? "git-commit" : "manual",
					text: String(raw?.text ?? "")
				};
				if (commit?.hash) entry.commit = commit;
				ids.add(entry.id);
				p.log.push(entry);
				out.logAdded += 1;
			}
			p.log.sort((a, b) => String(b.at).localeCompare(String(a.at)));
			p.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
		}
		this.save();
		return out;
	}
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
			let raw;
			try {
				raw = JSON.parse(readFileSync(this.credFile, "utf8"));
			} catch (e) {
				throw new Error(corruptFileMessage(this.credFile, e));
			}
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
			} else throw new Error(corruptFileMessage(this.credFile, /* @__PURE__ */ new Error("既不是 v2 也不是 v1 凭据格式")));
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
			if (typeof s.exp === "number" && s.exp > now && this.users.has(s.user)) {
				const kept = {
					user: s.user,
					exp: s.exp
				};
				if (typeof s.device === "string" && s.device) kept.device = s.device;
				if (typeof s.ttl === "number" && s.ttl > 0) kept.ttl = s.ttl;
				this.sessions.set(token, kept);
			}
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
	/**
	* 改密。成功后吊销该用户的其它面板会话（保留发起改密的这一枚），
	* 防止密码泄露后旧 cookie 继续有效。设备会话不动：它们由用量中枢按设备吊销。
	*/
	changePassword(username, oldPassword, newPassword, keepToken) {
		const u = this.users.get(username);
		if (!u) throw new Error("账户不存在");
		if (!this.verify(username, oldPassword)) throw new Error("原密码不正确");
		if (typeof newPassword !== "string" || newPassword.length < 6) throw new Error("新密码至少 6 位");
		u.salt = randomHex(16);
		u.hash = hashPassword(newPassword, u.salt);
		u.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
		this.persist();
		let removed = 0;
		for (const [t, s] of this.sessions) if (s.user === username && !s.device && t !== keepToken) {
			this.sessions.delete(t);
			removed += 1;
		}
		if (removed) this.persistSessions();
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
		this.persistSessions();
	}
	listUsers() {
		return [...this.users.values()].map((u) => ({
			username: u.username,
			role: u.role,
			updatedAt: u.updatedAt
		}));
	}
	createSession(username, opts = {}) {
		const ttl = opts.ttlMs && opts.ttlMs > 0 ? opts.ttlMs : this.ttlMs;
		const token = randomBytes(32).toString("base64url");
		const session = {
			user: username,
			exp: Date.now() + ttl
		};
		if (opts.device) {
			session.device = opts.device;
			session.ttl = ttl;
		}
		this.sessions.set(token, session);
		this.persistSessions();
		return {
			token,
			maxAge: Math.floor(ttl / 1e3)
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
		const ttl = s.ttl && s.ttl > 0 ? s.ttl : this.ttlMs;
		if (s.exp - now < ttl / 2) {
			s.exp = now + ttl;
			this.persistSessions();
		}
		const u = this.users.get(s.user);
		if (!u) return null;
		return s.device ? {
			username: u.username,
			role: u.role,
			device: s.device
		} : {
			username: u.username,
			role: u.role
		};
	}
	/** 吊销某个设备码名下的全部会话，返回被清掉的条数。 */
	dropSessionsForDevice(device) {
		let removed = 0;
		for (const [token, s] of [...this.sessions]) if (s.device === device) {
			this.sessions.delete(token);
			removed += 1;
		}
		if (removed) this.persistSessions();
		return removed;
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
const VERSION = 1;
/** rollup 单元格结构版本：改了单元格字段就 +1，旧检查点自动作废重建。 */
const ROLLUP_VERSION = 1;
const CHECKPOINT_DEBOUNCE_MS = 3e4;
const SCAN_CHUNK_BYTES = 4 << 20;
const DAY = 864e5;
const DEFAULT_SETTINGS = {
	timezone: "Asia/Shanghai",
	currency: "USD",
	retentionDays: 0,
	/** 关掉后，未建档的设备码一律拒绝注册。加机器时再打开。 */
	allowNewDevices: true
};
function now() {
	return (/* @__PURE__ */ new Date()).toISOString();
}
function finite(n, fallback = 0) {
	return typeof n === "number" && Number.isFinite(n) ? n : fallback;
}
function text(v, fallback = "") {
	return typeof v === "string" ? v : fallback;
}
function safeNumber(v) {
	const n = Number(v);
	return Number.isFinite(n) && n >= 0 ? n : 0;
}
function hash(value) {
	return createHash("sha256").update(String(value)).digest("hex").slice(0, 16);
}
function loadJson(file, fallback) {
	try {
		return JSON.parse(readFileSync(file, "utf8"));
	} catch {
		return fallback;
	}
}
function saveJson(file, value) {
	mkdirSync(dirname(file), { recursive: true });
	const temp = file + ".tmp";
	writeFileSync(temp, JSON.stringify(value, null, 2), "utf8");
	renameSync(temp, file);
}
/**
* 逐行读事件文件。offset > 0 时只读尾部增量——配合 rollup 检查点，
* 重启不必重新解析全部历史。返回真正读到的末尾字节数。
*/
function scanEvents(file, offset, onEvent) {
	let size = 0;
	try {
		size = statSync(file).size;
	} catch {
		return 0;
	}
	if (offset >= size) return size;
	const fd = openSync(file, "r");
	try {
		const chunk = Buffer.allocUnsafe(SCAN_CHUNK_BYTES);
		let carry = "";
		let pos = Math.max(0, offset);
		while (pos < size) {
			const read = readSync(fd, chunk, 0, Math.min(SCAN_CHUNK_BYTES, size - pos), pos);
			if (read <= 0) break;
			pos += read;
			const text = carry + chunk.subarray(0, read).toString("utf8");
			const cut = text.lastIndexOf("\n");
			if (cut < 0) {
				carry = text;
				continue;
			}
			carry = text.slice(cut + 1);
			for (const line of text.slice(0, cut).split("\n")) {
				if (!line.trim()) continue;
				try {
					const event = JSON.parse(line);
					if (event && typeof event.id === "string") onEvent(event);
				} catch {}
			}
		}
		if (carry.trim()) try {
			const event = JSON.parse(carry);
			if (event && typeof event.id === "string") onEvent(event);
		} catch {}
	} finally {
		closeSync(fd);
	}
	return size;
}
function appendEvent(file, event) {
	mkdirSync(dirname(file), { recursive: true });
	appendFileSync(file, JSON.stringify(event) + "\n", "utf8");
}
/** 按谓词重写事件文件（删除用）。返回 [保留数, 删除数]。 */
function rewriteEvents(file, keep) {
	mkdirSync(dirname(file), { recursive: true });
	const out = [];
	let dropped = 0;
	scanEvents(file, 0, (event) => {
		if (keep(event)) out.push(JSON.stringify(event));
		else dropped += 1;
	});
	const temp = file + ".tmp";
	writeFileSync(temp, out.length ? out.join("\n") + "\n" : "", "utf8");
	renameSync(temp, file);
	return [out.length, dropped];
}
const CELL_SUM = [
	"inputTokens",
	"outputTokens",
	"cacheReadTokens",
	"cacheWriteTokens",
	"reasoningTokens",
	"totalTokens",
	"durationMs"
];
const CELL_MAX = ["contextPeakTokens", "contextWindowTokens"];
function foldEvent(rollup, event, timezone) {
	const { date, hour } = dateParts(event.ts, timezone);
	const machine = text(event.machine, "unknown") || "unknown";
	const vendor = text(event.vendor, "unknown") || "unknown";
	const model = text(event.model, "unknown") || "unknown";
	const key = `${date}|${hour}|${machine}|${vendor}|${model}`;
	let cell = rollup.get(key);
	if (!cell) {
		cell = {
			ts: event.ts,
			machine,
			vendor,
			model,
			calls: 0,
			errors: 0,
			ttftCount: 0,
			speedCount: 0
		};
		for (const k of CELL_SUM) cell[k] = 0;
		for (const k of CELL_MAX) cell[k] = 0;
		rollup.set(key, cell);
	}
	if (event.ts < cell.ts) cell.ts = event.ts;
	cell.calls += 1;
	if (statusIsError(event.status)) cell.errors += 1;
	for (const k of CELL_SUM) cell[k] += safeNumber(event[k]);
	for (const k of CELL_MAX) cell[k] = Math.max(cell[k], safeNumber(event[k]));
	if (event.ttftMs !== null && event.ttftMs !== void 0) {
		cell.ttftMs = safeNumber(cell.ttftMs) + safeNumber(event.ttftMs);
		cell.ttftCount += 1;
	}
	if (event.tokensPerSec !== null && event.tokensPerSec !== void 0) {
		cell.tokensPerSec = safeNumber(cell.tokensPerSec) + safeNumber(event.tokensPerSec);
		cell.speedCount += 1;
	}
}
const PAREN_EFFORT_RE = /\s*\(\s*(?:thinking|non-thinking|reasoning|non-reasoning|minimal|low|medium|high|xhigh|x-high|extra[\s-]+high|max(?:\s+fast)?)(?:\s+thinking)?\s*\)\s*$/i;
const DELIM_EFFORT_RE = /[:$](?:thinking|non-thinking|reasoning|non-reasoning|minimal|low|medium|high|xhigh|x-high|extra-high|max(?:-fast)?)$/i;
const HYPHEN_EFFORT_RE = /(?:-tiered)?-(?:minimal|low|medium|high|xhigh|x-high|extra-high)(?:-fast)?$/i;
const MAX_EFFORT_FAMILY_RE = /^(?:[a-z0-9_.-]+\/+)?(?:swe-\d|claude-|gpt-|gemini-|codex-|o\d|glm-5)/i;
const REASONING_TOGGLE_RE = /^(?:[a-z0-9_.-]+\/+)?(?:claude-|gemini-|gpt-|grok-|deepseek-|glm-)/i;
const AGY_MODEL_MAP = {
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
	"gemini-3.5-flash-lite": "Gemini 3.8 Flash",
	"gemini-flash-worker-agy": "Gemini 3.8 Flash",
	"flash_lite": "Gemini 3.8 Flash",
	"flash": "Gemini 3.8 Flash"
};
const ZCODE_CANON_MAP = {
	"glm-5.3": "GLM-5.3",
	"glm-5.3-flash": "GLM-5.3-Flash",
	"glm-5.4": "GLM-5.4"
};
function normalizeModelName(rawModel, rawVendor = "") {
	let s = text(rawModel).trim();
	if (!s) return "";
	const vLow = text(rawVendor).trim().toLowerCase();
	if (vLow === "antigravity") {
		const low0 = s.toLowerCase();
		if (AGY_MODEL_MAP[low0]) return AGY_MODEL_MAP[low0];
		const mOrch = /^orchestrator\s*\(\s*([a-z0-9.\s-]+?)\s*\)$/i.exec(s);
		if (mOrch) {
			const inner = mOrch[1].trim().toLowerCase();
			if ([
				"carbon",
				"argon",
				"neon",
				"hydrogen"
			].includes(inner)) return "Gemini 4 " + inner[0].toUpperCase() + inner.slice(1);
		}
	}
	s = s.replace(PAREN_EFFORT_RE, "").trim();
	s = s.replace(DELIM_EFFORT_RE, "").trim();
	while (s) {
		let next = s.replace(HYPHEN_EFFORT_RE, "").trim();
		if (MAX_EFFORT_FAMILY_RE.test(next)) next = next.replace(/-max(?:-fast)?$/i, "").trim();
		if (REASONING_TOGGLE_RE.test(next)) next = next.replace(/-(?:thinking|non-thinking|reasoning|non-reasoning)$/i, "").trim();
		if (next === s) break;
		s = next;
	}
	if (vLow === "antigravity" && AGY_MODEL_MAP[s.toLowerCase()]) return AGY_MODEL_MAP[s.toLowerCase()];
	if (vLow === "zcode" && ZCODE_CANON_MAP[s.toLowerCase()]) return ZCODE_CANON_MAP[s.toLowerCase()];
	return s;
}
/** 与上游 normalizeExternalEvent 逐字段对齐；机器身份由上报层盖章（machine 字段）。 */
function normalizeExternalEvent(raw, machine) {
	if (!raw || typeof raw !== "object") return null;
	const id = text(raw.id).trim();
	const ts = Number(raw.ts);
	if (!id || !Number.isFinite(ts) || ts <= 0) return null;
	const vendor = text(raw.vendor).trim();
	const model = normalizeModelName(raw.model, vendor);
	if (!vendor || vendor.toLowerCase() === "unknown") return null;
	if (!model || model.toLowerCase() === "unknown" || model.length > 80 || model.toLowerCase().includes("comment on this")) return null;
	const inputTokens = safeNumber(raw.inputTokens);
	const outputTokens = safeNumber(raw.outputTokens);
	const cacheReadTokens = safeNumber(raw.cacheReadTokens);
	const cacheWriteTokens = safeNumber(raw.cacheWriteTokens);
	const reasoningTokens = safeNumber(raw.reasoningTokens);
	const sessionId = text(raw.sessionId) || id;
	const status = [
		"success",
		"error",
		"blocked",
		"cancelled"
	].includes(raw.status) ? raw.status : "success";
	return {
		...raw,
		id,
		machine,
		sessionId,
		ts,
		vendor,
		model,
		rootSessionId: text(raw.rootSessionId) || sessionId,
		parentSessionId: text(raw.parentSessionId),
		delegationDepth: safeNumber(raw.delegationDepth),
		origin: text(raw.origin, "main") || "main",
		inputTokens,
		outputTokens,
		cacheReadTokens,
		cacheWriteTokens,
		reasoningTokens,
		totalTokens: safeNumber(raw.totalTokens) || inputTokens + outputTokens + cacheReadTokens + cacheWriteTokens + reasoningTokens,
		calls: safeNumber(raw.calls) || 1,
		status,
		durationMs: safeNumber(raw.durationMs),
		ttftMs: raw.ttftMs == null ? null : safeNumber(raw.ttftMs),
		tokensPerSec: raw.tokensPerSec == null ? null : safeNumber(raw.tokensPerSec),
		contextPeakTokens: safeNumber(raw.contextPeakTokens),
		contextWindowTokens: safeNumber(raw.contextWindowTokens),
		turn: safeNumber(raw.turn),
		step: safeNumber(raw.step),
		source: text(raw.source, "external") || "external",
		recordedAt: text(raw.recordedAt) || new Date(ts).toISOString()
	};
}
const DTF_CACHE = /* @__PURE__ */ new Map();
function dtf(timezone, withMinute) {
	const tz = timezone || "UTC";
	const key = tz + (withMinute ? "|m" : "|h");
	let f = DTF_CACHE.get(key);
	if (!f) {
		const opts = {
			timeZone: tz,
			year: "numeric",
			month: "2-digit",
			day: "2-digit",
			hour: "2-digit",
			hourCycle: "h23"
		};
		if (withMinute) opts.minute = "2-digit";
		f = new Intl.DateTimeFormat("en-CA", opts);
		DTF_CACHE.set(key, f);
	}
	return f;
}
const DATE_PARTS_CACHE = /* @__PURE__ */ new Map();
function dateParts(ts, timezone) {
	const ck = ts + "|" + (timezone || "UTC");
	const hit = DATE_PARTS_CACHE.get(ck);
	if (hit) return hit;
	const value = dateParts_(ts, timezone);
	if (DATE_PARTS_CACHE.size > 4e5) DATE_PARTS_CACHE.clear();
	DATE_PARTS_CACHE.set(ck, value);
	return value;
}
function dateParts_(ts, timezone) {
	try {
		const parts = dtf(timezone, false).formatToParts(new Date(ts));
		const out = Object.fromEntries(parts.filter((p) => p.type !== "literal").map((p) => [p.type, p.value]));
		return {
			date: `${out.year}-${out.month}-${out.day}`,
			hour: Number(out.hour || 0)
		};
	} catch {
		return dateParts_(ts, "UTC");
	}
}
function localStamp(ts, timezone) {
	try {
		const parts = dtf(timezone, true).formatToParts(new Date(ts));
		const out = Object.fromEntries(parts.filter((p) => p.type !== "literal").map((p) => [p.type, p.value]));
		return {
			date: `${out.year}-${out.month}-${out.day}`,
			minutes: Number(out.hour || 0) * 60 + Number(out.minute || 0)
		};
	} catch {
		return localStamp(ts, "UTC");
	}
}
function hhmm(value) {
	const m = /^(\d{1,2}):(\d{2})$/.exec(text(value).trim());
	if (!m) return null;
	const h = Number(m[1]);
	const min = Number(m[2]);
	if (h > 23 || min > 59) return null;
	return h * 60 + min;
}
function normWindow(w) {
	const from = hhmm(w?.from);
	const to = hhmm(w?.to);
	if (from === null || to === null) return null;
	return {
		from: text(w.from).trim(),
		to: text(w.to).trim(),
		fromMin: from,
		toMin: to
	};
}
function windowCovers(win, minutes) {
	if (win.fromMin === win.toMin) return true;
	if (win.fromMin < win.toMin) return minutes >= win.fromMin && minutes < win.toMin;
	return minutes >= win.fromMin || minutes < win.toMin;
}
function priceValidAt(p, ts, timezone) {
	const from = text(p.effectiveFrom).trim();
	const to = text(p.effectiveTo).trim();
	const windows = Array.isArray(p.windows) ? p.windows.map(normWindow).filter(Boolean) : [];
	if (!from && !to && windows.length === 0) return true;
	const { date, minutes } = localStamp(ts, timezone);
	if (from && date < from) return false;
	if (to && date > to) return false;
	if (windows.length === 0) return true;
	return windows.some((w) => windowCovers(w, minutes));
}
function priceSpecificity(p) {
	const windows = Array.isArray(p.windows) ? p.windows.filter((w) => normWindow(w)) : [];
	let score = 0;
	if (windows.length > 0) score += 4;
	if (text(p.effectiveFrom).trim()) score += 2;
	if (text(p.effectiveTo).trim()) score += 1;
	return score;
}
function bestPrice(candidates) {
	return candidates.slice().sort((a, b) => priceSpecificity(b) - priceSpecificity(a) || text(b.effectiveFrom).localeCompare(text(a.effectiveFrom)) || text(b.updatedAt).localeCompare(text(a.updatedAt)))[0] || null;
}
function normalizePrice(body, existing, defaultCurrency) {
	const base = existing || {};
	const pick = (key, fallback) => body[key] === void 0 ? fallback : body[key];
	const windows = Array.isArray(pick("windows", base.windows)) ? pick("windows", base.windows).map(normWindow).filter((w) => Boolean(w)).map((w) => ({
		from: w.from,
		to: w.to
	})) : [];
	const day = (value) => {
		const v = text(value).trim();
		return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "";
	};
	return {
		id: text(base.id) || text(body.id) || "price-" + hash(text(body.vendor) + "\0" + text(body.model) + "\0" + text(body.label) + "\0" + now()),
		vendor: text(pick("vendor", base.vendor)).trim(),
		model: text(pick("model", base.model)).trim() || "*",
		matchType: pick("matchType", base.matchType) === "prefix" ? "prefix" : "exact",
		label: text(pick("label", base.label)).trim().slice(0, 40),
		currency: text(pick("currency", base.currency), defaultCurrency),
		inputPer1M: safeNumber(pick("inputPer1M", base.inputPer1M)),
		outputPer1M: safeNumber(pick("outputPer1M", base.outputPer1M)),
		cacheReadPer1M: safeNumber(pick("cacheReadPer1M", base.cacheReadPer1M)),
		cacheWritePer1M: safeNumber(pick("cacheWritePer1M", base.cacheWritePer1M)),
		reasoningPer1M: safeNumber(pick("reasoningPer1M", base.reasoningPer1M)),
		effectiveFrom: day(pick("effectiveFrom", base.effectiveFrom)),
		effectiveTo: day(pick("effectiveTo", base.effectiveTo)),
		windows,
		createdAt: text(base.createdAt) || now(),
		updatedAt: now()
	};
}
function priceFor(pricing, vendor, model, ts, timezone) {
	const at = ts ?? Date.now();
	const live = pricing.filter((p) => p.vendor === vendor && priceValidAt(p, at, timezone));
	const exact = bestPrice(live.filter((p) => p.model === model && (p.matchType || "exact") === "exact"));
	if (exact) return exact;
	const prefixed = live.filter((p) => (p.matchType || "exact") === "prefix" && p.model && model.startsWith(p.model));
	if (prefixed.length) {
		const longest = Math.max(...prefixed.map((p) => p.model.length));
		const best = bestPrice(prefixed.filter((p) => p.model.length === longest));
		if (best) return best;
	}
	return bestPrice(live.filter((p) => !p.model || p.model === "*"));
}
function eventCost(event, pricing, timezone) {
	const p = priceFor(pricing, event.vendor, event.model, event.ts, timezone);
	if (!p) return {
		total: 0,
		known: false,
		currency: "USD"
	};
	const per = (key) => safeNumber(p[key]) / 1e6;
	const input = event.inputTokens * per("inputPer1M");
	const cacheRead = event.cacheReadTokens * per("cacheReadPer1M");
	const cacheWrite = event.cacheWriteTokens * per("cacheWritePer1M");
	const output = event.outputTokens * per("outputPer1M");
	const reasoning = event.reasoningTokens * per("reasoningPer1M");
	return {
		total: input + cacheRead + cacheWrite + output + reasoning,
		known: true,
		currency: text(p.currency, "USD"),
		input,
		cacheRead,
		cacheWrite,
		output,
		reasoning,
		priceId: p.id,
		priceLabel: text(p.label)
	};
}
function statusIsError(status) {
	return status !== "success";
}
const WELL_KNOWN_HOSTS = {
	"deepseek": "https://api.deepseek.com",
	"deepseek-official": "https://api.deepseek.com",
	"moonshot": "https://api.moonshot.cn/v1",
	"kimi-coding": "https://api.moonshot.cn/v1",
	"openai": "https://api.openai.com/v1",
	"anthropic": "https://api.anthropic.com",
	"zhipu": "https://open.bigmodel.cn/api/paas/v4",
	"minimax": "https://api.minimax.chat/v1",
	"stepfun": "https://api.stepfun.com/v1",
	"siliconflow": "https://api.siliconflow.cn/v1",
	"openrouter": "https://openrouter.ai/api/v1",
	"xai": "https://api.x.ai/v1",
	"aliyun-coding": "https://dashscope.aliyuncs.com/compatible-mode/v1",
	"qwen-token-plan": "https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1"
};
function hostOf(url) {
	const u = text(url).trim();
	if (!u) return "";
	try {
		return new URL(u).host;
	} catch {
		return u.replace(/^https?:\/\//, "").split("/")[0];
	}
}
function createUsageHub(dataDir) {
	const root = resolve(dataDir, "usage");
	const settingsFile = join(root, "settings.json");
	const eventsFile = join(root, "events.jsonl");
	const stateFile = join(root, "catalog.json");
	mkdirSync(root, { recursive: true });
	const disk = loadJson(settingsFile, {});
	const catalog = loadJson(stateFile, {});
	const settings = {
		...DEFAULT_SETTINGS,
		...disk.settings || {},
		...catalog.settings || {}
	};
	let pricing = Array.isArray(catalog.pricing) ? catalog.pricing : [];
	const machines = catalog.machines || {};
	for (const m of Object.values(machines)) {
		m.owner ??= "";
		m.hostname ??= "";
		m.platform ??= "";
		m.revokedAt ??= null;
	}
	const rollupFile = join(root, "rollup.json");
	const rollup = /* @__PURE__ */ new Map();
	const seenIds = /* @__PURE__ */ new Set();
	let builtBytes = 0;
	function rebuildRollup() {
		rollup.clear();
		seenIds.clear();
		builtBytes = scanEvents(eventsFile, 0, (event) => {
			seenIds.add(event.id);
			foldEvent(rollup, event, settings.timezone);
		});
		checkpointNow();
	}
	function loadRollup() {
		const snap = loadJson(rollupFile, null);
		const usable = snap && snap.version === ROLLUP_VERSION && snap.tz === settings.timezone && Array.isArray(snap.cells) && Array.isArray(snap.ids);
		let size = 0;
		try {
			size = existsSync(eventsFile) ? statSync(eventsFile).size : 0;
		} catch {
			size = 0;
		}
		if (!usable || Number(snap.builtBytes) > size) {
			rebuildRollup();
			return;
		}
		for (const [key, cell] of snap.cells) rollup.set(key, cell);
		for (const id of snap.ids) seenIds.add(id);
		builtBytes = Number(snap.builtBytes) || 0;
		builtBytes = scanEvents(eventsFile, builtBytes, (event) => {
			seenIds.add(event.id);
			foldEvent(rollup, event, settings.timezone);
		});
	}
	let checkpointTimer = null;
	function checkpointNow() {
		if (checkpointTimer) {
			clearTimeout(checkpointTimer);
			checkpointTimer = null;
		}
		saveJson(rollupFile, {
			version: ROLLUP_VERSION,
			tz: settings.timezone,
			builtBytes,
			cells: [...rollup],
			ids: [...seenIds],
			meta: { updatedAt: now() }
		});
	}
	/** 写检查点是为了下次启动快，不是为了正确性——落后了无非重放尾部，所以合并延后写。 */
	function checkpointSoon() {
		if (checkpointTimer) return;
		checkpointTimer = setTimeout(() => {
			checkpointTimer = null;
			try {
				checkpointNow();
			} catch {}
		}, CHECKPOINT_DEBOUNCE_MS);
		checkpointTimer.unref?.();
	}
	loadRollup();
	const saveCatalog = () => saveJson(stateFile, {
		version: VERSION,
		settings,
		pricing,
		machines,
		meta: { updatedAt: now() }
	});
	const metrics = (list) => {
		const out = {
			calls: 0,
			errors: 0,
			inputTokens: 0,
			outputTokens: 0,
			cacheReadTokens: 0,
			cacheWriteTokens: 0,
			reasoningTokens: 0,
			totalTokens: 0,
			cost: 0,
			costInput: 0,
			costOutput: 0,
			costCacheRead: 0,
			costCacheWrite: 0,
			costReasoning: 0,
			pricedCalls: 0,
			durationMs: 0,
			ttftMs: 0,
			ttftCount: 0,
			speed: 0,
			speedCount: 0,
			contextPeakTokens: 0,
			contextWindowTokens: 0
		};
		for (const e of list) {
			const c = eventCost(e, pricing, settings.timezone);
			const n = e.calls ?? 1;
			out.calls += n;
			out.errors += e.errors ?? (statusIsError(e.status) ? 1 : 0);
			out.inputTokens += safeNumber(e.inputTokens);
			out.outputTokens += safeNumber(e.outputTokens);
			out.cacheReadTokens += safeNumber(e.cacheReadTokens);
			out.cacheWriteTokens += safeNumber(e.cacheWriteTokens);
			out.reasoningTokens += safeNumber(e.reasoningTokens);
			out.totalTokens += safeNumber(e.totalTokens);
			out.cost += c.total;
			out.costInput += safeNumber(c.input);
			out.costOutput += safeNumber(c.output);
			out.costCacheRead += safeNumber(c.cacheRead);
			out.costCacheWrite += safeNumber(c.cacheWrite);
			out.costReasoning += safeNumber(c.reasoning);
			out.pricedCalls += c.known ? n : 0;
			out.durationMs += safeNumber(e.durationMs);
			if (e.ttftMs !== null && e.ttftMs !== void 0) {
				out.ttftMs += safeNumber(e.ttftMs);
				out.ttftCount += e.ttftCount ?? 1;
			}
			if (e.tokensPerSec !== null && e.tokensPerSec !== void 0) {
				out.speed += safeNumber(e.tokensPerSec);
				out.speedCount += e.speedCount ?? 1;
			}
			out.contextPeakTokens = Math.max(out.contextPeakTokens, safeNumber(e.contextPeakTokens));
			out.contextWindowTokens = Math.max(out.contextWindowTokens, safeNumber(e.contextWindowTokens));
		}
		return {
			...out,
			errorRate: out.calls ? out.errors / out.calls : 0,
			avgTtftMs: out.ttftCount ? out.ttftMs / out.ttftCount : null,
			avgTokensPerSec: out.speedCount ? out.speed / out.speedCount : null,
			costKnown: out.calls > 0 && out.pricedCalls === out.calls
		};
	};
	const valueFor = (event, dimension, timezone) => {
		const parts = dateParts(event.ts, timezone || settings.timezone);
		if (dimension === "date") return parts.date;
		if (dimension === "hour") return `${parts.date} ${String(parts.hour).padStart(2, "0")}:00`;
		if (dimension === "machine" || dimension === "workspace") return event.machine || "unknown";
		if (dimension === "vendor") return event.vendor;
		if (dimension === "model") return event.model;
		if (dimension === "session") return event.rootSessionId || event.sessionId;
		if (dimension === "agent") return event.origin === "subagent" || finite(event.delegationDepth) > 0 ? "subagent" : "user";
		return "all";
	};
	function aggregateRows(list, dimensions, timezone) {
		const map = /* @__PURE__ */ new Map();
		for (const event of list) {
			const keyParts = dimensions.map((d) => valueFor(event, d, timezone));
			const key = keyParts.join("\0") || "all";
			if (!map.has(key)) map.set(key, {
				key,
				dimensions: Object.fromEntries(dimensions.map((d, i) => [d, keyParts[i]])),
				items: []
			});
			map.get(key).items.push(event);
		}
		return [...map.values()].map((row) => ({
			...row.dimensions,
			metrics: metrics(row.items)
		})).sort((a, b) => String(a.date || a.vendor || a.model || "").localeCompare(String(b.date || b.vendor || b.model || "")));
	}
	function hierarchy(list, timezone) {
		const levels = [
			"date",
			"machine",
			"vendor",
			"model"
		];
		const SORTED = /* @__PURE__ */ new Set([
			"date",
			"vendor",
			"model"
		]);
		const build = (items, depth) => {
			const level = levels[depth];
			const groups = /* @__PURE__ */ new Map();
			for (const event of items) {
				const value = valueFor(event, level, timezone);
				let bucket = groups.get(value);
				if (!bucket) {
					bucket = [];
					groups.set(value, bucket);
				}
				bucket.push(event);
			}
			let entries = [...groups.entries()];
			if (SORTED.has(level)) entries = entries.sort((a, b) => String(a[0] ?? "").localeCompare(String(b[0] ?? "")));
			return entries.map(([value, bucket]) => ({
				level,
				key: value,
				label: value,
				metrics: metrics(bucket),
				children: depth + 1 < levels.length ? build(bucket, depth + 1) : []
			}));
		};
		return build(list, 0);
	}
	/**
	* 聚合查询的数据源：默认吃 rollup 单元格，和事件总量脱钩。
	* 只有当请求的时区和 rollup 建桶时区不同（前端固定北京时间，基本不会发生），
	* 才退回逐条扫原始事件——慢，但结果对。
	*/
	const filterEvents = (query, allow) => {
		const from = query.get("from") ? Date.parse(String(query.get("from"))) : 0;
		const to = query.get("to") ? Date.parse(String(query.get("to"))) + DAY : Date.now() + DAY;
		const machine = query.get("machine") || query.get("workspaceId") || "";
		const vendor = query.get("vendor") || "";
		const model = query.get("model") || "";
		const tz = query.get("tz") || settings.timezone;
		const hit = (e) => e.ts >= from && e.ts < to && (!allow || allow.has(e.machine || "unknown")) && (!machine || (e.machine || "unknown") === machine) && (!vendor || e.vendor === vendor) && (!model || e.model === model);
		if (tz === settings.timezone) {
			const out = [];
			for (const cell of rollup.values()) if (hit(cell)) out.push(cell);
			return out;
		}
		const out = [];
		scanEvents(eventsFile, 0, (event) => {
			if (hit(event)) out.push(event);
		});
		return out;
	};
	/** 导出/下钻要的是逐条原始事件，不是预聚合单元格——始终流式读磁盘。 */
	const filterRawEvents = (query, allow) => {
		const from = query.get("from") ? Date.parse(String(query.get("from"))) : 0;
		const to = query.get("to") ? Date.parse(String(query.get("to"))) + DAY : Date.now() + DAY;
		const machine = query.get("machine") || query.get("workspaceId") || "";
		const vendor = query.get("vendor") || "";
		const model = query.get("model") || "";
		const out = [];
		scanEvents(eventsFile, 0, (e) => {
			if (e.ts >= from && e.ts < to && (!allow || allow.has(e.machine || "unknown")) && (!machine || (e.machine || "unknown") === machine) && (!vendor || e.vendor === vendor) && (!model || e.model === model)) out.push(e);
		});
		return out;
	};
	function csv(list, timezone) {
		const header = [
			"date",
			"hour",
			"machine",
			"vendor",
			"model",
			"status",
			"calls",
			"inputTokens",
			"outputTokens",
			"cacheReadTokens",
			"cacheWriteTokens",
			"reasoningTokens",
			"totalTokens",
			"estimatedCost",
			"currency",
			"durationMs",
			"ttftMs",
			"tokensPerSec",
			"contextPeakTokens",
			"contextWindowTokens"
		];
		const esc = (value) => {
			const s = String(value ?? "");
			return /^[=+\-@]/.test(s) ? "'" + s : /[",\n]/.test(s) ? "\"" + s.replaceAll("\"", "\"\"") + "\"" : s;
		};
		const lines = [header.join(",")];
		for (const e of list) {
			const p = dateParts(e.ts, timezone || settings.timezone);
			const c = eventCost(e, pricing, timezone || settings.timezone);
			lines.push([
				p.date,
				p.hour,
				e.machine,
				e.vendor,
				e.model,
				e.status,
				1,
				e.inputTokens,
				e.outputTokens,
				e.cacheReadTokens,
				e.cacheWriteTokens,
				e.reasoningTokens,
				e.totalTokens,
				c.total,
				c.currency,
				e.durationMs,
				e.ttftMs ?? "",
				e.tokensPerSec ?? "",
				e.contextPeakTokens,
				e.contextWindowTokens
			].map(esc).join(","));
		}
		return "﻿" + lines.join("\n") + "\n";
	}
	const touchMachine = (id) => {
		if (!machines[id]) return;
		machines[id].lastSeenAt = now();
	};
	/** 设备建档 / 刷新。设备码由客户端生成，服务器不猜、不合并、不复用。 */
	function registerDevice(code, meta) {
		const id = text(code).trim();
		if (!/^[A-Za-z0-9_-]{8,64}$/.test(id)) return {
			ok: false,
			error: "设备码格式不合法（8-64 位字母数字/下划线/连字符）"
		};
		const hostname = text(meta.hostname).trim().slice(0, 64);
		const platform = text(meta.platform).trim().slice(0, 32);
		const existing = machines[id];
		if (existing) {
			if (existing.revokedAt) return {
				ok: false,
				error: "该设备已被吊销，请在面板中恢复或换用新设备码"
			};
			if (existing.owner && existing.owner !== meta.owner) return {
				ok: false,
				error: "该设备码已归属其他账户"
			};
			if (hostname) existing.hostname = hostname;
			if (platform) existing.platform = platform;
			if (!existing.owner) existing.owner = meta.owner;
			existing.lastSeenAt = now();
			saveCatalog();
			return {
				ok: true,
				machine: existing
			};
		}
		if (settings.allowNewDevices === false) return {
			ok: false,
			error: "服务端已关闭新设备注册"
		};
		const machine = {
			id,
			title: hostname || id.slice(0, 12),
			owner: meta.owner,
			hostname,
			platform,
			firstSeenAt: now(),
			lastSeenAt: now(),
			revokedAt: null
		};
		machines[id] = machine;
		saveCatalog();
		return {
			ok: true,
			machine
		};
	}
	function addEvent(event) {
		seenIds.add(event.id);
		appendEvent(eventsFile, event);
		foldEvent(rollup, event, settings.timezone);
		try {
			builtBytes = statSync(eventsFile).size;
		} catch {}
		checkpointSoon();
	}
	function json(res, status, data) {
		res.writeHead(status, {
			"content-type": "application/json; charset=utf-8",
			"cache-control": "no-store"
		});
		res.end(JSON.stringify(data));
	}
	const response = (data, meta = {}) => ({
		ok: true,
		data,
		meta: {
			schemaVersion: VERSION,
			generatedAt: now(),
			...meta
		}
	});
	const errorResponse = (message, code = "BAD_REQUEST") => ({
		ok: false,
		error: {
			code,
			message
		},
		meta: {
			schemaVersion: VERSION,
			generatedAt: now()
		}
	});
	async function readBody(req) {
		return new Promise((resolveBody) => {
			let body = "";
			req.on("data", (chunk) => {
				body += String(chunk);
				if (body.length > 4e6) body = body.slice(0, 4e6);
			});
			req.on("end", () => {
				try {
					resolveBody(JSON.parse(body || "{}"));
				} catch {
					resolveBody({});
				}
			});
			req.on("error", () => resolveBody({}));
		});
	}
	/** 某账号名下的机器码集合。用于把「可见范围」限死在自己的机器上。 */
	function machinesOwnedBy(owner) {
		const out = /* @__PURE__ */ new Set();
		for (const m of Object.values(machines)) if (m.owner === owner) out.add(m.id);
		return out;
	}
	async function handle(req, res, opts) {
		const url = new URL(req.url || "/", "http://localhost");
		const path = url.pathname.slice(16) || "/";
		const principal = opts.principal;
		const isAdmin = principal?.role === "admin" && !principal.device;
		try {
			if (req.method === "GET" && path === "/health") {
				if (!principal) return json(res, 200, response({ status: "ok" }));
				return json(res, 200, response({
					status: "ok",
					collecting: false,
					hub: true,
					events: seenIds.size,
					machines: Object.keys(machines).length,
					cells: rollup.size,
					pricing: pricing.length,
					storage: { directory: root }
				}));
			}
			if (!principal) return json(res, 401, errorResponse("需要登录", "UNAUTHORIZED"));
			if (principal.device) {
				const self = machines[principal.device];
				if (!self) return json(res, 403, errorResponse("设备未建档", "FORBIDDEN"));
				if (self.revokedAt) return json(res, 403, errorResponse("该设备已被吊销", "FORBIDDEN"));
			}
			const visible = isAdmin ? null : machinesOwnedBy(principal.username);
			if (req.method === "POST" && path === "/ingest") {
				const machine = principal.device || "";
				if (!machine) return json(res, 403, errorResponse("上报需要设备会话，请用设备码登录", "FORBIDDEN"));
				if (!machines[machine]) return json(res, 403, errorResponse("设备未建档", "FORBIDDEN"));
				if (machines[machine].revokedAt) return json(res, 403, errorResponse("该设备已被吊销", "FORBIDDEN"));
				const body = await readBody(req);
				const list = Array.isArray(body) ? body : Array.isArray(body?.events) ? body.events : [];
				if (!list.length) return json(res, 400, errorResponse("events 为空或不是数组"));
				let accepted = 0;
				let duplicated = 0;
				let rejected = 0;
				for (const raw of list) {
					const event = normalizeExternalEvent(raw, machine);
					if (!event) {
						rejected += 1;
						continue;
					}
					if (seenIds.has(event.id)) {
						duplicated += 1;
						continue;
					}
					addEvent(event);
					accepted += 1;
				}
				if (accepted > 0) {
					touchMachine(machine);
					saveCatalog();
				}
				return json(res, 200, response({
					accepted,
					duplicated,
					rejected,
					machine,
					total: seenIds.size
				}));
			}
			if (req.method === "DELETE" && path === "/ingest") {
				if (!isAdmin) return json(res, 403, errorResponse("仅管理员可撤回", "FORBIDDEN"));
				const body = await readBody(req);
				const ids = Array.isArray(body.ids) ? new Set(body.ids.map((x) => text(x))) : null;
				const source = text(body.source).trim();
				const machine = text(body.machine).trim();
				if (!ids && !source && !machine) return json(res, 400, errorResponse("需要 ids / source / machine"));
				const [, removed] = rewriteEvents(eventsFile, (event) => !(ids && ids.has(event.id) || source && event.source === source || machine && event.machine === machine));
				if (removed) rebuildRollup();
				return json(res, 200, response({
					removed,
					total: seenIds.size
				}));
			}
			if (req.method === "GET" && path === "/settings") return json(res, 200, response(settings));
			if (req.method === "PUT" && path === "/settings") {
				if (!isAdmin) return json(res, 403, errorResponse("仅管理员可改设置", "FORBIDDEN"));
				Object.assign(settings, await readBody(req));
				saveCatalog();
				return json(res, 200, response(settings));
			}
			if (req.method === "GET" && path === "/workspaces") return json(res, 200, response(Object.values(machines).map((m) => ({
				id: m.id,
				path: m.id,
				title: m.title
			}))));
			if (req.method === "GET" && path === "/projects") return json(res, 200, response(Object.values(machines).map((m) => ({
				id: "project-" + hash(m.id),
				workspacePath: m.id,
				rootPath: m.id,
				name: m.title,
				source: "default",
				enabled: true
			}))));
			if (req.method === "GET" && path === "/pricing") return json(res, 200, response(pricing));
			if (req.method === "POST" && path === "/pricing") {
				if (!isAdmin) return json(res, 403, errorResponse("仅管理员可改定价", "FORBIDDEN"));
				const p = normalizePrice(await readBody(req), null, settings.currency);
				if (!p.vendor) return json(res, 400, errorResponse("供应商不能为空"));
				if (p.effectiveFrom && p.effectiveTo && p.effectiveFrom > p.effectiveTo) return json(res, 400, errorResponse("生效起始日期不能晚于截止日期"));
				pricing = [...pricing.filter((x) => x.id !== p.id), p];
				saveCatalog();
				return json(res, 200, response(p));
			}
			if (req.method === "PUT" && path === "/pricing") {
				if (!isAdmin) return json(res, 403, errorResponse("仅管理员可改定价", "FORBIDDEN"));
				const body = await readBody(req);
				const id = text(body.id).trim();
				const existing = pricing.find((x) => x.id === id);
				if (!existing) return json(res, 404, errorResponse("定价条目不存在", "NOT_FOUND"));
				const p = normalizePrice(body, existing, settings.currency);
				if (!p.vendor) return json(res, 400, errorResponse("供应商不能为空"));
				if (p.effectiveFrom && p.effectiveTo && p.effectiveFrom > p.effectiveTo) return json(res, 400, errorResponse("生效起始日期不能晚于截止日期"));
				pricing = pricing.map((x) => x.id === id ? p : x);
				saveCatalog();
				return json(res, 200, response(p));
			}
			if (req.method === "DELETE" && path === "/pricing") {
				if (!isAdmin) return json(res, 403, errorResponse("仅管理员可改定价", "FORBIDDEN"));
				const body = await readBody(req);
				pricing = pricing.filter((p) => p.id !== text(body.id));
				saveCatalog();
				return json(res, 200, response({ deleted: true }));
			}
			if (req.method === "GET" && path === "/catalog") {
				const byVendor = /* @__PURE__ */ new Map();
				const touch = (id) => {
					if (!byVendor.has(id)) byVendor.set(id, {
						id,
						displayName: id,
						baseURL: "",
						host: "",
						api: "",
						apiKeyEnv: "",
						configured: false,
						inferred: false,
						calls: 0,
						firstSeen: null,
						lastSeen: null,
						models: /* @__PURE__ */ new Map()
					});
					return byVendor.get(id);
				};
				for (const raw of rollup.values()) {
					const v = touch(text(raw.vendor, "unknown"));
					if (!v.baseURL && WELL_KNOWN_HOSTS[v.id]) {
						v.baseURL = WELL_KNOWN_HOSTS[v.id];
						v.host = hostOf(v.baseURL);
						v.inferred = true;
					}
					v.calls += raw.calls;
					const ts = text(raw.ts) || null;
					if (ts && (!v.lastSeen || ts > v.lastSeen)) v.lastSeen = ts;
					if (ts && (!v.firstSeen || ts < v.firstSeen)) v.firstSeen = ts;
					const model = text(raw.model, "unknown");
					if (!v.models.has(model)) v.models.set(model, {
						id: model,
						calls: 0,
						configured: false,
						lastSeen: null
					});
					const m = v.models.get(model);
					m.calls += 1;
					if (ts && (!m.lastSeen || ts > m.lastSeen)) m.lastSeen = ts;
				}
				const vendors = [...byVendor.values()].map((v) => ({
					...v,
					models: [...v.models.values()].sort((a, b) => b.calls - a.calls || a.id.localeCompare(b.id))
				})).sort((a, b) => b.calls - a.calls || a.id.localeCompare(b.id));
				return json(res, 200, response({ vendors }));
			}
			if (req.method === "GET" && path === "/overview") {
				const list = filterEvents(url.searchParams, visible);
				const timezone = url.searchParams.get("tz") || settings.timezone;
				const totals = metrics(list);
				const groupByParam = url.searchParams.get("groupBy") || "";
				const rows = groupByParam ? aggregateRows(list, groupByParam.split(",").filter(Boolean), timezone) : [];
				const machineTotals = aggregateRows(list, ["machine"], timezone);
				const vendorTotals = aggregateRows(list, ["vendor"], timezone);
				const machineModelTotals = aggregateRows(list, ["machine", "model"], timezone);
				return json(res, 200, response({
					totals,
					rows,
					workspaceTotals: machineTotals,
					vendorTotals,
					workspaceModelTotals: machineModelTotals,
					machineTotals
				}));
			}
			if (req.method === "GET" && path === "/hierarchy") {
				const list = filterEvents(url.searchParams, visible);
				return json(res, 200, response({
					totals: metrics(list),
					tree: hierarchy(list, url.searchParams.get("tz") || settings.timezone)
				}));
			}
			if (req.method === "GET" && path === "/timeseries") {
				const list = filterEvents(url.searchParams, visible);
				const bucket = url.searchParams.get("bucket") === "hour" ? "hour" : "date";
				return json(res, 200, response({
					bucket,
					rows: aggregateRows(list, [bucket], url.searchParams.get("tz") || settings.timezone)
				}));
			}
			if (req.method === "GET" && path === "/heatmap") {
				const list = filterEvents(url.searchParams, visible);
				const metric = [
					"calls",
					"totalTokens",
					"cost",
					"errors"
				].includes(String(url.searchParams.get("metric"))) ? String(url.searchParams.get("metric")) : "calls";
				const rows = aggregateRows(list, ["date"], url.searchParams.get("tz") || settings.timezone).map((r) => ({
					date: r.date,
					value: r.metrics[metric] || 0,
					metrics: r.metrics
				}));
				return json(res, 200, response({
					metric,
					days: rows
				}));
			}
			if (req.method === "GET" && path === "/export.csv") {
				const body = csv(filterRawEvents(url.searchParams), url.searchParams.get("tz") || settings.timezone);
				res.writeHead(200, {
					"content-type": "text/csv; charset=utf-8",
					"content-disposition": "attachment; filename=\"usage-hub.csv\""
				});
				res.end(body);
				return;
			}
			if (req.method === "GET" && path === "/devices") {
				const all = Object.values(machines);
				const list = visible ? all.filter((m) => visible.has(m.id)) : all;
				const countOf = (id) => {
					let n = 0;
					for (const c of rollup.values()) if (c.machine === id) n += c.calls;
					return n;
				};
				return json(res, 200, response({
					allowNewDevices: settings.allowNewDevices !== false,
					devices: list.map((m) => ({
						...m,
						events: countOf(m.id)
					})).sort((a, b) => String(b.lastSeenAt || "").localeCompare(String(a.lastSeenAt || "")))
				}));
			}
			if (req.method === "PATCH" && path === "/devices") {
				if (!isAdmin) return json(res, 403, errorResponse("仅管理员可改设备", "FORBIDDEN"));
				const body = await readBody(req);
				const m = machines[text(body.code).trim()];
				if (!m) return json(res, 404, errorResponse("设备不存在", "NOT_FOUND"));
				const title = text(body.title).trim().slice(0, 64);
				if (title) m.title = title;
				if (body.revoked === false) m.revokedAt = null;
				saveCatalog();
				return json(res, 200, response(m));
			}
			if (req.method === "DELETE" && path === "/devices") {
				if (!isAdmin) return json(res, 403, errorResponse("仅管理员可吊销设备", "FORBIDDEN"));
				const code = text((await readBody(req)).code).trim();
				const m = machines[code];
				if (!m) return json(res, 404, errorResponse("设备不存在", "NOT_FOUND"));
				m.revokedAt = now();
				saveCatalog();
				const dropped = opts.revokeSessions?.(code) ?? 0;
				return json(res, 200, response({
					code,
					revokedAt: m.revokedAt,
					sessionsDropped: dropped
				}));
			}
			return json(res, 404, errorResponse("not found", "NOT_FOUND"));
		} catch (error) {
			return json(res, 400, errorResponse(String(error?.message || error)));
		}
	}
	saveCatalog();
	return {
		handle,
		registerDevice,
		machinesOwnedBy,
		machineList: (owner) => Object.values(machines).filter((m) => !owner || m.owner === owner).map((m) => {
			let n = 0;
			for (const c of rollup.values()) if (c.machine === m.id) n += c.calls;
			return {
				id: m.id,
				title: m.title,
				lastSeenAt: m.lastSeenAt,
				events: n
			};
		}),
		eventsCount: () => seenIds.size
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
const usageHub = createUsageHub(cfg.dataDir);
/** 设备筛选里的特殊档：服务端从远端拉的、还没归到任何机器上的项目。 */
const UNMACHINED = "__unmachined__";
const ALL_PROJECTS = "__all__";
const DEVICE_SESSION_TTL = 31536e6;
/** 设备会话在 /api 下只允许这几条——推自己的项目、读列表与状态（含 PR）。 */
const DEVICE_API_ROUTES = /* @__PURE__ */ new Set([
	"POST /project/device-sync",
	"GET /state",
	"GET /health",
	"GET /pulls",
	"GET /project/repos"
]);
function bearerToken(req) {
	const raw = String(req.headers.authorization ?? "");
	return raw.toLowerCase().startsWith("bearer ") ? raw.slice(7).trim() || void 0 : void 0;
}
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
  function esc(s){return String(s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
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
      html+='<div class="phvs-item'+(on?' on':'')+'" data-p="'+esc(u.path)+'"><span>'+esc(u.label)+'</span><span style="opacity:.45;font-size:11px">'+(u.path==='/'?'默认':u.path)+'</span></div>';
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
	if (path === "/main.js" || path === "/favicon.svg" || path === "/gallery.html") return serveFile(join(cfg.webDir, path.slice(1)), res);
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
	let fresh;
	try {
		fresh = store.knownHashes(p.id);
	} catch {
		return {
			id: p.id,
			name: p.name,
			added: 0,
			outcomes
		};
	}
	let added = 0;
	for (const c of commits) {
		if (fresh.has(c.hash)) continue;
		fresh.add(c.hash);
		try {
			store.addLog(p.id, commitText(c), "git-commit", c);
			added += 1;
		} catch {}
	}
	if (p.repos.length > 0) store.update(p.id, { lastGitSyncAt: (/* @__PURE__ */ new Date()).toISOString() });
	return {
		id: p.id,
		name: p.name,
		added,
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
	const session = auth.checkSession(bearerToken(req) ?? readCookie(req, COOKIE_NAME));
	if (!session) return send(res, 401, {
		ok: false,
		error: "未登录或会话已过期"
	});
	const device = session.device ?? "";
	if (device && !DEVICE_API_ROUTES.has(`${method} ${path}`)) return fail(res, 403, "设备会话仅可同步项目与读取列表");
	const isAdmin = session.role === "admin" && !device;
	if (!isAdmin && !device && method === "POST" && path !== "/auth/logout" && path !== "/auth/password") return fail(res, 403, "临时账户为只读，仅可浏览");
	if (method === "POST" && path === "/project/device-sync") {
		if (!device) return fail(res, 403, "该接口只接受设备会话");
		const body = await readBody(req);
		const result = store.upsertFromDevice(device, Array.isArray(body.projects) ? body.projects : []);
		return ok(res, result);
	}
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
		auth.changePassword(session.username, String(body.oldPassword ?? ""), String(body.newPassword ?? ""), readCookie(req, COOKIE_NAME));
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
	const visibleProjects = () => {
		if (isAdmin) return store.all();
		const visible = usageHub.machinesOwnedBy(session.username);
		const seeServerGit = session.role === "admin";
		return store.all().filter((p) => seeServerGit && p.origin === "git" || p.machines.some((m) => visible.has(m)));
	};
	/** 按 id 取一个当前会话看得见的项目；看不见的与不存在的同样报「不存在」，不泄露存在性。 */
	const findVisible = (id) => {
		const p = visibleProjects().find((x) => x.id === id);
		if (!p) throw new Error(`项目不存在: ${id}`);
		return p;
	};
	if (method === "GET" && path === "/state") {
		const mine = visibleProjects();
		const want = String(url.searchParams.get("machine") ?? "").trim();
		const onDevice = mine.filter((p) => p.machines.length > 0);
		const unmachined = mine.filter((p) => p.machines.length === 0);
		const projects = want === ALL_PROJECTS ? mine : want === UNMACHINED ? unmachined : want ? onDevice.filter((p) => p.machines.includes(want)) : onDevice;
		return ok(res, {
			projects,
			meta: store.meta(),
			machines: usageHub.machineList(isAdmin ? void 0 : session.username),
			unmachinedCount: unmachined.length,
			onDeviceCount: onDevice.length,
			allCount: mine.length
		});
	}
	if (method === "GET" && path === "/pulls") {
		const refs = visibleProjects().flatMap((p) => p.repos);
		return ok(res, { pulls: await pullsForRefs(refs) });
	}
	if (method === "GET" && path === "/project/pulls") {
		const p = findVisible(String(url.searchParams.get("id") ?? ""));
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
	if (method === "GET" && path === "/workspaces") return ok(res, { workspaces: usageHub.machineList().map((m) => ({
		id: m.id,
		path: m.id,
		title: m.title
	})) });
	if (method === "POST" && path === "/archive") {
		if (syncer.isRunning()) return fail(res, 409, "已有同步在进行中");
		let git = { added: 0 };
		syncer.setRunning(true);
		try {
			git = await syncAllProjects();
		} catch {} finally {
			syncer.setRunning(false);
		}
		return ok(res, {
			archived: 0,
			unassigned: 0,
			gitAdded: git.added,
			repos: 0,
			skipped: false
		});
	}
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
		const p = findVisible(String(url.searchParams.get("id") ?? ""));
		const repos = (await Promise.all(p.repos.map((r) => getRepoSummaryCached(r)))).map((s) => ({
			...s,
			name: s.fullName,
			path: s.htmlUrl || s.fullName,
			branch: s.defaultBranch || "",
			dirty: 0,
			ahead: 0,
			behind: 0
		}));
		return ok(res, {
			repos,
			pinned: [],
			lastGitSyncAt: p.lastGitSyncAt ?? null
		});
	}
	if (method === "POST" && path === "/project/sync") {
		const body = await readBody(req);
		const p = store.find(String(body.id ?? ""));
		if (syncer.isRunning()) return fail(res, 409, "已有同步在进行中");
		syncer.setRunning(true);
		try {
			const report = await syncProject(p, { full: Boolean(body.full) });
			return ok(res, {
				added: report.added,
				repos: report.outcomes.filter((o) => o.ok).length,
				outcomes: report.outcomes
			});
		} finally {
			syncer.setRunning(false);
		}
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
			const urlPath = (req.url ?? "/").split("?")[0];
			if (urlPath.startsWith("/usage-analytics")) {
				if (req.method === "POST" && urlPath === "/usage-analytics/enroll") {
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
					const reg = usageHub.registerDevice(String(body.deviceCode ?? ""), {
						owner: u.username,
						hostname: String(body.hostname ?? ""),
						platform: String(body.platform ?? "")
					});
					if (!reg.ok) return fail(res, 403, reg.error);
					const { token, maxAge } = auth.createSession(u.username, {
						ttlMs: DEVICE_SESSION_TTL,
						device: reg.machine.id
					});
					return ok(res, {
						token,
						expiresIn: maxAge,
						machine: {
							id: reg.machine.id,
							title: reg.machine.title
						}
					});
				}
				const session = auth.checkSession(bearerToken(req) ?? readCookie(req, COOKIE_NAME));
				return await usageHub.handle(req, res, {
					principal: session ? {
						username: session.username,
						role: session.role,
						device: session.device
					} : null,
					revokeSessions: (device) => auth.dropSessionsForDevice(device)
				});
			}
			if (urlPath.startsWith("/dsh-project-hub/api")) {
				req.url = "/api" + urlPath.slice(20) + ((req.url ?? "").includes("?") ? "?" + (req.url ?? "").split("?")[1] : "");
				return await handleApi(req, res);
			}
			if (urlPath.startsWith(API_PREFIX)) {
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
	console.log(`[project-hub] 用量中枢: /usage-analytics 已挂载；已建档设备 ${usageHub.machineList().length} 台（各机凭账号密码 + 设备码入网）`);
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
