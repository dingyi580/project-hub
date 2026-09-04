(function(e){Object.defineProperty(e,Symbol.toStringTag,{value:`Module`});var t=class extends Error{status;constructor(e,t){super(t),this.status=e}};async function n(e,n){let r;try{r=await fetch(e,{method:n===void 0?`GET`:`POST`,headers:n===void 0?void 0:{"content-type":`application/json`},body:n===void 0?void 0:JSON.stringify(n)})}catch{throw new t(0,`网络异常，请稍后重试`)}let i=await r.json().catch(()=>null);if(!r.ok||!i?.ok)throw new t(r.status,String(i?.error||`请求失败（${r.status}）`));return i}let r={me:()=>n(`/api/auth/me`),login:(e,t)=>n(`/api/auth/login`,{username:e,password:t}),logout:()=>n(`/api/auth/logout`,{}),changePassword:(e,t)=>n(`/api/auth/password`,{oldPassword:e,newPassword:t}),state:()=>n(`/api/state`),providers:()=>n(`/api/providers`),createProject:e=>n(`/api/project`,e),updateProject:(e,t)=>n(`/api/project/update`,{id:e,...t}),deleteProject:e=>n(`/api/project/delete`,{id:e}),addLog:(e,t)=>n(`/api/project/log`,{id:e,text:t}),projectRepos:e=>n(`/api/project/repos?id=${encodeURIComponent(e)}`),syncProject:(e,t=!1)=>n(`/api/project/sync`,{id:e,full:t}),syncAll:(e=!1)=>n(`/api/sync`,{full:e}),validateRepo:e=>n(`/api/validate-repo?ref=${encodeURIComponent(e)}`)};function i(){if(document.getElementById(`stellar-styles`))return;let e=document.createElement(`style`);e.id=`stellar-styles`,e.textContent=`
:root {
  --deep: #070b14;
  --panel: rgba(11, 17, 32, 0.94);
  --panel-soft: rgba(14, 22, 40, 0.88);
  --line: rgba(126, 200, 255, 0.14);
  --line-bright: rgba(126, 220, 255, 0.38);
  --ink: #dfe9f5;
  --ink-dim: #8b9bb5;
  --ink-faint: #5b6a84;
  --aurora-a: #4de8c2;
  --aurora-b: #8a7dff;
  --aurora-c: #ff7ad9;
  --idea: #e8f4ff;
  --active: #4de8c2;
  --paused: #f0b35c;
  --done: #e8c87a;
  --danger: #ff7d90;
  --sans: "Avenir Next", "Helvetica Neue", -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif;
  --mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

* { box-sizing: border-box; }
html, body { margin: 0; min-height: 100%; }
body {
  background: var(--deep);
  color: var(--ink);
  font-family: var(--sans);
  font-weight: 300;
  letter-spacing: 0.02em;
  overflow-x: hidden;
}
a { color: var(--aurora-a); text-decoration: none; }
a:hover { text-shadow: 0 0 10px rgba(77, 232, 194, 0.7); }
::selection { background: rgba(77, 232, 194, 0.25); }

/* ── 极光星云层（纯 CSS 缓慢漂移，性能克制）── */
#nebula {
  position: fixed; inset: -20%; z-index: 0; pointer-events: none;
  background:
    radial-gradient(38% 30% at 22% 28%, rgba(77, 232, 194, 0.10), transparent 70%),
    radial-gradient(34% 30% at 74% 22%, rgba(138, 125, 255, 0.10), transparent 70%),
    radial-gradient(40% 34% at 55% 78%, rgba(255, 122, 217, 0.07), transparent 70%),
    radial-gradient(26% 22% at 85% 65%, rgba(77, 232, 194, 0.06), transparent 70%);
  animation: nebula-drift 46s ease-in-out infinite alternate;
}
@keyframes nebula-drift {
  0%   { transform: translate3d(0, 0, 0) scale(1); }
  50%  { transform: translate3d(2.5%, -1.5%, 0) scale(1.04); }
  100% { transform: translate3d(-2%, 2%, 0) scale(1.02); }
}
#stars { position: fixed; inset: 0; z-index: 0; pointer-events: none; }

/* ── 通用发光元素 ── */
.glow-num {
  font-family: var(--mono);
  text-shadow: 0 0 10px currentColor, 0 0 26px color-mix(in srgb, currentColor 40%, transparent);
}
.en-deco {
  font-size: 10px; letter-spacing: 0.34em; color: var(--ink-faint);
  text-transform: uppercase; font-weight: 400;
}

/* ── 顶栏 ── */
.topbar {
  position: sticky; top: 0; z-index: 20;
  display: flex; align-items: center; gap: 18px; flex-wrap: wrap;
  padding: 14px 26px;
  background: rgba(7, 11, 20, 0.92);
  border-bottom: 1px solid var(--line);
}
.brand { display: flex; flex-direction: column; gap: 2px; cursor: pointer; }
.brand .cn { font-size: 17px; letter-spacing: 0.28em; color: var(--ink); text-shadow: 0 0 18px rgba(126, 200, 255, 0.35); }
.topbar .spacer { flex: 1; }
.top-meta { display: flex; flex-direction: column; align-items: flex-end; gap: 3px; font-size: 11px; color: var(--ink-dim); }
.provider-hint { font-size: 11px; color: var(--ink-faint); }
.provider-hint .on { color: var(--aurora-a); }
.provider-hint .off { color: var(--paused); }

/* ── 按钮 ── */
.btn {
  position: relative; overflow: visible;
  padding: 8px 16px; border-radius: 999px; cursor: pointer;
  font-family: var(--sans); font-size: 12px; letter-spacing: 0.14em;
  color: var(--ink); background: rgba(18, 28, 50, 0.9);
  border: 1px solid var(--line-bright);
  transition: box-shadow 0.35s ease, border-color 0.35s ease, color 0.35s ease;
}
.btn:hover:not(:disabled) {
  border-color: var(--aurora-a); color: #eafff8;
  box-shadow: 0 0 14px rgba(77, 232, 194, 0.35), inset 0 0 10px rgba(77, 232, 194, 0.12);
}
.btn:disabled { opacity: 0.45; cursor: default; }
.btn.primary {
  color: #06131c; font-weight: 500;
  background: linear-gradient(135deg, var(--aurora-a), #6fd8ff);
  border-color: transparent;
  box-shadow: 0 0 18px rgba(77, 232, 194, 0.4);
  animation: btn-breathe 3.2s ease-in-out infinite;
}
.btn.primary:hover:not(:disabled) { color: #06131c; box-shadow: 0 0 26px rgba(77, 232, 194, 0.65); }
.btn.danger:hover:not(:disabled) { border-color: var(--danger); color: #ffd9de; box-shadow: 0 0 14px rgba(255, 125, 144, 0.35); }
@keyframes btn-breathe {
  0%, 100% { box-shadow: 0 0 12px rgba(77, 232, 194, 0.30); }
  50%      { box-shadow: 0 0 24px rgba(77, 232, 194, 0.55); }
}
/* 脉冲扫描：一圈光波从按钮扩散 */
.pulse-ring {
  position: absolute; left: 50%; top: 50%; width: 10px; height: 10px;
  border-radius: 50%; border: 1.5px solid var(--aurora-a);
  transform: translate(-50%, -50%); pointer-events: none;
  animation: pulse-scan 1.1s ease-out forwards;
}
@keyframes pulse-scan {
  0%   { width: 10px; height: 10px; opacity: 0.9; }
  100% { width: 140px; height: 140px; opacity: 0; }
}

/* ── 登录门 ── */
.gate {
  position: fixed; inset: 0; z-index: 50;
  display: flex; align-items: center; justify-content: center;
}
.gate-card {
  width: min(400px, calc(100vw - 48px));
  padding: 46px 42px 34px; border-radius: 18px; text-align: center;
  background: var(--panel);
  border: 1px solid var(--line);
  box-shadow: 0 30px 90px rgba(0, 0, 0, 0.6), 0 0 60px rgba(77, 232, 194, 0.06);
  animation: float-in 0.9s ease both;
}
@keyframes float-in { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
.gate-card h1 {
  margin: 14px 0 4px; font-size: 24px; font-weight: 300;
  letter-spacing: 0.32em; text-indent: 0.32em; color: var(--ink);
  text-shadow: 0 0 22px rgba(126, 220, 255, 0.5);
}
.gate-logo { width: 54px; height: 54px; margin: 0 auto; animation: logo-spin 24s linear infinite; }
@keyframes logo-spin { to { transform: rotate(360deg); } }
.glow-input {
  width: 100%; margin-bottom: 14px; padding: 12px 4px;
  background: transparent; border: none; border-bottom: 1px solid var(--line-bright);
  color: var(--ink); font-family: var(--sans); font-size: 14px; font-weight: 300;
  letter-spacing: 0.08em; outline: none; text-align: center;
  transition: border-color 0.35s, box-shadow 0.35s;
}
.glow-input:focus {
  border-bottom-color: var(--aurora-a);
  box-shadow: 0 12px 18px -16px rgba(77, 232, 194, 0.8);
}
.glow-input::placeholder { color: var(--ink-faint); }
.gate-err { min-height: 18px; font-size: 12px; color: var(--danger); margin-bottom: 10px; text-shadow: 0 0 10px rgba(255, 125, 144, 0.4); }

/* ── 视图容器 ── */
.view { position: relative; z-index: 5; padding: 26px clamp(18px, 4vw, 54px) 80px; max-width: 1180px; margin: 0 auto; }
.view-head { display: flex; align-items: baseline; gap: 16px; flex-wrap: wrap; margin-bottom: 8px; }
.view-head h2 { margin: 0; font-size: 19px; font-weight: 300; letter-spacing: 0.22em; }
.view-toggle { margin-left: auto; display: flex; gap: 8px; }
.view-toggle .btn { padding: 6px 14px; font-size: 11px; }
.view-toggle .btn.on { border-color: var(--aurora-a); color: var(--aurora-a); box-shadow: 0 0 12px rgba(77, 232, 194, 0.25); }

/* ── 培养舱球体阵列 ── */
.orb-field {
  display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 10px; margin-top: 26px;
}
.orb-cell {
  position: relative; height: 150px;
  display: flex; align-items: center; justify-content: center;
  cursor: pointer; border-radius: 14px;
  animation: cell-in 0.7s ease both;
}
@keyframes cell-in { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
.orb {
  position: relative; border-radius: 50%;
  animation: orb-float 7s ease-in-out infinite;
  transition: transform 0.4s ease;
}
@keyframes orb-float {
  0%, 100% { transform: translateY(-5px); }
  50%      { transform: translateY(6px); }
}
.orb-cell:hover .orb { transform: scale(1.12); animation-play-state: paused; }
/* hover 展开的光环 */
.orb-halo {
  position: absolute; left: 50%; top: 50%; border-radius: 50%;
  border: 1px solid currentColor; pointer-events: none;
  transform: translate(-50%, -50%) scale(0.6); opacity: 0;
  transition: transform 0.45s ease, opacity 0.45s ease;
}
.orb-cell:hover .orb-halo { transform: translate(-50%, -50%) scale(1); opacity: 0.55; }
.orb-tip {
  position: absolute; left: 50%; bottom: calc(100% - 14px); transform: translateX(-50%) translateY(6px);
  width: 218px; padding: 13px 15px; border-radius: 12px; z-index: 30;
  background: var(--panel); border: 1px solid var(--line-bright);
  box-shadow: 0 16px 44px rgba(0, 0, 0, 0.55);
  opacity: 0; pointer-events: none;
  transition: opacity 0.3s ease, transform 0.3s ease;
}
.orb-cell:hover .orb-tip { opacity: 1; transform: translateX(-50%) translateY(0); }
.orb-tip .name { font-size: 14px; letter-spacing: 0.06em; margin-bottom: 6px; }
.orb-tip .last { font-size: 11px; color: var(--ink-dim); margin-top: 8px; line-height: 1.5;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }

/* ── 状态光签 ── */
.status-tag {
  display: inline-flex; align-items: center; gap: 6px;
  font-size: 11px; letter-spacing: 0.14em; padding: 3px 10px; border-radius: 999px;
  border: 1px solid currentColor; background: rgba(7, 11, 20, 0.6);
}
.status-tag::before {
  content: ''; width: 5px; height: 5px; border-radius: 50%;
  background: currentColor; box-shadow: 0 0 8px currentColor;
}

/* ── 细进度条 ── */
.pbar { height: 3px; border-radius: 2px; background: rgba(126, 200, 255, 0.12); overflow: hidden; }
.pbar > i { display: block; height: 100%; border-radius: 2px; background: currentColor; box-shadow: 0 0 8px currentColor; }

/* ── 紧凑列表（星表视图）── */
.row-list { margin-top: 20px; display: flex; flex-direction: column; gap: 8px; }
.row-item {
  display: grid; grid-template-columns: 16px 1.6fr 110px 1fr 90px 26px;
  align-items: center; gap: 14px; padding: 13px 18px; border-radius: 12px;
  background: var(--panel-soft); border: 1px solid var(--line);
  cursor: pointer; transition: border-color 0.3s, box-shadow 0.3s, transform 0.3s;
  animation: cell-in 0.6s ease both;
}
.row-item:hover {
  border-color: var(--line-bright); transform: translateX(4px);
  box-shadow: 0 0 24px rgba(77, 232, 194, 0.10), -6px 0 18px -12px rgba(77, 232, 194, 0.6);
}
.row-dot { width: 9px; height: 9px; border-radius: 50%; background: currentColor; box-shadow: 0 0 10px currentColor; }
.row-name { font-size: 14px; letter-spacing: 0.05em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.row-name .pid { font-family: var(--mono); font-size: 10px; color: var(--ink-faint); margin-left: 8px; }
.row-sub { font-size: 11px; color: var(--ink-dim); }
.row-chevron { color: var(--ink-faint); text-align: right; }
@media (max-width: 760px) {
  .row-item { grid-template-columns: 16px 1fr 90px 26px; }
  .row-item .hide-sm { display: none; }
}

/* ── 空域提示 ── */
.empty-hint { margin-top: 90px; text-align: center; color: var(--ink-dim); }
.empty-hint .big { font-size: 15px; letter-spacing: 0.24em; margin-bottom: 10px; }

/* ── 详情：全息信息板 ── */
.holo {
  position: relative; padding: 26px 30px; border-radius: 18px;
  background: var(--panel); border: 1px solid var(--line-bright);
  box-shadow: 0 24px 70px rgba(0, 0, 0, 0.5), inset 0 0 40px rgba(77, 232, 194, 0.03);
  overflow: hidden;
}
.holo::before {
  content: ''; position: absolute; inset: 0; pointer-events: none;
  background: linear-gradient(115deg, transparent 30%, rgba(126, 220, 255, 0.05) 45%, transparent 60%);
}
.holo-top { display: flex; gap: 26px; align-items: flex-start; flex-wrap: wrap; }
.holo-main { flex: 1; min-width: 240px; }
.holo-name { font-size: 24px; font-weight: 300; letter-spacing: 0.12em; margin: 4px 0 8px; text-shadow: 0 0 20px rgba(126, 220, 255, 0.4); }
.holo-desc { font-size: 13px; color: var(--ink-dim); line-height: 1.7; max-width: 560px; }
.holo-progress { text-align: right; }
.holo-progress .num { font-size: 52px; color: var(--aurora-a); line-height: 1; }
.holo-progress .num small { font-size: 18px; }
.holo-progress .pbar { width: 170px; margin: 12px 0 6px auto; color: var(--aurora-a); }
.holo-meta { display: flex; gap: 18px; flex-wrap: wrap; margin-top: 18px; font-size: 11px; color: var(--ink-faint); }
.holo-meta b { color: var(--ink-dim); font-weight: 400; }
.holo-actions { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 20px; }
.back-link {
  display: inline-block; margin-bottom: 16px; font-size: 12px; letter-spacing: 0.14em;
  color: var(--ink-dim); cursor: pointer; transition: color 0.3s, text-shadow 0.3s;
}
.back-link:hover { color: var(--aurora-a); text-shadow: 0 0 12px rgba(77, 232, 194, 0.6); }

/* ── 仓库状态卡 ── */
.repo-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 12px; margin-top: 22px; }
.repo-card {
  padding: 15px 17px; border-radius: 13px;
  background: var(--panel-soft); border: 1px solid var(--line);
  transition: border-color 0.3s, box-shadow 0.3s;
}
.repo-card:hover { border-color: var(--line-bright); box-shadow: 0 0 20px rgba(138, 125, 255, 0.12); }
.repo-card .rname { font-family: var(--mono); font-size: 12.5px; color: var(--ink); margin: 6px 0; word-break: break-all; }
.repo-card .rline { font-size: 11px; color: var(--ink-dim); line-height: 1.7; }
.repo-card .rerr { color: var(--danger); font-size: 11px; text-shadow: 0 0 8px rgba(255, 125, 144, 0.35); }
.provider-chip {
  font-size: 10px; letter-spacing: 0.2em; padding: 2px 8px; border-radius: 999px;
  border: 1px solid var(--aurora-b); color: var(--aurora-b);
}

/* ── 星座时间线 ── */
.timeline { position: relative; margin-top: 34px; padding-left: 34px; }
.timeline::before {
  content: ''; position: absolute; left: 9px; top: 6px; bottom: 6px; width: 1px;
  background: linear-gradient(180deg, rgba(126, 220, 255, 0.35), rgba(138, 125, 255, 0.18), rgba(126, 220, 255, 0.05));
}
.month-group { margin-bottom: 8px; }
.month-head {
  position: relative; margin: 26px 0 14px; font-family: var(--mono);
  font-size: 12px; letter-spacing: 0.22em; color: var(--ink-dim);
}
.month-head::before {
  content: ''; position: absolute; left: -30px; top: 4px; width: 11px; height: 11px;
  transform: rotate(45deg); border: 1px solid var(--line-bright); background: var(--deep);
}
.tl-node { position: relative; padding: 10px 0 14px; animation: cell-in 0.6s ease both; }
.tl-star {
  position: absolute; left: -29px; top: 18px; width: 9px; height: 9px; border-radius: 50%;
  background: var(--aurora-a); box-shadow: 0 0 10px var(--aurora-a), 0 0 24px rgba(77, 232, 194, 0.4);
}
.tl-node.manual .tl-star {
  width: 7px; height: 7px; left: -28px; top: 19px;
  background: var(--idea); box-shadow: 0 0 7px rgba(232, 244, 255, 0.8);
  opacity: 0.75;
}
.tl-card {
  padding: 13px 17px; border-radius: 12px;
  background: var(--panel-soft); border: 1px solid var(--line);
  transition: border-color 0.3s;
}
.tl-card:hover { border-color: var(--line-bright); }
.tl-node.manual .tl-card { background: rgba(13, 19, 34, 0.72); border-style: dashed; }
.tl-head { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; }
.tl-hash { font-family: var(--mono); font-size: 11px; color: var(--aurora-b); text-shadow: 0 0 8px rgba(138, 125, 255, 0.5); }
.tl-subject { font-size: 13.5px; letter-spacing: 0.03em; }
.tl-meta { margin-top: 7px; font-size: 11px; color: var(--ink-dim); display: flex; gap: 12px; flex-wrap: wrap; align-items: center; }
.tl-stat { font-family: var(--mono); font-size: 11px; }
.tl-stat .ins { color: var(--aurora-a); text-shadow: 0 0 8px rgba(77, 232, 194, 0.6); }
.tl-stat .del { color: var(--danger); text-shadow: 0 0 8px rgba(255, 125, 144, 0.5); }
.tl-files-toggle { cursor: pointer; font-size: 11px; color: var(--ink-dim); letter-spacing: 0.06em; }
.tl-files-toggle:hover { color: var(--aurora-a); }
.tl-filelist {
  margin: 10px 0 0; padding: 10px 14px; border-radius: 8px; display: none;
  background: rgba(7, 11, 20, 0.7); border: 1px solid var(--line);
  font-family: var(--mono); font-size: 11px; color: var(--ink-dim); line-height: 1.9;
}
.tl-filelist.open { display: block; }
.tl-body { margin-top: 8px; font-size: 12px; color: var(--ink-dim); white-space: pre-wrap; line-height: 1.7; }
.tl-kind { font-size: 10px; letter-spacing: 0.2em; color: var(--ink-faint); }

/* ── 弹层（全息表单）── */
.modal-mask {
  position: fixed; inset: 0; z-index: 90;
  display: flex; align-items: center; justify-content: center;
  background: rgba(4, 7, 13, 0.78);
  animation: mask-in 0.3s ease both;
}
@keyframes mask-in { from { opacity: 0; } to { opacity: 1; } }
.modal {
  width: min(520px, calc(100vw - 40px)); max-height: 86vh; overflow-y: auto;
  padding: 30px 32px 26px; border-radius: 16px;
  background: var(--panel); border: 1px solid var(--line-bright);
  box-shadow: 0 30px 90px rgba(0, 0, 0, 0.65), 0 0 50px rgba(138, 125, 255, 0.08);
  animation: float-in 0.4s ease both;
}
.modal h3 { margin: 0 0 4px; font-size: 16px; font-weight: 300; letter-spacing: 0.22em; }
.modal .m-sub { margin-bottom: 22px; }
.field-label { display: block; font-size: 11px; letter-spacing: 0.18em; color: var(--ink-dim); margin: 16px 0 7px; }
.text-input, .text-area, .select-input {
  width: 100%; padding: 10px 13px; border-radius: 9px;
  background: rgba(7, 11, 20, 0.75); border: 1px solid var(--line);
  color: var(--ink); font-family: var(--sans); font-size: 13px; font-weight: 300;
  outline: none; transition: border-color 0.3s, box-shadow 0.3s;
}
.text-input:focus, .text-area:focus, .select-input:focus {
  border-color: var(--aurora-a); box-shadow: 0 0 14px rgba(77, 232, 194, 0.18);
}
.text-area { min-height: 76px; resize: vertical; line-height: 1.7; }
.select-input option { background: #0b1120; }
.range-row { display: flex; align-items: center; gap: 14px; }
.range-row input[type='range'] { flex: 1; accent-color: var(--aurora-a); }
.range-val { font-size: 20px; color: var(--aurora-a); min-width: 62px; text-align: right; }
.repo-row { display: flex; align-items: center; gap: 9px; margin-bottom: 9px; }
.repo-row .text-input { flex: 1; font-family: var(--mono); font-size: 12px; }
.repo-check { width: 20px; text-align: center; font-size: 13px; flex: none; }
.repo-check.ok { color: var(--aurora-a); text-shadow: 0 0 10px rgba(77, 232, 194, 0.8); }
.repo-check.bad { color: var(--danger); text-shadow: 0 0 10px rgba(255, 125, 144, 0.7); }
.repo-check.wait { color: var(--ink-faint); animation: pulse-dot 1.1s ease-in-out infinite; }
@keyframes pulse-dot { 0%, 100% { opacity: 0.35; } 50% { opacity: 1; } }
.repo-msg { font-size: 10.5px; margin: -5px 0 8px 1px; min-height: 13px; color: var(--ink-faint); font-family: var(--mono); }
.repo-msg.bad { color: var(--danger); }
.repo-msg.ok { color: var(--aurora-a); }
.repo-remove {
  flex: none; width: 24px; height: 24px; border-radius: 50%; cursor: pointer;
  border: 1px solid var(--line); background: transparent; color: var(--ink-faint);
  font-size: 13px; line-height: 1; transition: color 0.3s, border-color 0.3s;
}
.repo-remove:hover { color: var(--danger); border-color: var(--danger); }
.add-repo-link { font-size: 11.5px; color: var(--ink-dim); cursor: pointer; letter-spacing: 0.1em; }
.add-repo-link:hover { color: var(--aurora-a); }
.modal-actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 26px; }
.modal-err { min-height: 16px; font-size: 12px; color: var(--danger); margin-top: 12px; }

/* ── Toast ── */
#toast-root { position: fixed; bottom: 26px; left: 50%; transform: translateX(-50%); z-index: 120; display: flex; flex-direction: column; gap: 8px; align-items: center; }
.toast {
  padding: 10px 22px; border-radius: 999px; font-size: 12.5px; letter-spacing: 0.08em;
  background: var(--panel); border: 1px solid var(--line-bright); color: var(--ink);
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.5), 0 0 20px rgba(77, 232, 194, 0.12);
  animation: toast-in 0.35s ease both;
}
.toast.err { border-color: rgba(255, 125, 144, 0.5); color: #ffd9de; box-shadow: 0 12px 40px rgba(0,0,0,0.5), 0 0 20px rgba(255, 125, 144, 0.15); }
@keyframes toast-in { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }

/* ── 启动页 ── */
#boot {
  position: fixed; inset: 0; z-index: 10;
  display: flex; flex-direction: column; gap: 18px;
  align-items: center; justify-content: center;
  color: var(--ink-dim); font-size: 13px; letter-spacing: 0.3em;
}
#boot .orbit { width: 46px; height: 46px; animation: logo-spin 3.4s linear infinite; }
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration: 0.01s !important; animation-iteration-count: 1 !important; transition-duration: 0.01s !important; }
}
`,document.head.appendChild(e)}function a(e){let t=e.getContext(`2d`);if(!t)return;let n=[],r=[`#e8f4ff`,`#e8f4ff`,`#e8f4ff`,`#4de8c2`,`#8a7dff`,`#ff7ad9`];for(let e=0;e<130;e++)n.push({x:Math.random(),y:Math.random(),r:.4+Math.random()*1.3,hue:r[Math.floor(Math.random()*r.length)],phase:Math.random()*Math.PI*2,speed:.4+Math.random()*.9,drift:(Math.random()-.5)*.004});let i=0,a=0,o=()=>{let n=Math.min(window.devicePixelRatio||1,2);i=window.innerWidth,a=window.innerHeight,e.width=i*n,e.height=a*n,t.setTransform(n,0,0,n,0,0)};o(),window.addEventListener(`resize`,o);let s=0,c=e=>{if(requestAnimationFrame(c),e-s<33)return;s=e,t.clearRect(0,0,i,a);let r=e/1e3;for(let e of n){let n=.35+.65*(.5+.5*Math.sin(e.phase+r*e.speed)),o=(e.x+r*e.drift*.01%1+1)%1*i,s=e.y*a;t.globalAlpha=n,t.fillStyle=e.hue,t.beginPath(),t.arc(o,s,e.r,0,Math.PI*2),t.fill()}t.globalAlpha=1};requestAnimationFrame(c)}function o(e,t,...n){let r=document.createElement(e);if(t)for(let[e,n]of Object.entries(t))n!==void 0&&n!==!1&&(e.startsWith(`on`)&&typeof n==`string`||r.setAttribute(e,String(n)));for(let e of n)e!=null&&r.append(e);return r}let s={idea:{label:`构想`,en:`CONCEPT`,color:`var(--idea)`},active:{label:`培育中`,en:`ACTIVE`,color:`var(--active)`},paused:{label:`停泊`,en:`PAUSED`,color:`var(--paused)`},done:{label:`已成星`,en:`DONE`,color:`var(--done)`}};function c(e){let t=s[e];return o(`span`,{class:`status-tag`,style:`color:${t.color}`},t.label)}function l(e){if(!e)return`从未`;let t=new Date(e).getTime();if(Number.isNaN(t))return`—`;let n=Date.now()-t;if(n<0)return`刚刚`;let r=Math.floor(n/6e4);if(r<1)return`刚刚`;if(r<60)return`${r} 分钟前`;let i=Math.floor(r/60);if(i<24)return`${i} 小时前`;let a=Math.floor(i/24);if(a<30)return`${a} 天前`;let o=Math.floor(a/30);return o<12?`${o} 个月前`:`${Math.floor(o/12)} 年前`}function u(e){if(!e)return`—`;let t=new Date(e);if(Number.isNaN(t.getTime()))return`—`;let n=e=>String(e).padStart(2,`0`);return`${t.getFullYear()}-${n(t.getMonth()+1)}-${n(t.getDate())} ${n(t.getHours())}:${n(t.getMinutes())}`}function d(e){let t=new Date(e);return`${t.getFullYear()}-${String(t.getMonth()+1).padStart(2,`0`)}`}function f(e){let[t,n]=e.split(`-`);return`${t} 年 ${Number(n)} 月`}function p(e){return`${e.provider}:${e.owner}/${e.repo}`}function m(e,t=!1){let n=document.getElementById(`toast-root`);n||(n=o(`div`,{id:`toast-root`}),document.body.appendChild(n));let r=o(`div`,{class:`toast${t?` err`:``}`},e);n.appendChild(r),setTimeout(()=>{r.style.transition=`opacity .4s`,r.style.opacity=`0`,setTimeout(()=>r.remove(),420)},3200)}function h(e){let t=o(`div`,{class:`modal-mask`}),n=()=>t.remove();t.addEventListener(`mousedown`,e=>{e.target===t&&n()});let r=o(`div`,{class:`modal`},e(n));return t.appendChild(r),document.body.appendChild(t),{el:t,close:n}}function g(e,t,n,r){h(i=>{let a=o(`div`,{class:`modal-err`}),s=o(`button`,{class:`btn danger`},n);return s.onclick=()=>{s.disabled=!0;try{r()}finally{i()}},o(`div`,null,o(`h3`,null,e),o(`div`,{class:`m-sub en-deco`},`CONFIRM`),o(`div`,{style:`font-size:13px;color:var(--ink-dim);line-height:1.8`},t),a,o(`div`,{class:`modal-actions`},(()=>{let e=o(`button`,{class:`btn`},`再想想`);return e.onclick=()=>i(),e})(),s))})}function _(e,n){let i=o(`input`,{class:`text-input`,placeholder:`仓库 URL 或 gitee:owner/repo`,value:e}),a=o(`span`,{class:`repo-check`},``),s=o(`div`,{class:`repo-msg`},``),c=o(`button`,{class:`repo-remove`,title:`移除`},`×`),l=o(`div`,null,o(`div`,{class:`repo-row`},i,a,c),s),u=null,d=0,f=async()=>{let e=i.value.trim(),n=++d;if(!e){a.className=`repo-check`,a.textContent=``,s.className=`repo-msg`,s.textContent=``;return}a.className=`repo-check wait`,a.textContent=`◌`,s.className=`repo-msg`,s.textContent=`正在校验…`;try{let{summary:t}=await r.validateRepo(e);if(n!==d)return;t.ok?(a.className=`repo-check ok`,a.textContent=`✓`,s.className=`repo-msg ok`,s.textContent=t.fullName+(t.defaultBranch?` · ${t.defaultBranch}`:``)):(a.className=`repo-check bad`,a.textContent=`✗`,s.className=`repo-msg bad`,s.textContent=t.error||`仓库不可达`)}catch(e){if(n!==d)return;a.className=`repo-check bad`,a.textContent=`✗`,s.className=`repo-msg bad`,s.textContent=e instanceof t?e.message:`校验失败`}};return i.addEventListener(`blur`,()=>void f()),i.addEventListener(`input`,()=>{a.className=`repo-check wait`,a.textContent=`◌`,u&&clearTimeout(u),u=setTimeout(()=>void f(),700)}),c.onclick=()=>{l.remove(),n?.()},e&&f(),{wrap:l,value:()=>i.value.trim()}}function v(e,n){h(i=>{let a=e!==null,s=o(`input`,{class:`text-input`,value:e?.name??``,placeholder:`给这颗星体起个名字`}),c=o(`textarea`,{class:`text-area`,placeholder:`一句话描述它的轨道（可留空）`},e?.description??``),l={idea:`构想 · CONCEPT`,active:`培育中 · ACTIVE`,paused:`停泊 · PAUSED`,done:`已成星 · DONE`},u=o(`select`,{class:`select-input`},...[`idea`,`active`,`paused`,`done`].map(t=>o(`option`,{value:t,selected:(e?.status??`idea`)===t},l[t]))),d=o(`span`,{class:`range-val glow-num`},String(e?.progress??0)),f=o(`input`,{type:`range`,min:`0`,max:`100`,value:String(e?.progress??0)});f.oninput=()=>{d.textContent=f.value};let h=o(`div`,null),g=new Set,v=(e=``)=>{let t;t=_(e,()=>g.delete(t)),g.add(t),h.appendChild(t.wrap)};for(let t of e?.repos??[])v(p(t));let y=o(`span`,{class:`add-repo-link`},`＋ 绑定一颗数据源`);y.onclick=()=>v();let b=o(`div`,{class:`modal-err`}),x=o(`button`,{class:`btn primary`},a?`保存变更`:`点燃星体`),S=async()=>{let o=s.value.trim();if(!o){b.textContent=`项目名称不能为空`;return}let l=[...g].map(e=>e.value()).filter(Boolean);x.disabled=!0,x.textContent=`跃迁中…`,b.textContent=``;try{a?(await r.updateProject(e.id,{name:o,description:c.value,status:u.value,progress:Number(f.value),repos:l}),m(`星体参数已更新`)):(await r.createProject({name:o,description:c.value,status:u.value,progress:Number(f.value),repos:l}),m(`新的光点已点亮`)),i(),n()}catch(e){b.textContent=e instanceof t?e.message:`保存失败`,x.disabled=!1,x.textContent=a?`保存变更`:`点燃星体`}};x.onclick=()=>void S(),s.onkeydown=e=>{e.key===`Enter`&&S()};let C=o(`button`,{class:`btn`},`取消`);return C.onclick=()=>i(),o(`div`,null,o(`h3`,null,a?`校准星体参数`:`点亮新的星体`),o(`div`,{class:`m-sub en-deco`},a?`RECALIBRATE`:`IGNITION SEQUENCE`),o(`label`,{class:`field-label`},`名称`),s,o(`label`,{class:`field-label`},`描述`),c,o(`label`,{class:`field-label`},`状态`),u,o(`label`,{class:`field-label`},`亮度 · 进度`),o(`div`,{class:`range-row`},f,d),o(`label`,{class:`field-label`},`绑定仓库（提交将成为它的光轨）`),h,y,b,o(`div`,{class:`modal-actions`},C,x))})}function y(e,n){g(`熄灭这颗星体`,`「${e.name}」与其全部 ${e.log.length} 条光轨将被永久移除，此操作不可撤销。`,`确认熄灭`,()=>{r.deleteProject(e.id).then(()=>{m(`星体已熄灭`),n()}).catch(e=>m(e instanceof t?e.message:`删除失败`,!0))})}function b(e,n){h(i=>{let a=o(`textarea`,{class:`text-area`,placeholder:`记录一次手工观测：里程碑、决策、心情……`}),s=o(`div`,{class:`modal-err`}),c=o(`button`,{class:`btn primary`},`刻入光轨`),l=async()=>{let o=a.value.trim();if(!o){s.textContent=`内容不能为空`;return}c.disabled=!0;try{await r.addLog(e.id,o),m(`手记已刻入`),i(),n()}catch(e){s.textContent=e instanceof t?e.message:`记录失败`,c.disabled=!1}};c.onclick=()=>void l();let u=o(`button`,{class:`btn`},`取消`);return u.onclick=()=>i(),setTimeout(()=>a.focus(),60),o(`div`,null,o(`h3`,null,`记一笔手记`),o(`div`,{class:`m-sub en-deco`},`MANUAL OBSERVATION`),a,s,o(`div`,{class:`modal-actions`},u,c))})}function x(){h(e=>{let n=o(`input`,{class:`text-input`,type:`password`,placeholder:`当前口令`,autocomplete:`current-password`}),i=o(`input`,{class:`text-input`,type:`password`,placeholder:`新口令（至少 6 位）`,autocomplete:`new-password`}),a=o(`input`,{class:`text-input`,type:`password`,placeholder:`再确认一次新口令`,autocomplete:`new-password`}),s=o(`div`,{class:`modal-err`}),c=o(`button`,{class:`btn primary`},`更换口令`),l=async()=>{if(!n.value||i.value.length<6){s.textContent=`请填写当前口令，新口令至少 6 位`;return}if(i.value!==a.value){s.textContent=`两次新口令不一致`;return}c.disabled=!0;try{await r.changePassword(n.value,i.value),m(`口令已更换`),e()}catch(e){s.textContent=e instanceof t?e.message:`更换失败`,c.disabled=!1}};c.onclick=()=>void l(),a.onkeydown=e=>{e.key===`Enter`&&l()};let u=o(`button`,{class:`btn`},`取消`);return u.onclick=()=>e(),o(`div`,null,o(`h3`,null,`更换入舱口令`),o(`div`,{class:`m-sub en-deco`},`ACCESS CODE`),o(`label`,{class:`field-label`},`当前口令`),n,o(`label`,{class:`field-label`},`新口令`),i,a,s,o(`div`,{class:`modal-actions`},u,c))})}function S(e){let t=Date.now()-7776e6;return e.log.filter(e=>new Date(e.at).getTime()>t).length+Math.min(2,e.log.length*.1)}function C(e){return e.log.length===0?`尚无光轨，等待第一次心跳`:[...e.log].sort((e,t)=>t.at.localeCompare(e.at))[0].text}function w(e,t,n){let r=S(e),i=Math.round(36+Math.min(48,Math.sqrt(r)*13)),a=(.28+.72*(e.progress/100)).toFixed(2),u=s[e.status].color,d=o(`div`,{class:`orb`,style:[`width:${i}px`,`height:${i}px`,`opacity:${a}`,`color:${u}`,`background:radial-gradient(circle at 34% 30%, #ffffff 0%, ${u} 26%, transparent 72%)`,`box-shadow:0 0 ${i*.5}px ${u}, 0 0 ${i*1.1}px color-mix(in srgb, ${u} 45%, transparent)`,`animation-duration:${(6+n%5*1.1).toFixed(1)}s`,`animation-delay:-${(n*.9).toFixed(1)}s`].join(`;`)}),f=o(`div`,{class:`orb-halo`,style:`width:${i+34}px;height:${i+34}px;color:${u}`}),p=[...e.log].sort((e,t)=>t.at.localeCompare(e.at))[0],m=o(`div`,{class:`orb-tip`},o(`div`,{class:`name`},e.name),o(`div`,{style:`display:flex;align-items:center;gap:8px`},c(e.status),o(`span`,{class:`glow-num`,style:`font-size:13px;color:${u}`},`${e.progress}%`)),o(`div`,{class:`pbar`,style:`margin-top:8px;color:${u}`},o(`i`,{style:`width:${e.progress}%`})),o(`div`,{class:`last`},C(e)),p?o(`div`,{class:`last`,style:`margin-top:3px;color:var(--ink-faint)`},l(p.at)):null),h=o(`div`,{class:`orb-cell`,style:`animation-delay:${(n*.05).toFixed(2)}s`},f,d,m);return h.onclick=()=>t.openDetail(e.id),h}function T(e,t,n){let r=s[e.status].color,i=[...e.log].sort((e,t)=>t.at.localeCompare(e.at))[0],a=o(`div`,{class:`row-item`,style:`animation-delay:${(n*.04).toFixed(2)}s`},o(`span`,{class:`row-dot`,style:`color:${r}`}),o(`div`,{class:`row-name`},e.name,o(`span`,{class:`pid`},e.id)),o(`div`,null,c(e.status)),o(`div`,{class:`hide-sm`},o(`div`,{class:`pbar`,style:`color:${r};margin-bottom:5px`},o(`i`,{style:`width:${e.progress}%`})),o(`div`,{class:`row-sub`},`${e.log.length} 条光轨 · ${e.repos.length} 个数据源`)),o(`div`,{class:`row-sub hide-sm`},i?l(i.at):`—`),o(`div`,{class:`row-chevron`},`›`));return a.onclick=()=>t.openDetail(e.id),a}let E=localStorage.getItem(`stellar.view`)||`field`;function D(e,t){e.textContent=``;let n=t.getProjects(),r=(n,r)=>{let i=o(`button`,{class:`btn${E===n?` on`:``}`},r);return i.onclick=()=>{E!==n&&(E=n,localStorage.setItem(`stellar.view`,n),D(e,t))},i},i=o(`div`,{class:`view-head`},o(`h2`,null,`培养舱阵列`),o(`span`,{class:`en-deco`},`INCUBATION FIELD`),o(`div`,{class:`view-toggle`},r(`field`,`星野`),r(`list`,`星表`)));if(e.appendChild(i),n.length===0){let n=o(`div`,{class:`empty-hint`},o(`div`,{class:`big`},`星野尚无光点`),o(`div`,{class:`en-deco`,style:`margin-bottom:22px`},`THE SKY IS EMPTY`)),r=o(`button`,{class:`btn primary`},`点亮第一颗星体`);r.onclick=()=>v(null,()=>void t.refresh()),n.appendChild(r),e.appendChild(n);return}let a=[...n].sort((e,t)=>{let n=e.log.length?Math.max(...e.log.map(e=>e.at).map(e=>new Date(e).getTime())):new Date(e.createdAt).getTime();return(t.log.length?Math.max(...t.log.map(e=>e.at).map(e=>new Date(e).getTime())):new Date(t.createdAt).getTime())-n});E===`field`?e.appendChild(o(`div`,{class:`orb-field`},...a.map((e,n)=>w(e,t,n)))):e.appendChild(o(`div`,{class:`row-list`},...a.map((e,n)=>T(e,t,n))))}function O(){return o(`div`,{style:`margin-top:34px;display:flex;gap:18px;flex-wrap:wrap;font-size:11px;color:var(--ink-faint)`},...Object.keys(s).map(e=>o(`span`,null,o(`span`,{style:`color:${s[e].color}`},`●`),` ${s[e].label}`)),o(`span`,{style:`margin-left:auto`},`球体大小 = 最近活跃 · 亮度 = 进度`))}function k(e){let t=e.defaultBranch?`⎇ ${e.defaultBranch}`:``,n=e.isPrivate===void 0?``:e.isPrivate?`私有`:`公开`,r=[];e.description&&r.push(o(`div`,{class:`rline`},e.description)),e.ok?(r.push(o(`div`,{class:`rline`},[t,n?` · ${n}`:``,e.lastCommitAt?` · 最后提交 ${l(e.lastCommitAt)}`:e.pushedAt?` · 推送 ${l(e.pushedAt)}`:``].join(``))),e.lastSubject&&r.push(o(`div`,{class:`rline`,style:`color:var(--ink)`},`➤ ${e.lastSubject}`))):r.push(o(`div`,{class:`rerr`},`✗ ${e.error||`仓库不可达`}`));let i=e.htmlUrl?o(`a`,{href:e.htmlUrl,target:`_blank`,rel:`noreferrer`},e.fullName):e.fullName;return o(`div`,{class:`repo-card`},o(`span`,{class:`provider-chip`},e.provider.toUpperCase()),o(`div`,{class:`rname`},i),...r)}function A(e,t){let n=e.commit,r=o(`span`,{class:`tl-star`}),i=n?o(`span`,{class:`tl-stat`},o(`span`,{class:`ins`},`+${n.insertions}`),` `,o(`span`,{class:`del`},`-${n.deletions}`),` `,o(`span`,{style:`color:var(--ink-dim)`},`${n.files} 个文件`)):null,a=null,s=null;n?.fileList&&n.fileList.length>0&&(s=o(`div`,{class:`tl-filelist`},n.fileList.join(`
`)),s.style.whiteSpace=`pre-wrap`,a=o(`span`,{class:`tl-files-toggle`},`▸ 展开文件（${n.fileList.length}）`),a.onclick=()=>{let e=s.classList.toggle(`open`);a.textContent=e?`▾ 收起文件`:`▸ 展开文件（${n.fileList.length}）`});let c=n?.url?o(`a`,{href:n.url,target:`_blank`,rel:`noreferrer`,title:`查看提交`},`↗`):null;return o(`div`,{class:`tl-node`,style:`animation-delay:${Math.min(t*.04,.6).toFixed(2)}s`},r,o(`div`,{class:`tl-card`},o(`div`,{class:`tl-head`},n?o(`span`,{class:`tl-hash`},n.short):null,o(`span`,{class:`tl-subject`},e.text),c),o(`div`,{class:`tl-meta`},n?o(`span`,null,`${n.author}`):null,n?o(`span`,{class:`tl-hash`,style:`color:var(--ink-faint);text-shadow:none`},n.repoName):null,o(`span`,{title:u(e.at)},l(e.at)),i,a),n?.body?o(`div`,{class:`tl-body`},n.body):null,s))}function j(e,t){return o(`div`,{class:`tl-node manual`,style:`animation-delay:${Math.min(t*.04,.6).toFixed(2)}s`},o(`span`,{class:`tl-star`}),o(`div`,{class:`tl-card`},o(`div`,{class:`tl-head`},o(`span`,{class:`tl-kind`},`手记`),o(`span`,{class:`tl-subject`},e.text)),o(`div`,{class:`tl-meta`},o(`span`,{title:u(e.at)},l(e.at)))))}async function M(e,n,i){let a=i.getProject(n);if(e.textContent=``,!a){e.appendChild(o(`div`,{class:`empty-hint`},o(`div`,{class:`big`},`这颗星体已不在星图上`),o(`div`,{class:`en-deco`},`SIGNAL LOST`)));return}let p=s[a.status].color,h=o(`span`,{class:`back-link`},`← 返回星野`);h.onclick=()=>i.back();let g=o(`button`,{class:`btn primary`},`同步光轨`);g.onclick=()=>{let s=o(`span`,{class:`pulse-ring`});g.appendChild(s),setTimeout(()=>s.remove(),1200),g.disabled=!0,r.syncProject(a.id).then(async t=>{m(t.added>0?`捕获 ${t.added} 条新光轨`:`没有新的光轨，星轨保持安静`),await i.refresh(),await M(e,n,i)}).catch(e=>{m(e instanceof t?e.message:`同步失败`,!0),g.disabled=!1})};let _=o(`button`,{class:`btn`},`记一笔`);_.onclick=()=>b(a,async()=>{await i.refresh(),await M(e,n,i)});let x=o(`button`,{class:`btn`},`编辑星体`);x.onclick=()=>v(a,async()=>{await i.refresh(),await M(e,n,i)});let S=o(`button`,{class:`btn danger`},`熄灭`);S.onclick=()=>y(a,async()=>{await i.refresh(),i.back()});let C=o(`div`,{class:`holo`},o(`div`,{class:`holo-top`},o(`div`,{class:`holo-main`},c(a.status),o(`div`,{class:`holo-name`},a.name),a.description?o(`div`,{class:`holo-desc`},a.description):o(`div`,{class:`holo-desc`,style:`color:var(--ink-faint)`},`（暂无描述）`)),o(`div`,{class:`holo-progress`},o(`div`,{class:`num glow-num`},String(a.progress),o(`small`,null,`%`)),o(`div`,{class:`pbar`},o(`i`,{style:`width:${a.progress}%`})),o(`div`,{class:`en-deco`},`LUMINOSITY`))),o(`div`,{class:`holo-meta`},o(`span`,null,`编号 `,o(`b`,null,a.id)),o(`span`,null,`诞生 `,o(`b`,null,u(a.createdAt))),o(`span`,null,`数据源 `,o(`b`,null,`${a.repos.length} 个`)),o(`span`,null,`上次捕获 `,o(`b`,null,a.lastGitSyncAt?l(a.lastGitSyncAt):`从未`))),o(`div`,{class:`holo-actions`},g,_,x,S)),w=o(`div`,null);if(a.repos.length>0){let e=o(`div`,{class:`repo-cards`},o(`div`,{class:`rline`,style:`color:var(--ink-faint);padding:14px`},`正在连线数据源…`));w.append(o(`div`,{class:`view-head`,style:`margin-top:30px`},o(`h2`,{style:`font-size:15px`},`数据源状态`),o(`span`,{class:`en-deco`},`UPLINKS`)),e),r.projectRepos(a.id).then(({repos:t})=>{e.textContent=``,t.length===0&&e.appendChild(o(`div`,{class:`rline`,style:`color:var(--ink-faint);padding:14px`},`数据源无回应`));for(let n of t)e.appendChild(k(n))}).catch(()=>{e.textContent=``,e.appendChild(o(`div`,{class:`rerr`,style:`padding:14px`},`数据源状态获取失败`))})}let T=[...a.log].sort((e,t)=>t.at.localeCompare(e.at)),E=o(`div`,{class:`timeline`}),D=0,O=``;for(let e of T){let t=d(e.at);t!==O&&(O=t,E.appendChild(o(`div`,{class:`month-head`},f(t)))),E.appendChild(e.kind===`git-commit`?A(e,D):j(e,D)),D++}let N=o(`div`,{class:`view-head`,style:`margin-top:34px`},o(`h2`,{style:`font-size:15px`},`光轨时间线`),o(`span`,{class:`en-deco`},`CONSTELLATION`),o(`span`,{class:`glow-num`,style:`font-size:12px;color:${p};margin-left:auto`},`${T.length} 条`));e.append(h,C,w,N),T.length===0?e.appendChild(o(`div`,{class:`empty-hint`,style:`margin-top:40px`},o(`div`,{class:`big`},`尚无光轨`),o(`div`,{class:`en-deco`},`AWAITING FIRST LIGHT`))):e.appendChild(E)}let N={projects:[],lastSyncAt:null,providers:null},P={name:`field`};async function F(){try{let[e,t]=await Promise.all([r.state(),r.providers().catch(()=>null)]);I(e),N.providers=t?t.providers:null}catch(e){if(e instanceof t&&e.status===401){B();return}m(e instanceof t?e.message:`数据加载失败`,!0)}}function I(e){N.projects=e.projects,N.lastSyncAt=e.meta.lastSyncAt}function L(){document.getElementById(`boot`)?.remove(),document.querySelector(`.gate`)?.remove(),document.querySelector(`.topbar`)?.remove(),document.getElementById(`view-root`)?.remove();let e=o(`span`,null),n=o(`span`,{class:`provider-hint`}),i=o(`button`,{class:`btn`},`全量巡天`);i.onclick=()=>{let e=o(`span`,{class:`pulse-ring`});i.appendChild(e),setTimeout(()=>e.remove(),1200),i.disabled=!0,r.syncAll().then(async e=>{m(`巡天完成：捕获 ${e.added} 条光轨${e.imported>0?` · 自动立项 ${e.imported} 个`:``}`),await R()}).catch(e=>{m(e instanceof t?e.message:`巡天失败`,!0)}).finally(()=>{i.disabled=!1})};let a=o(`button`,{class:`btn primary`},`＋ 新星体`);a.onclick=()=>v(null,()=>void R());let s=o(`button`,{class:`btn`},`口令`);s.onclick=()=>x();let c=o(`button`,{class:`btn`},`离舱`);c.onclick=()=>{r.logout().catch(()=>void 0).finally(()=>B())};let d=o(`div`,{class:`brand`},o(`span`,{class:`cn`},`星野观测台`),o(`span`,{class:`en-deco`},`STELLAR OBSERVATORY`));d.onclick=()=>{P={name:`field`},z()};let f=o(`header`,{class:`topbar`},d,o(`div`,{class:`top-meta`},e,n),o(`div`,{class:`spacer`}),a,i,s,c),p=o(`main`,{class:`view`,id:`view-root`});document.body.append(f,p);let h=()=>{if(e.textContent=N.lastSyncAt?`上次巡天 ${l(N.lastSyncAt)}`:`尚未巡天`,e.setAttribute(`title`,u(N.lastSyncAt)),N.providers){let e=N.providers.gitee,t=N.providers.github;n.textContent=``,n.append(o(`span`,{class:e.configured?`on`:`off`},`Gitee ${e.configured?`已配令牌`:`未配令牌`}`),` · `,o(`span`,{class:t.configured?`on`:`off`},`GitHub ${t.configured?`已配令牌`:`未配令牌`}`))}else n.textContent=``};return h(),p.paintMeta=h,p}async function R(){await F(),document.getElementById(`view-root`)&&(document.getElementById(`view-root`).paintMeta?.(),await z())}async function z(){let e=document.getElementById(`view-root`);e&&(P.name===`field`?(D(e,{getProjects:()=>N.projects,openDetail:e=>{P={name:`detail`,id:e},z()},refresh:R}),e.appendChild(O())):await M(e,P.id,{getProject:e=>N.projects.find(t=>t.id===e),back:()=>{P={name:`field`},z()},refresh:R}))}function B(){i(),document.getElementById(`boot`)?.remove(),document.querySelector(`.topbar`)?.remove(),document.getElementById(`view-root`)?.remove(),document.querySelector(`.gate`)?.remove();let e=o(`input`,{class:`glow-input`,type:`text`,placeholder:`观测员代号`,autocomplete:`username`}),n=o(`input`,{class:`glow-input`,type:`password`,placeholder:`入舱口令`,autocomplete:`current-password`}),a=o(`div`,{class:`gate-err`}),s=o(`button`,{class:`btn primary`,style:`width:100%;padding:12px`},`进 入 观 测 台`),c=async()=>{let i=e.value.trim(),o=n.value;if(!i||!o){a.textContent=`请填写代号与口令`;return}s.disabled=!0,s.textContent=`校准坐标中…`,a.textContent=``;try{await r.login(i,o),await H();return}catch(e){a.textContent=e instanceof t?e.message:`网络异常，请重试`}s.disabled=!1,s.textContent=`进 入 观 测 台`};s.onclick=()=>void c(),n.onkeydown=e=>{e.key===`Enter`&&c()},e.onkeydown=e=>{e.key===`Enter`&&n.focus()};let l=o(`div`,{class:`gate`},o(`div`,{class:`gate-card`},o(`div`,{class:`gate-logo`},V()),o(`h1`,null,`星野观测台`),o(`div`,{class:`en-deco`,style:`margin-bottom:30px`},`STELLAR OBSERVATORY`),e,n,a,s,o(`div`,{style:`margin-top:20px;font-size:11px;color:var(--ink-faint);letter-spacing:0.08em`},`连续失败过多将被暂时挡在舱门外`)));document.body.appendChild(l),e.focus()}function V(){let e=document.createElementNS(`http://www.w3.org/2000/svg`,`svg`);return e.setAttribute(`viewBox`,`0 0 100 100`),e.innerHTML=`
    <circle cx="50" cy="50" r="17" fill="#4de8c2" opacity="0.9"/>
    <circle cx="44" cy="44" r="6" fill="#eafff8" opacity="0.8"/>
    <ellipse cx="50" cy="50" rx="36" ry="11" fill="none" stroke="#8a7dff" stroke-width="2"
      stroke-opacity="0.8" transform="rotate(-18 50 50)"/>
  `,e}async function H(){L().appendChild(o(`div`,{class:`empty-hint`},o(`div`,{class:`big`},`正在校准星图…`),o(`div`,{class:`en-deco`},`ALIGNING STAR MAP`))),await F(),document.getElementById(`view-root`)&&(P={name:`field`},document.getElementById(`view-root`).paintMeta?.(),await z())}async function U(){i();let e=o(`div`,{id:`nebula`}),t=o(`canvas`,{id:`stars`});document.body.prepend(e,t),a(t);try{if((await r.me()).username){await H();return}}catch{}B()}return U(),e.planetSvg=V,e})({});