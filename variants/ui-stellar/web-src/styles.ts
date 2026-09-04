/**
 * 全局样式：星野观测台 STELLAR OBSERVATORY。
 * 注意：无 GPU 软渲染环境下 backdrop-filter 可能整帧发黑，
 * 因此所有玻璃卡片都带不透明兜底底色，不依赖 backdrop-filter 才可见。
 */

export function ensureStyles(): void {
  if (document.getElementById('stellar-styles')) return
  const style = document.createElement('style')
  style.id = 'stellar-styles'
  style.textContent = `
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
`
  document.head.appendChild(style)
}
