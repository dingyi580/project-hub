(function(){function e(e){return String(e??``).replace(/[&<>"']/g,e=>({"&":`&amp;`,"<":`&lt;`,">":`&gt;`,'"':`&quot;`,"'":`&#39;`})[e])}let t={idea:{label:`构想`,seal:`✨`,title:`星芒·初生灵感`,color:`#93a7d8`,bg:`rgba(147, 167, 216, 0.12)`,border:`rgba(147, 167, 216, 0.35)`},active:{label:`进行`,seal:`⚜️`,title:`皇家·全力督办`,color:`#eed299`,bg:`rgba(238, 210, 153, 0.16)`,border:`rgba(211, 180, 119, 0.65)`},paused:{label:`静止`,seal:`⏳`,title:`沙漏·暂时封存`,color:`#e2a85e`,bg:`rgba(226, 168, 94, 0.14)`,border:`rgba(226, 168, 94, 0.45)`},done:{label:`达成`,seal:`👑`,title:`桂冠·圆满陈列`,color:`#7ee7c9`,bg:`rgba(126, 231, 201, 0.14)`,border:`rgba(126, 231, 201, 0.45)`}};async function n(e,t){let n=await(await fetch(`/dsh-project-hub/api`+e,t===void 0?{method:`GET`}:{method:`POST`,headers:{"content-type":`application/json`},body:JSON.stringify(t)})).json().catch(()=>({}));if(!n.ok)throw Error(n.error||`请求失败`);return n}function r(e){let t=Date.now()-new Date(e).getTime(),n=Math.floor(t/1e3);if(n<60)return`片刻前`;let r=Math.floor(n/60);if(r<60)return`${r} 分钟前`;let i=Math.floor(r/60);if(i<24)return`${i} 小时前`;let a=Math.floor(i/24);return a<30?`${a} 天前`:e.slice(0,10)}function i(){let e=`dsh-project-hub-royal-archive-styles`;if(document.getElementById(e))return;let t=document.createElement(`style`);t.id=e,t.textContent=`
    /* ─── 沉浸式皇家档案馆背景 ─── */
    .dsh-ph-overlay {
      --gold-100: #fff9e6;
      --gold-200: #eed299;
      --gold-400: #c5a468;
      --gold-600: #9e7532;
      --navy-950: #060e24;
      --navy-900: #0a163a;
      --navy-850: #0f1f4d;
      --navy-800: #152a65;
      --porcelain: #f8f6f0;

      position: fixed; inset: 0; z-index: 99999;
      background:
        radial-gradient(ellipse at 50% 0%, rgba(30, 56, 126, 0.4) 0%, transparent 60%),
        radial-gradient(circle at 10% 90%, rgba(20, 36, 80, 0.5) 0%, transparent 50%),
        linear-gradient(180deg, #07102b 0%, #040918 100%);
      color: var(--porcelain);
      font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Songti SC", "Hiragino Mincho ProN", serif;
      display: flex; flex-direction: column; opacity: 0; transform: scale(0.995);
      transition: opacity 0.3s cubic-bezier(0.16, 1, 0.3, 1), transform 0.3s cubic-bezier(0.16, 1, 0.3, 1);
      box-sizing: border-box;
      overflow: hidden;
    }
    .dsh-ph-overlay.open { opacity: 1; transform: scale(1); }
    .dsh-ph-overlay * { box-sizing: border-box; }

    /* 顶部与底部的古典花纹装饰栏 */
    .dsh-ph-overlay::before {
      content: ''; position: absolute; top: 0; left: 0; right: 0; height: 3px; z-index: 100;
      background: linear-gradient(90deg, transparent 0%, #9e7532 20%, #eed299 50%, #9e7532 80%, transparent 100%);
      box-shadow: 0 0 14px rgba(238, 210, 153, 0.6);
    }

    /* ─── 皇家档案馆顶部条 ─── */
    .dsh-ph-nav {
      display: flex; align-items: center; justify-content: space-between;
      padding: 16px 36px;
      background: rgba(10, 22, 58, 0.75);
      border-bottom: 1px solid rgba(225, 207, 170, 0.2);
      backdrop-filter: blur(16px);
      box-shadow: 0 4px 30px rgba(0, 0, 0, 0.4);
      flex-shrink: 0; position: relative;
    }
    .dsh-ph-brand { display: flex; align-items: center; gap: 16px; }
    .dsh-ph-crest {
      width: 42px; height: 42px; border-radius: 50%;
      background: radial-gradient(circle at 35% 30%, #fff7e0, #c5a468 60%, #855f20);
      display: flex; align-items: center; justify-content: center;
      font-size: 22px; color: #07102b; border: 1.5px solid #fff5d7;
      box-shadow: 0 0 16px rgba(238, 210, 153, 0.5), inset 0 2px 2px rgba(255, 255, 255, 0.8);
    }
    .dsh-ph-title-box { display: flex; flex-direction: column; }
    .dsh-ph-title {
      font-family: Georgia, 'Times New Roman', 'Songti SC', 'Source Han Serif SC', serif;
      font-size: 20px; font-weight: 700; color: #fffdf8; letter-spacing: 0.08em;
      text-shadow: 0 2px 8px rgba(0, 0, 0, 0.6);
    }
    .dsh-ph-subtitle {
      font-size: 11px; color: #9ab0da; letter-spacing: 0.05em; margin-top: 1px;
      font-family: -apple-system, sans-serif;
    }

    /* ─── 欧式按钮与操作体系 ─── */
    .dsh-ph-btn {
      padding: 8px 18px; border-radius: 6px; font-size: 13px; font-weight: 600;
      font-family: Georgia, 'Times New Roman', 'Songti SC', serif;
      border: 1px solid rgba(225, 207, 170, 0.35);
      background: rgba(18, 35, 78, 0.7); color: #f8f6f0;
      cursor: pointer; display: inline-flex; align-items: center; gap: 8px;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.25), inset 0 1px 0 rgba(255, 255, 255, 0.1);
      transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .dsh-ph-btn:hover {
      background: rgba(30, 56, 126, 0.85); border-color: rgba(238, 210, 153, 0.8);
      color: #fff; transform: translateY(-1px);
      box-shadow: 0 4px 16px rgba(225, 191, 124, 0.25), inset 0 1px 0 rgba(255, 255, 255, 0.25);
    }
    .dsh-ph-btn:active { transform: translateY(0); }

    /* 鎏金烫印立项按钮 */
    .dsh-ph-btn-primary {
      background: linear-gradient(135deg, #fff2d1 0%, #d8b87e 40%, #a87f39 100%);
      border: 1px solid #ffffff; color: #08112e !important; font-weight: 800;
      box-shadow: 0 4px 16px rgba(197, 164, 104, 0.5), inset 0 1px 2px #ffffff;
      text-shadow: 0 1px 0 rgba(255, 255, 255, 0.4);
    }
    .dsh-ph-btn-primary:hover {
      background: linear-gradient(135deg, #ffffff 0%, #eed299 50%, #be914b 100%);
      box-shadow: 0 6px 22px rgba(238, 210, 153, 0.8);
    }

    .dsh-ph-btn-icon {
      width: 34px; height: 34px; padding: 0; justify-content: center;
      border-radius: 50%; font-size: 14px;
    }
    .dsh-ph-btn-close:hover {
      background: rgba(180, 40, 40, 0.35); border-color: #f87171; color: #fca5a5;
    }

    /* 设备筛选下拉：借按钮骨架，磨掉原生蓝边、蓝焦点环与系统箭头 */
    select.dsh-ph-btn {
      appearance: none; -webkit-appearance: none;
      padding-right: 34px; max-width: 240px;
      font-family: Georgia, 'Times New Roman', 'Songti SC', serif;
      background-color: rgba(18, 35, 78, 0.7);
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath d='M1 1l4 4 4-4' stroke='%23eed299' stroke-width='1.5' fill='none' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
      background-repeat: no-repeat;
      background-position: right 13px center;
      text-overflow: ellipsis;
    }
    select.dsh-ph-btn:hover {
      background-color: rgba(30, 56, 126, 0.85);
    }
    select.dsh-ph-btn:focus, select.dsh-ph-btn:focus-visible {
      outline: none;
      border-color: #eed299;
      background-color: rgba(12, 25, 66, 0.95);
      box-shadow: 0 0 12px rgba(225, 207, 170, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.1);
    }
    select.dsh-ph-btn option {
      background: #0a163a; color: #f8f6f0;
      font-family: Georgia, 'Songti SC', serif;
    }

    /* ─── 主陈列区布局 ─── */
    .dsh-ph-layout {
      flex: 1; overflow: hidden; display: flex;
    }

    /* 左侧工坊档案馆目录 (Cabinet Sidebar) */
    .dsh-ph-aside {
      width: 280px; flex-shrink: 0; overflow-y: auto;
      background: rgba(7, 16, 42, 0.65);
      border-right: 1px solid rgba(225, 207, 170, 0.18);
      display: flex; flex-direction: column; padding: 24px 20px;
      backdrop-filter: blur(12px);
    }
    .dsh-ph-aside-title {
      font-size: 11px; font-weight: 700; color: #eed299; letter-spacing: 0.12em;
      text-transform: uppercase; margin-bottom: 12px; font-family: Georgia, serif;
      display: flex; align-items: center; justify-content: space-between;
    }
    .dsh-ph-menu { display: flex; flex-direction: column; gap: 4px; }
    .dsh-ph-menu-item {
      padding: 10px 14px; border-radius: 8px; font-size: 13px; font-weight: 500;
      color: #9ab0da; background: transparent; border: 1px solid transparent;
      cursor: pointer; display: flex; align-items: center; justify-content: space-between;
      transition: all 0.18s ease; font-family: Georgia, 'Songti SC', serif;
    }
    .dsh-ph-menu-item:hover {
      color: #fff; background: rgba(225, 207, 170, 0.08); border-color: rgba(225, 207, 170, 0.15);
    }
    .dsh-ph-menu-item.active {
      background: linear-gradient(90deg, rgba(197, 164, 104, 0.22) 0%, rgba(197, 164, 104, 0.05) 100%);
      border-color: rgba(238, 210, 153, 0.45); color: #eed299; font-weight: 700;
      box-shadow: inset 3px 0 0 #eed299;
    }
    .dsh-ph-badge {
      font-size: 10px; padding: 2px 7px; border-radius: 10px;
      background: rgba(225, 207, 170, 0.12); color: #b5c1dd;
    }
    .dsh-ph-menu-item.active .dsh-ph-badge {
      background: #c5a468; color: #07102b; font-weight: 700;
    }

    /* 左侧底部档案概览统计 */
    .dsh-ph-aside-stats {
      margin-top: auto; flex-shrink: 0; padding: 18px 14px; border-radius: 10px;
      background: rgba(14, 28, 70, 0.5); border: 1px solid rgba(225, 207, 170, 0.15);
    }
    .dsh-ph-aside-stat-row {
      display: flex; justify-content: space-between; font-size: 12px; color: #9ab0da;
      margin-bottom: 6px; font-family: Georgia, serif;
    }
    .dsh-ph-aside-stat-row:last-child { margin-bottom: 0; }
    .dsh-ph-aside-stat-val { font-weight: 700; color: #eed299; }

    /* 右侧卷轴展示主体 (The Exhibition Gallery) */
    .dsh-ph-content {
      flex: 1; min-width: 0; overflow-y: auto; padding: 30px 42px 60px;
      display: flex; flex-direction: column;
    }
    .dsh-ph-content-header {
      display: flex; align-items: center; justify-content: space-between;
      margin-bottom: 28px; gap: 20px;
    }
    .dsh-ph-view-title {
      font-family: Georgia, 'Times New Roman', 'Songti SC', serif;
      font-size: 22px; font-weight: 700; color: #fffdf8; letter-spacing: 0.04em;
    }
    .dsh-ph-search-bar {
      position: relative; width: 280px;
    }
    .dsh-ph-search-input {
      width: 100%; padding: 8px 14px 8px 34px; border-radius: 6px;
      border: 1px solid rgba(225, 207, 170, 0.25); background: rgba(9, 19, 51, 0.7);
      color: #f8f6f0; font-size: 13px; outline: none; transition: all 0.2s;
    }
    .dsh-ph-search-input:focus {
      border-color: #eed299; background: rgba(14, 28, 70, 0.95);
      box-shadow: 0 0 14px rgba(225, 191, 124, 0.3);
    }
    .dsh-ph-search-icon {
      position: absolute; left: 11px; top: 50%; transform: translateY(-50%);
      color: #eed299; font-size: 13px; opacity: 0.75; pointer-events: none;
    }

    /* ─── 古典典藏卡片网格 ─── */
    .dsh-ph-grid {
      display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: 24px;
    }
    .dsh-ph-card {
      background:
        linear-gradient(135deg, rgba(20, 40, 95, 0.45) 0%, rgba(9, 20, 52, 0.6) 100%);
      border: 1px solid rgba(225, 207, 170, 0.22);
      border-radius: 12px; padding: 24px; cursor: pointer;
      display: flex; flex-direction: column; justify-content: space-between; position: relative;
      backdrop-filter: blur(10px);
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.3), inset 0 0 0 1px rgba(255, 255, 255, 0.04);
      transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1);
    }
    /* 卡片四角微型金饰印记 */
    .dsh-ph-card::before {
      content: '⚜'; position: absolute; top: 8px; right: 10px;
      font-size: 10px; color: rgba(225, 207, 170, 0.25); pointer-events: none;
      transition: all 0.2s;
    }
    .dsh-ph-card:hover {
      transform: translateY(-5px);
      background: linear-gradient(135deg, rgba(28, 54, 125, 0.65) 0%, rgba(13, 28, 72, 0.8) 100%);
      border-color: rgba(238, 210, 153, 0.7);
      box-shadow: 0 16px 40px rgba(2, 6, 20, 0.65), 0 0 18px rgba(225, 191, 124, 0.25);
    }
    .dsh-ph-card:hover::before { color: #eed299; }

    .dsh-ph-card-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; margin-bottom: 12px; }
    .dsh-ph-card-id {
      font-family: Georgia, serif; font-size: 11px; font-weight: 700;
      color: #eed299; letter-spacing: 0.1em;
    }
    .dsh-ph-seal-tag {
      font-size: 11px; font-weight: 600; padding: 3px 10px; border-radius: 4px;
      display: inline-flex; align-items: center; gap: 5px;
      font-family: Georgia, 'Songti SC', serif;
    }

    .dsh-ph-card-title {
      font-family: Georgia, 'Times New Roman', 'Songti SC', 'Source Han Serif SC', serif;
      font-size: 18px; font-weight: 700; color: #fffdf8; line-height: 1.4; margin-top: 4px;
    }
    .dsh-ph-card-desc {
      font-size: 13px; color: #9ab0da; line-height: 1.6; margin: 8px 0 20px;
      display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
      min-height: 42px; font-family: -apple-system, sans-serif;
    }

    /* 沉金质感流光进度 */
    .dsh-ph-progress-box { margin-top: auto; }
    .dsh-ph-progress-info {
      display: flex; justify-content: space-between; font-size: 11px; color: #9ab0da;
      margin-bottom: 6px; font-family: Georgia, serif;
    }
    .dsh-ph-track {
      height: 6px; border-radius: 3px; background: rgba(5, 12, 34, 0.8);
      border: 1px solid rgba(225, 207, 170, 0.2); overflow: hidden; position: relative;
    }
    .dsh-ph-fill {
      height: 100%; border-radius: 2px;
      background: linear-gradient(90deg, #855f20 0%, #c5a468 50%, #fff4d1 100%);
      box-shadow: 0 0 10px rgba(238, 210, 153, 0.7);
      transition: width 0.35s ease;
    }
    .dsh-ph-card-foot {
      display: flex; align-items: center; justify-content: space-between;
      margin-top: 14px; padding-top: 12px; border-top: 1px solid rgba(225, 207, 170, 0.12);
      font-size: 11px; color: #788eb5;
    }
    .dsh-ph-ws-chips { display: flex; gap: 5px; flex-wrap: wrap; }
    .dsh-ph-ws-chip-sm {
      padding: 2px 7px; border-radius: 4px;
      background: rgba(225, 207, 170, 0.08); border: 1px solid rgba(225, 207, 170, 0.18);
      color: #eed299; font-size: 10px; max-width: 120px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    }

    /* ─── 项目典藏卷轴详情 (Archival Scroll Dossier) ─── */
    .dsh-ph-dossier { max-width: 900px; margin: 0 auto; width: 100%; }
    .dsh-ph-dossier-panel {
      background:
        radial-gradient(ellipse at 50% 0%, rgba(28, 54, 125, 0.4) 0%, transparent 70%),
        linear-gradient(180deg, rgba(14, 28, 70, 0.85) 0%, rgba(8, 18, 48, 0.95) 100%);
      border: 1px solid rgba(225, 207, 170, 0.35);
      border-radius: 14px; padding: 36px 40px; backdrop-filter: blur(16px);
      box-shadow: 0 14px 44px rgba(0, 0, 0, 0.5), inset 0 0 0 1px rgba(255, 255, 255, 0.05);
      position: relative;
    }
    .dsh-ph-dossier-head {
      display: flex; justify-content: space-between; align-items: flex-start; gap: 20px;
      padding-bottom: 24px; border-bottom: 1px solid rgba(225, 207, 170, 0.2); margin-bottom: 26px;
    }
    .dsh-ph-dossier-title-edit {
      font-family: Georgia, 'Times New Roman', 'Songti SC', 'Source Han Serif SC', serif;
      font-size: 24px; font-weight: 700; color: #fffdf8; background: transparent;
      border: 1px solid transparent; border-radius: 6px; padding: 4px 8px; margin: -4px -8px; width: 100%;
      outline: none; transition: all 0.2s;
    }
    .dsh-ph-dossier-title-edit:focus {
      background: rgba(9, 18, 48, 0.9); border-color: #eed299;
      box-shadow: 0 0 12px rgba(225, 207, 170, 0.3);
    }
    .dsh-ph-meta-line { font-size: 12px; color: #8a9fc4; margin-top: 6px; }

    .dsh-ph-form-grid {
      display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-bottom: 24px;
    }
    .dsh-ph-field-lbl {
      font-size: 12px; font-weight: 700; color: #eed299; margin-bottom: 7px; display: block;
      font-family: Georgia, serif; letter-spacing: 0.04em;
    }
    .dsh-ph-control {
      width: 100%; padding: 10px 14px; border-radius: 6px;
      border: 1px solid rgba(225, 207, 170, 0.28);
      background: rgba(8, 18, 48, 0.8); color: #f8f6f0; font-size: 13px; outline: none;
      transition: all 0.18s;
    }
    .dsh-ph-control:focus {
      border-color: #eed299; background: rgba(12, 25, 66, 0.95);
      box-shadow: 0 0 12px rgba(225, 207, 170, 0.3);
    }
    .dsh-ph-textarea { min-height: 90px; resize: vertical; line-height: 1.6; }

    /* 滑块与刻度 */
    .dsh-ph-range-row { display: flex; align-items: center; gap: 14px; }
    .dsh-ph-range {
      flex: 1; -webkit-appearance: none; appearance: none; height: 6px; border-radius: 3px;
      background: rgba(4, 10, 30, 0.85); border: 1px solid rgba(225, 207, 170, 0.25);
      outline: none; cursor: pointer;
    }
    .dsh-ph-range::-webkit-slider-thumb {
      -webkit-appearance: none; appearance: none; width: 18px; height: 18px; border-radius: 50%;
      background: radial-gradient(circle at 35% 35%, #fffdf8, #c5a468);
      cursor: pointer; box-shadow: 0 0 12px rgba(238, 210, 153, 0.85);
      border: 2px solid #fff; transition: transform 0.1s;
    }
    .dsh-ph-range::-webkit-slider-thumb:hover { transform: scale(1.15); }
    .dsh-ph-range-val {
      font-size: 16px; font-weight: 700; color: #eed299; width: 46px; text-align: right;
      font-family: Georgia, serif;
    }

    .dsh-ph-shortcuts { display: flex; gap: 6px; margin-top: 8px; }
    .dsh-ph-sc-btn {
      padding: 3px 8px; font-size: 11px; border-radius: 4px;
      border: 1px solid rgba(225, 207, 170, 0.2);
      background: rgba(225, 207, 170, 0.06); color: #9ab0da; cursor: pointer;
      font-family: Georgia, serif;
    }
    .dsh-ph-sc-btn:hover {
      background: rgba(197, 164, 104, 0.25); color: #eed299; border-color: #eed299;
    }

    /* 工作区多选药丸 */
    .dsh-ph-ws-wrap { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; }
    .dsh-ph-ws-pill {
      padding: 6px 13px; border-radius: 6px; border: 1px solid rgba(225, 207, 170, 0.22);
      background: rgba(8, 18, 48, 0.65); color: #9ab0da; font-size: 12px; cursor: pointer;
      display: inline-flex; align-items: center; gap: 6px; transition: all 0.18s;
    }
    .dsh-ph-ws-pill:hover { border-color: rgba(225, 207, 170, 0.45); color: #fff; }
    .dsh-ph-ws-pill.checked {
      background: rgba(197, 164, 104, 0.25); border-color: #eed299; color: #fff5d7; font-weight: 700;
      box-shadow: 0 0 12px rgba(197, 164, 104, 0.3);
    }

    /* 进展印记时间线 (The Chronology) */
    .dsh-ph-timeline-box { margin-top: 36px; }
    .dsh-ph-timeline-title {
      font-family: Georgia, 'Times New Roman', 'Songti SC', serif;
      font-size: 16px; font-weight: 700; color: #eed299; margin-bottom: 18px;
      display: flex; align-items: center; justify-content: space-between;
    }
    .dsh-ph-composer { display: flex; gap: 10px; margin-bottom: 24px; }

    .dsh-ph-stream {
      position: relative; padding-left: 24px; display: flex; flex-direction: column; gap: 16px;
    }
    .dsh-ph-stream::before {
      content: ''; position: absolute; left: 8px; top: 6px; bottom: 6px; width: 2px;
      background: linear-gradient(180deg, rgba(238, 210, 153, 0.5), rgba(225, 207, 170, 0.05));
    }
    .dsh-ph-entry {
      position: relative; background: rgba(9, 20, 52, 0.6);
      border: 1px solid rgba(225, 207, 170, 0.16);
      border-radius: 8px; padding: 15px 18px; transition: all 0.18s;
    }
    .dsh-ph-entry:hover {
      background: rgba(15, 32, 78, 0.85); border-color: rgba(225, 207, 170, 0.4);
    }
    .dsh-ph-node-dot {
      position: absolute; left: -21px; top: 18px; width: 10px; height: 10px; border-radius: 50%;
      background: #eed299; border: 2px solid #060e24; box-shadow: 0 0 0 2px rgba(225, 207, 170, 0.4);
    }
    .dsh-ph-node-dot.auto {
      background: #7ee7c9; box-shadow: 0 0 0 2px rgba(126, 231, 201, 0.4);
    }
    .dsh-ph-entry-head {
      display: flex; justify-content: space-between; font-size: 11px; color: #788eb5; margin-bottom: 5px;
    }
    .dsh-ph-entry-source {
      color: #eed299; font-weight: 600; display: inline-flex; align-items: center; gap: 5px;
      font-family: Georgia, serif;
    }
    .dsh-ph-entry-text { font-size: 13px; color: #f8f6f0; line-height: 1.65; word-break: break-word; }

    /* ─── 沉金火漆 Modal 弹窗 ─── */
    .dsh-ph-modal-mask {
      position: fixed; inset: 0; z-index: 100000; background: rgba(2, 6, 20, 0.8);
      backdrop-filter: blur(10px); display: flex; align-items: center; justify-content: center;
      padding: 20px; opacity: 0; animation: dshPhFadeIn 0.2s forwards;
    }
    .dsh-ph-modal-card {
      width: 100%; max-width: 490px;
      background:
        radial-gradient(ellipse at 50% 0%, rgba(30, 56, 126, 0.5) 0%, transparent 80%),
        linear-gradient(180deg, #0e1e48 0%, #060e24 100%);
      border: 1px solid rgba(225, 207, 170, 0.45);
      border-radius: 14px; padding: 28px 32px;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.8), 0 0 24px rgba(225, 191, 124, 0.3);
      transform: scale(0.96); animation: dshPhPopIn 0.2s forwards;
    }
    @keyframes dshPhFadeIn { to { opacity: 1; } }
    @keyframes dshPhPopIn { to { transform: scale(1); } }
    .dsh-ph-modal-title {
      font-family: Georgia, 'Times New Roman', 'Songti SC', serif;
      font-size: 19px; font-weight: 700; color: #eed299; margin-bottom: 20px; letter-spacing: 0.04em;
    }
    .dsh-ph-modal-foot { display: flex; justify-content: flex-end; gap: 12px; margin-top: 24px; }

    /* ─── 典藏 Toast 浮层 ─── */
    .dsh-ph-toast {
      position: fixed; bottom: 36px; left: 50%; transform: translateX(-50%) translateY(20px);
      padding: 11px 24px; border-radius: 8px;
      background: rgba(10, 22, 58, 0.96);
      border: 1px solid rgba(225, 207, 170, 0.6);
      color: #fff4d1; font-size: 13px; font-weight: 600; font-family: Georgia, serif;
      box-shadow: 0 12px 34px rgba(0, 0, 0, 0.7), 0 0 16px rgba(225, 191, 124, 0.35);
      z-index: 100001; opacity: 0; pointer-events: none;
      transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1); backdrop-filter: blur(14px);
      display: flex; align-items: center; gap: 10px;
    }
    .dsh-ph-toast.show { opacity: 1; transform: translateX(-50%) translateY(0); }

    /* 空状态 */
    .dsh-ph-empty { text-align: center; padding: 90px 20px; color: #788eb5; }
    .dsh-ph-empty-icon { font-size: 52px; margin-bottom: 14px; opacity: 0.85; }
    .dsh-ph-empty-text { font-size: 16px; color: #eed299; font-weight: 700; font-family: Georgia, serif; }

    /* ═══ 典藏计量司（用量分析页面 — 融入金鱼娘·皇家档案馆宫廷美学）═══ */
    .dsh-ph-ua { min-width: 0; max-width: 100%; font: 13px/1.55 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #f8f6f0; }
    .dsh-ph-ua .dsh-ua-toolbar {
      display: flex; gap: 10px; align-items: center; flex-wrap: wrap; margin-bottom: 18px; color: #eed299;
      font-family: Georgia, 'Songti SC', serif;
    }
    .dsh-ph-ua select, .dsh-ph-ua input {
      background: rgba(9, 19, 51, 0.8); border: 1px solid rgba(225, 207, 170, 0.28);
      color: #f8f6f0; border-radius: 6px; padding: 7px 11px; max-width: 100%; outline: none;
      transition: all 0.18s ease; font-family: -apple-system, sans-serif;
    }
    .dsh-ph-ua select:focus, .dsh-ph-ua input:focus {
      border-color: #eed299; background: rgba(14, 28, 70, 0.95); box-shadow: 0 0 12px rgba(225, 191, 124, 0.25);
    }
    .dsh-ph-ua .dsh-ua-btn {
      border: 1px solid rgba(225, 207, 170, 0.35); background: rgba(18, 35, 78, 0.7);
      color: #f8f6f0; border-radius: 6px; padding: 7px 14px; cursor: pointer;
      font-family: Georgia, 'Songti SC', serif; font-weight: 600; font-size: 12px;
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.25), inset 0 1px 0 rgba(255, 255, 255, 0.1);
      transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .dsh-ph-ua .dsh-ua-btn:hover {
      background: rgba(30, 56, 126, 0.85); border-color: rgba(238, 210, 153, 0.8); color: #fff;
      transform: translateY(-1px); box-shadow: 0 4px 14px rgba(225, 191, 124, 0.25);
    }
    .dsh-ph-ua .dsh-ua-btn:active { transform: translateY(0); }

    /* KPI 典藏指标晶石卡片 */
    .dsh-ph-ua .dsh-ua-kpis {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 10px; margin-bottom: 18px;
    }
    .dsh-ph-ua .dsh-ua-card {
      background: linear-gradient(135deg, rgba(20, 40, 95, 0.5) 0%, rgba(9, 20, 52, 0.65) 100%);
      border: 1px solid rgba(225, 207, 170, 0.22); border-radius: 10px; padding: 12px 14px;
      min-width: 0; overflow: hidden; backdrop-filter: blur(10px);
      box-shadow: 0 4px 16px rgba(0, 0, 0, 0.25), inset 0 0 0 1px rgba(255, 255, 255, 0.04);
      position: relative; transition: all 0.2s ease;
    }
    .dsh-ph-ua .dsh-ua-card:hover {
      border-color: rgba(238, 210, 153, 0.6); transform: translateY(-2px);
      box-shadow: 0 8px 24px rgba(2, 6, 20, 0.5), 0 0 12px rgba(225, 191, 124, 0.2);
    }
    .dsh-ph-ua .dsh-ua-card b {
      font-size: 19px; display: block; color: #eed299; font-weight: 700;
      font-family: Georgia, 'Times New Roman', serif; letter-spacing: 0.02em;
      text-shadow: 0 0 10px rgba(238, 210, 153, 0.3);
    }
    .dsh-ph-ua .dsh-ua-card span { color: #9ab0da; font-size: 11px; font-weight: 500; font-family: Georgia, 'Songti SC', serif; }

    /* 沉浸式典藏分析面板 */
    .dsh-ph-ua .dsh-ua-panel {
      background: linear-gradient(180deg, rgba(14, 28, 70, 0.7) 0%, rgba(8, 18, 48, 0.85) 100%);
      border: 1px solid rgba(225, 207, 170, 0.25); border-radius: 12px; margin: 16px 0;
      overflow: hidden; min-width: 0; backdrop-filter: blur(12px);
      box-shadow: 0 8px 26px rgba(0, 0, 0, 0.35);
    }
    .dsh-ph-ua .dsh-ua-panel h3 {
      font-size: 14px; font-weight: 700; margin: 0; padding: 13px 18px;
      border-bottom: 1px solid rgba(225, 207, 170, 0.18); color: #fffdf8;
      font-family: Georgia, 'Songti SC', serif; letter-spacing: 0.04em;
      background: linear-gradient(90deg, rgba(197, 164, 104, 0.12) 0%, transparent 100%);
      display: flex; align-items: center; gap: 8px;
    }
    .dsh-ph-ua .dsh-ua-panel-body { padding: 16px 18px; overflow-x: auto; }

    /* ── Git 仓库板块 ── */
    .dsh-ph-repo-list { display: flex; flex-direction: column; gap: 10px; }
    .dsh-ph-repo {
      display: flex; align-items: center; gap: 14px; padding: 12px 16px;
      background: rgba(14, 28, 70, 0.55); border: 1px solid rgba(225, 207, 170, 0.18);
      border-radius: 9px;
    }
    .dsh-ph-repo.pinned { border-color: rgba(238, 210, 153, 0.6); background: rgba(197, 164, 104, 0.14); }
    .dsh-ph-repo-name {
      font-size: 13px; font-weight: 700; color: #fffdf8; font-family: Georgia, 'Songti SC', serif;
      display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
    }
    .dsh-ph-repo-branch { font-size: 11px; font-weight: 600; color: #9ab0da; }
    .dsh-ph-repo-dirty { font-size: 11px; font-weight: 600; color: #eed299; }
    .dsh-ph-repo-clean { font-size: 11px; font-weight: 600; color: #7ee7c9; }
    .dsh-ph-repo-meta {
      font-size: 12px; color: #b5c1dd; margin-top: 5px;
      overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    }
    .dsh-ph-repo-path { font-size: 10px; color: #6f7c99; margin-top: 3px; font-family: ui-monospace, monospace; }
    .dsh-ph-repo-pin {
      flex: none; padding: 6px 12px; border-radius: 7px; cursor: pointer; font-size: 11px; font-weight: 600;
      color: #b5c1dd; background: rgba(9, 19, 51, 0.6); border: 1px solid rgba(225, 207, 170, 0.25);
      font-family: Georgia, 'Songti SC', serif; transition: all .18s ease;
    }
    .dsh-ph-repo-pin:hover { color: #eed299; border-color: rgba(238, 210, 153, 0.6); }
    .dsh-ph-repo-empty {
      padding: 16px 18px; border-radius: 9px; border: 1px dashed rgba(238, 210, 153, 0.4);
      background: rgba(14, 28, 70, 0.4);
    }
    .dsh-ph-repo-empty code {
      font-family: ui-monospace, monospace; font-size: 11px;
      background: rgba(9, 19, 51, 0.8); padding: 1px 5px; border-radius: 4px; color: #eed299;
    }
    .dsh-ph-repo-adder { display: flex; gap: 8px; margin-top: 10px; }
    .dsh-ph-repo-adder input { flex: 1; }

    /* ── 时间线分栏筛选 ── */
    .dsh-ph-tl-filters { display: flex; gap: 6px; flex-wrap: wrap; }
    .dsh-ph-tl-chip {
      padding: 4px 11px; border-radius: 20px; cursor: pointer; font-size: 11px; font-weight: 600;
      color: #9ab0da; background: rgba(9, 19, 51, 0.55); border: 1px solid rgba(225, 207, 170, 0.2);
      font-family: Georgia, 'Songti SC', serif; transition: all .18s ease;
    }
    .dsh-ph-tl-chip:hover { color: #eed299; }
    .dsh-ph-tl-chip.on { color: #07102b; background: #c5a468; border-color: #eed299; }

    /* ── Git 提交条目 ── */
    .dsh-ph-node-dot.git { background: #7ee7c9; box-shadow: 0 0 8px rgba(126, 231, 201, 0.7); }
    .dsh-ph-git-hash {
      font-family: ui-monospace, monospace; font-size: 11px; color: #07102b;
      background: #c5a468; padding: 1px 7px; border-radius: 4px; font-weight: 700;
    }
    .dsh-ph-git-stat {
      display: flex; gap: 12px; align-items: center; flex-wrap: wrap;
      margin-top: 7px; font-size: 11px; color: #9ab0da; font-family: ui-monospace, monospace;
    }
    .dsh-ph-git-stat .add { color: #7ee7c9; }
    .dsh-ph-git-stat .del { color: #fca5a5; }
    .dsh-ph-git-more {
      background: none; border: none; cursor: pointer; padding: 0;
      color: #eed299; font-size: 11px; text-decoration: underline; font-family: Georgia, serif;
    }
    .dsh-ph-git-files {
      margin-top: 8px; padding: 9px 12px; border-radius: 7px;
      background: rgba(5, 12, 34, 0.55); border: 1px solid rgba(225, 207, 170, 0.12);
      font-family: ui-monospace, monospace; font-size: 11px; color: #b5c1dd; line-height: 1.75;
      max-height: 220px; overflow: auto;
    }

    /* 鎏金流光柱状图 */
    .dsh-ph-ua .dsh-ua-chart {
      height: 155px; display: flex; align-items: end; gap: 4px; padding: 10px 4px 28px; min-width: 0;
      background: rgba(5, 12, 34, 0.4); border-radius: 8px; border: 1px solid rgba(225, 207, 170, 0.1);
    }
    .dsh-ph-ua .dsh-ua-bar {
      min-width: 6px; flex: 1;
      background: linear-gradient(180deg, #eed299 0%, #c5a468 45%, #7a5316 100%);
      border-radius: 3px 3px 0 0; position: relative;
      box-shadow: 0 0 8px rgba(238, 210, 153, 0.4);
      transition: opacity 0.15s, transform 0.15s;
    }
    .dsh-ph-ua .dsh-ua-bar:hover {
      transform: scaleY(1.05); filter: brightness(1.2);
    }
    .dsh-ph-ua .dsh-ua-bar i {
      position: absolute; bottom: -22px; left: 50%; transform: translateX(-50%);
      font-style: normal; font-size: 9px; color: #9ab0da; white-space: nowrap;
      font-family: Georgia, serif;
    }

    /* 图表顶部读数条 */
    .dsh-ph-ua .dsh-ua-readout {
      display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap;
      margin-bottom: 10px; font-family: Georgia, 'Songti SC', serif;
    }
    .dsh-ph-ua .dsh-ua-readout b {
      font-size: 19px; color: #eed299; letter-spacing: 0.02em;
      font-family: ui-monospace, monospace;
    }
    .dsh-ph-ua .dsh-ua-readout span { font-size: 12px; color: #9ab0da; }

    /* 热力图标题栏 */
    .dsh-ph-ua .dsh-ua-chart-head {
      display: flex; align-items: baseline; justify-content: space-between; gap: 12px;
      flex-wrap: wrap; margin-bottom: 10px; font-size: 12px; color: #b5c1dd;
      font-family: Georgia, 'Songti SC', serif;
    }
    .dsh-ph-ua .dsh-ua-chart-head b { color: #eed299; }

    /* 热力图图例 */
    .dsh-ph-ua .dsh-ua-legend {
      display: flex; align-items: center; gap: 12px; flex-wrap: wrap;
      margin-top: 12px; font-size: 11px; color: #b5c1dd; font-family: Georgia, 'Songti SC', serif;
    }
    .dsh-ph-ua .dsh-ua-legend-item { display: inline-flex; align-items: center; gap: 5px; }
    .dsh-ph-ua .dsh-ua-legend i {
      display: inline-block; width: 12px; height: 12px; border-radius: 2px; flex: none;
    }

    /* 定价表单：时效与联动提示 */
    .dsh-ph-ua .dsh-ua-editing {
      padding: 10px 14px; border-radius: 8px; margin-bottom: 14px;
      font-size: 12px; line-height: 1.7; color: #b5c1dd;
      background: rgba(197, 164, 104, 0.12); border: 1px solid rgba(238, 210, 153, 0.35);
      font-family: Georgia, 'Songti SC', serif;
    }
    .dsh-ph-ua .dsh-ua-editing b { color: #eed299; }
    .dsh-ph-ua .dsh-ua-hints { margin: 10px 0 16px; display: flex; flex-direction: column; gap: 4px; }
    .dsh-ph-ua .dsh-ua-hint {
      font-size: 11px; color: #8a9fc4; line-height: 1.7;
      font-family: Georgia, 'Songti SC', serif;
    }
    .dsh-ph-ua .dsh-ua-validity {
      margin-top: 18px; padding: 14px 16px; border-radius: 9px;
      background: rgba(9, 19, 51, 0.45); border: 1px solid rgba(225, 207, 170, 0.18);
    }
    .dsh-ph-ua .dsh-ua-validity-title {
      font-size: 12px; font-weight: 700; color: #eed299; margin-bottom: 12px;
      font-family: Georgia, 'Songti SC', serif;
    }
    .dsh-ph-ua .dsh-ua-validity-title .dsh-ua-muted { font-weight: normal; margin-left: 8px; }
    .dsh-ph-ua .dsh-ua-windows { margin-top: 14px; display: flex; flex-direction: column; gap: 8px; align-items: flex-start; }
    .dsh-ph-ua .dsh-ua-window-row { display: flex; align-items: center; gap: 8px; font-size: 12px; color: #b5c1dd; }
    .dsh-ph-ua .dsh-ua-window-row input { width: 130px; }
    .dsh-ph-ua .dsh-ua-table td button { margin-left: 6px; }
    .dsh-ph-ua .dsh-ua-table td:first-child { white-space: pre-line; }

    /* 翡翠与金沙热力图 */
    .dsh-ph-ua .dsh-ua-heat {
      display: grid; grid-template-columns: repeat(53, minmax(8px, 1fr)); grid-auto-flow: column;
      grid-template-rows: repeat(7, 12px); gap: 3px; min-width: 540px; padding: 4px;
    }
    .dsh-ph-ua .dsh-ua-cell {
      border-radius: 2px; background: rgba(14, 28, 70, 0.6); min-width: 8px;
      border: 1px solid rgba(225, 207, 170, 0.08); transition: transform 0.1s;
    }
    .dsh-ph-ua .dsh-ua-cell:hover { transform: scale(1.25); z-index: 2; }
    .dsh-ph-ua .dsh-ua-cell[data-v="1"] { background: #1c4b5e; border-color: rgba(126, 231, 201, 0.3); }
    .dsh-ph-ua .dsh-ua-cell[data-v="2"] { background: #267c69; border-color: rgba(126, 231, 201, 0.5); }
    .dsh-ph-ua .dsh-ua-cell[data-v="3"] { background: #3ab789; box-shadow: 0 0 4px rgba(126, 231, 201, 0.5); }
    .dsh-ph-ua .dsh-ua-cell[data-v="4"] { background: #eed299; box-shadow: 0 0 6px rgba(238, 210, 153, 0.8); }

    /* 古典典藏表格 */
    .dsh-ph-ua .dsh-ua-table { width: 100%; border-collapse: collapse; font-size: 12px; }
    .dsh-ph-ua .dsh-ua-table th, .dsh-ph-ua .dsh-ua-table td {
      padding: 9px 12px; text-align: right; border-bottom: 1px solid rgba(225, 207, 170, 0.12);
      white-space: nowrap; font-family: Georgia, 'Songti SC', serif;
    }
    .dsh-ph-ua .dsh-ua-table tr:hover td { background: rgba(225, 207, 170, 0.06); color: #fff; }
    .dsh-ph-ua .dsh-ua-table th:first-child, .dsh-ph-ua .dsh-ua-table td:first-child { text-align: left; }
    .dsh-ph-ua .dsh-ua-table th {
      color: #eed299; font-weight: 700; font-size: 11px; letter-spacing: 0.05em;
      border-bottom: 1px solid rgba(225, 207, 170, 0.25); background: rgba(9, 19, 51, 0.5);
    }
    .dsh-ph-ua .dsh-ua-table th[data-sortable] { cursor: pointer; user-select: none; }
    .dsh-ph-ua .dsh-ua-table th[data-sortable]:hover { color: #fff; }

    /* 树形节点 */
    .dsh-ph-ua .dsh-ua-tree { border-left: 1px solid rgba(225, 207, 170, 0.3); margin: 6px 0 0 14px; }
    .dsh-ph-ua .dsh-ua-node { padding: 8px 12px; border-bottom: 1px solid rgba(225, 207, 170, 0.1); }
    .dsh-ph-ua .dsh-ua-node strong { cursor: pointer; color: #eed299; font-family: Georgia, serif; }
    .dsh-ph-ua .dsh-ua-node strong:hover { color: #fff; text-decoration: underline; }
    .dsh-ph-ua .dsh-ua-node small { color: #9ab0da; margin-left: 10px; }

    /* 表单与交互 */
    .dsh-ph-ua .dsh-ua-form { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
    .dsh-ph-ua .dsh-ua-field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
    .dsh-ph-ua .dsh-ua-field label { font-size: 11px; font-weight: 700; color: #eed299; font-family: Georgia, serif; }
    .dsh-ph-ua .dsh-ua-field.full { grid-column: 1 / -1; }
    .dsh-ph-ua .dsh-ua-actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 16px; }
    .dsh-ph-ua .dsh-ua-muted { color: #9ab0da; font-size: 12px; }
    @media (max-width: 900px) { .dsh-ph-ua .dsh-ua-form { grid-template-columns: 1fr; } }

    /* 左栏计量司分栏与其下的动作按钮 */
    .dsh-ph-aside-divider {
      margin: 14px 0 10px; border-top: 1px solid rgba(225, 207, 170, 0.18);
    }
    .dsh-ph-aside-actions { display: flex; gap: 8px; margin-top: 10px; }
    .dsh-ph-aside-actions button {
      flex: 1; padding: 7px 8px; border-radius: 7px; cursor: pointer;
      font-size: 11px; font-weight: 600; font-family: Georgia, 'Songti SC', serif;
      color: #b5c1dd; background: rgba(14, 28, 70, 0.55);
      border: 1px solid rgba(225, 207, 170, 0.22); transition: all 0.18s ease;
    }
    .dsh-ph-aside-actions button:hover { color: #eed299; border-color: rgba(238, 210, 153, 0.5); background: rgba(197, 164, 104, 0.16); }
    .dsh-ph-aside-actions button:disabled { opacity: 0.55; cursor: default; }
  `,document.head.appendChild(t)}function a(e,t=`⚜️`){let n=document.createElement(`div`);n.className=`dsh-ph-toast`,n.innerHTML=`<span>${t}</span> <span>${e}</span>`,document.body.appendChild(n),requestAnimationFrame(()=>n.classList.add(`show`)),setTimeout(()=>{n.classList.remove(`show`),setTimeout(()=>n.remove(),300)},2200)}let o=`/usage-analytics`;async function s(e,t){let n=await fetch(o+e,{...t,headers:{"content-type":`application/json`,...t?.headers||{}}}),r=await n.json().catch(()=>({}));if(!n.ok||r?.ok===!1)throw Error(r?.error?.message||`计量司接口请求失败`);return r.data}let c=(e,t=0)=>Number(e||0).toLocaleString(void 0,{maximumFractionDigits:t}),l=(e,t=`USD`)=>`${t} ${Number(e||0).toFixed(4)}`,u=e=>`调用 ${c(e?.calls)} · Token ${c(e?.totalTokens)} · 成本 ${l(e?.cost)}`;function d(e){let t=document.createElement(`button`);return t.className=`dsh-ua-btn`,t.textContent=e,t}function f(e){let t=document.createElement(`section`);t.className=`dsh-ua-panel`;let n=document.createElement(`h3`);n.textContent=e,t.appendChild(n);let r=document.createElement(`div`);return r.className=`dsh-ua-panel-body`,t.appendChild(r),{section:t,body:r}}function p(e,t,n=!1){let r=document.createElement(`div`);r.className=`dsh-ua-field`+(n?` full`:``);let i=document.createElement(`label`);return i.textContent=e,r.append(i,t),r}function m(e,t){e.textContent=``;let n=[[`调用次数`,c(t.calls)],[`总 Token`,c(t.totalTokens)],[`输入`,c(t.inputTokens)],[`输出`,c(t.outputTokens)],[`缓存读取`,c(t.cacheReadTokens)],[`缓存写入`,c(t.cacheWriteTokens)],[`推理`,c(t.reasoningTokens)],[`估算费用`,l(t.cost)],[`错误率`,(Number(t.errorRate||0)*100).toFixed(2)+`%`],[`平均速度`,t.avgTokensPerSec==null?`—`:c(t.avgTokensPerSec,2)+` t/s`],[`峰值上下文`,c(t.contextPeakTokens)],[`平均 TTFT`,t.avgTtftMs==null?`—`:c(t.avgTtftMs)+` ms`]];for(let[t,r]of n){let n=document.createElement(`div`);n.className=`dsh-ua-card`;let i=document.createElement(`b`);i.textContent=r;let a=document.createElement(`span`);a.textContent=t,n.append(i,a),e.appendChild(n)}}function h(e,t,n,r){e.textContent=``;let i=[[`工作区总览`,t||[],`workspace`],[`供应商总览`,n||[],`vendor`]];for(let[t,n,r]of i){let i=document.createElement(`div`);i.className=`dsh-ua-card`;let a=document.createElement(`span`);a.textContent=t,i.appendChild(a);for(let e of n.slice(0,4)){let t=document.createElement(`div`);t.style.cssText=`margin-top:5px;display:flex;justify-content:space-between;gap:8px`;let n=document.createElement(`span`);n.textContent=e[r]||`—`;let a=document.createElement(`b`);a.style.fontSize=`12px`,a.textContent=`${c(e.metrics.totalTokens)} · ${l(e.metrics.cost)}`,t.append(n,a),i.appendChild(t)}e.appendChild(i)}let a=document.createElement(`div`);a.className=`dsh-ua-card`;let o=document.createElement(`span`);o.textContent=`工作区内模型占比`,a.appendChild(o);let s=/* @__PURE__ */ new Map;for(let e of r||[]){let t=e.workspace||`—`;s.has(t)||s.set(t,[]),s.get(t).push(e)}for(let[e,t]of s){let n=t.reduce((e,t)=>e+Number(t.metrics.totalTokens||0),0),r=document.createElement(`div`);r.style.marginTop=`5px`,r.textContent=e+`: `,t.slice(0,4).forEach((e,t)=>{t&&r.append(` · `);let i=document.createElement(`span`),a=n?Number(e.metrics.totalTokens||0)/n*100:0;i.textContent=`${e.model} ${a.toFixed(1)}%`,r.appendChild(i)}),a.appendChild(r)}e.appendChild(a)}let g=[{key:`calls`,label:`调用次数`,kind:`count`},{key:`totalTokens`,label:`总 Token`,kind:`count`},{key:`inputTokens`,label:`输入 Token`,kind:`count`},{key:`outputTokens`,label:`输出 Token`,kind:`count`},{key:`cost`,label:`成本`,kind:`money`},{key:`errors`,label:`错误数`,kind:`count`},{key:`errorRate`,label:`错误率`,kind:`rate`}];function _(e){return g.find(t=>t.key===e)??g[0]}function v(e,t){let n=_(t);return n.kind===`money`?l(e):n.kind===`rate`?(e*100).toFixed(2)+`%`:c(e)}function y(t,n,r,i){t.textContent=``;let a=_(r),o=n.slice(-80),s=e=>Number(e?.metrics?.[r]||0),c=Math.max(1,...o.map(s)),l=Math.max(0,...o.map(s)),d=document.createElement(`div`);d.className=`dsh-ua-readout`;let f=()=>{d.innerHTML=`<b>${e(v(l,r))}</b><span>${e(a.label)}峰值 · 每根柱子 = 1 ${e(i)}</span>`};f(),t.appendChild(d);let p=document.createElement(`div`);p.className=`dsh-ua-chart`,o.forEach(t=>{let n=s(t),i=String(t.date||t.hour||``),o=document.createElement(`div`);o.className=`dsh-ua-bar`,o.style.height=`${Math.max(3,n/c*100)}%`,o.title=`${i} ${u(t.metrics)}`,o.addEventListener(`mouseenter`,()=>{d.innerHTML=`<b>${e(v(n,r))}</b><span>${e(a.label)} · ${e(i)}</span>`}),o.addEventListener(`mouseleave`,f);let l=document.createElement(`i`);l.textContent=i.slice(-5),o.appendChild(l),p.appendChild(o)}),t.appendChild(p)}function b(t,n,r){t.textContent=``;let i=_(r),a=new Map(n.map(e=>[e.date,e])),o=n.map(e=>Number(e.value||0)).filter(e=>e>0).sort((e,t)=>e-t),s=e=>o.length?o[Math.min(o.length-1,Math.floor(e*o.length))]:0,c=[s(.25),s(.5),s(.75)],l=e=>e<=0?0:e<=c[0]?1:e<=c[1]?2:e<=c[2]?3:4,d=document.createElement(`div`);d.className=`dsh-ua-chart-head`,d.innerHTML=`<span>色阶口径：<b>${e(i.label)}</b></span><span class="dsh-ua-muted">近一年，每格 1 天</span>`,t.appendChild(d);let f=document.createElement(`div`);f.className=`dsh-ua-heat`;for(let e=370;e>=0;e--){let t=(/* @__PURE__ */ new Date(Date.now()-e*864e5)).toISOString().slice(0,10),n=a.get(t),o=Number(n?.value||0),s=document.createElement(`div`);s.className=`dsh-ua-cell`,s.dataset.v=String(l(o)),s.title=o>0?`${t}\n${i.label}：${v(o,r)}\n${u(n?.metrics??{})}`:`${t}\n无记录`,f.appendChild(s)}t.appendChild(f);let p=document.createElement(`div`);p.className=`dsh-ua-legend`;let m=[[0,`无记录`]],h=0;c.forEach((e,t)=>{e<=h||(m.push([t+1,`≤ ${v(e,r)}`]),h=e)}),m.push([4,o.length?`> ${v(h,r)}（最高档）`:`无数据`]),p.innerHTML=`<span class="dsh-ua-muted">少</span>`+m.map(([t,n])=>`<span class="dsh-ua-legend-item"><i class="dsh-ua-cell" data-v="${t}"></i>${e(n)}</span>`).join(``)+`<span class="dsh-ua-muted">多</span>`,t.appendChild(p)}function x(e,t){let n=document.createElement(`div`);n.className=`dsh-ua-node`,n.style.marginLeft=`${Math.min(t,5)*12}px`;let r=document.createElement(`strong`);r.textContent=`${e.children?.length?`▸ `:`• `}${e.label}`;let i=document.createElement(`small`);i.textContent=u(e.metrics||{}),n.append(r,i);let a=null;return r.onclick=()=>{e.children?.length&&(a?(a.remove(),a=null,r.textContent=`▸ `+e.label):(a=document.createElement(`div`),a.className=`dsh-ua-tree`,e.children.forEach(e=>a.appendChild(x(e,t+1))),n.appendChild(a),r.textContent=`▾ `+e.label))},n}function S(e,t){if(e.textContent=``,!t?.length)e.textContent=`暂无数据`;else for(let n of t)e.appendChild(x(n,0))}let C=[{label:`供应商`,numeric:!1,cell:e=>e.vendor||`—`,sort:e=>String(e.vendor||``)},{label:`模型`,numeric:!1,cell:e=>e.model||`—`,sort:e=>String(e.model||``)},{label:`调用`,numeric:!0,cell:e=>c(e.metrics.calls),sort:e=>e.metrics?.calls},{label:`Token`,numeric:!0,cell:e=>c(e.metrics.totalTokens),sort:e=>e.metrics?.totalTokens},{label:`输入`,numeric:!0,cell:e=>c(e.metrics.inputTokens),sort:e=>e.metrics?.inputTokens},{label:`输出`,numeric:!0,cell:e=>c(e.metrics.outputTokens),sort:e=>e.metrics?.outputTokens},{label:`缓存`,numeric:!0,cell:e=>c(e.metrics.cacheReadTokens),sort:e=>e.metrics?.cacheReadTokens},{label:`推理`,numeric:!0,cell:e=>c(e.metrics.reasoningTokens),sort:e=>e.metrics?.reasoningTokens},{label:`成本`,numeric:!0,cell:e=>l(e.metrics.cost),sort:e=>e.metrics?.cost}],w=null;function T(e,t){e.textContent=``;let n=document.createElement(`table`);n.className=`dsh-ua-table`;let r=document.createElement(`tr`);C.forEach((n,i)=>{let a=document.createElement(`th`),o=w?.index===i;a.textContent=o?n.label+(w.dir>0?` ▲`:` ▼`):n.label,a.dataset.sortable=`1`,a.title=o?`再次点击反转，第三次恢复默认顺序`:`点击按此列排序`,a.addEventListener(`click`,()=>{w=o?w.dir===(n.numeric?-1:1)?{index:i,dir:n.numeric?1:-1}:null:{index:i,dir:n.numeric?-1:1},T(e,t)}),r.appendChild(a)}),n.appendChild(document.createElement(`thead`)).appendChild(r);let i=t||[];if(w){let e=C[w.index],t=w.dir;i=i.slice().sort((n,r)=>e.numeric?((Number(e.sort(n))||0)-(Number(e.sort(r))||0))*t:String(e.sort(n)).localeCompare(String(e.sort(r)),`zh-Hans-CN`)*t)}let a=document.createElement(`tbody`);i.forEach(e=>{let t=document.createElement(`tr`);C.forEach(n=>{let r=document.createElement(`td`);r.textContent=String(n.cell(e)),t.appendChild(r)}),a.appendChild(t)}),n.appendChild(a),e.appendChild(n)}function E(e){e.textContent=``;let t=document.createElement(`div`);t.className=`dsh-ua-toolbar`;let n=document.createElement(`select`);[[`7`,`7 天`],[`30`,`30 天`],[`90`,`90 天`],[`365`,`1 年`]].forEach(([e,t])=>n.appendChild(new Option(t,e)));let r=document.createElement(`select`);r.append(new Option(`按天`,`day`),new Option(`按小时`,`hour`));let i=document.createElement(`select`);g.forEach(e=>i.appendChild(new Option(e.label,e.key)));let a=document.createElement(`select`);g.filter(e=>e.kind!==`rate`).forEach(e=>a.appendChild(new Option(e.label,e.key)));let o=document.createElement(`span`);o.className=`dsh-ua-muted`,t.append(`范围 `,n,` 趋势粒度 `,r,` 趋势口径 `,i,` 热力口径 `,a,o),e.appendChild(t);let c=document.createElement(`div`);c.className=`dsh-ua-kpis`,e.appendChild(c);let l=document.createElement(`div`);l.className=`dsh-ua-kpis`,e.appendChild(l);let u=f(`趋势图（口径可切换，顶部显示数值）`);e.appendChild(u.section);let d=f(`活动热力图（色阶口径可切换，图例见下方）`);e.appendChild(d.section);let p=f(`层级总览：日期 → 工作区/项目 → 供应商 → 模型`);e.appendChild(p.section);let _=f(`供应商 / 模型汇总`);e.appendChild(_.section);let v=0;async function x(){let e=++v;o.textContent=`加载中…`;let t=/* @__PURE__ */ new Date,f=`?from=${(/* @__PURE__ */ new Date(Date.now()-Number(n.value)*864e5)).toISOString().slice(0,10)}&to=${t.toISOString().slice(0,10)}`,g=i.value,x=a.value,C=r.value;try{let[t,n,r,i]=await Promise.all([s(`/overview`+f+`&groupBy=vendor,model`),s(`/hierarchy`+f),s(`/timeseries`+f+`&bucket=`+C),s(`/heatmap`+f+`&metric=`+x)]);if(e!==v)return;m(c,t.totals),h(l,t.workspaceTotals,t.vendorTotals,t.workspaceModelTotals),y(u.body,r.rows,g,C===`hour`?`小时`:`天`),b(d.body,i.days,x),S(p.body,n.tree),T(_.body,t.rows),o.textContent=``}catch(t){if(e!==v)return;o.textContent=t?.message||String(t)}}n.onchange=x,r.onchange=x,i.onchange=x,a.onchange=x,x()}function D(e){let t=e.host?`${e.host}${e.inferred?` 推测`:``}`:e.configured?`未配置 baseURL`:`设置中已无此供应商`;return`${e.displayName}（${t}）· ${e.calls} 次调用`}let O=[[`inputPer1M`,`输入价格`,`每百万输入 Token`],[`outputPer1M`,`输出价格`,`每百万输出 Token`],[`cacheReadPer1M`,`缓存读取价格`,`每百万缓存读 Token`],[`cacheWritePer1M`,`缓存写入价格`,`每百万缓存写 Token`],[`reasoningPer1M`,`推理价格`,`每百万推理 Token`]];function k(e){let t=String(e.effectiveFrom||``).trim(),n=String(e.effectiveTo||``).trim(),r=Array.isArray(e.windows)?e.windows:[];return(t&&n?`${t} → ${n}`:t?`${t} 起`:n?`截至 ${n}`:`长期有效`)+(r.length?` · 每日 `+r.map(e=>`${e.from}-${e.to}`).join(`、`):` · 全天`)}async function A(t){t.textContent=``;let n=[],r=[];try{let[e,t]=await Promise.all([s(`/catalog`),s(`/pricing`)]);n=e.vendors??[],r=t??[]}catch(n){t.innerHTML=`<div class="dsh-ua-muted">读取定价与供应商目录失败：${e(n?.message||String(n))}</div>`;return}let i=null,o=f(`模型 / 供应商分项定价（每百万 Token）`);t.appendChild(o.section);let c=f(`现有定价表（${r.length} 条）`);t.appendChild(c.section);function l(){o.body.textContent=``;let r={vendor:i?.vendor??n[0]?.id??``,model:i?.model??`*`,matchType:i?.matchType??`exact`,label:i?.label??``,effectiveFrom:i?.effectiveFrom??``,effectiveTo:i?.effectiveTo??``,inputPer1M:i?.inputPer1M??``,outputPer1M:i?.outputPer1M??``,cacheReadPer1M:i?.cacheReadPer1M??``,cacheWritePer1M:i?.cacheWritePer1M??``,reasoningPer1M:i?.reasoningPer1M??``},c=Array.isArray(i?.windows)?i.windows.map(e=>({...e})):[],u=document.createElement(`div`);u.className=`dsh-ua-editing`,u.innerHTML=i?`正在修改：<b>${e(i.vendor)} / ${e(i.model)}</b>${i.label?`（${e(i.label)}）`:``} — 保存后原地更新，不会新增一条`:`新增一条定价。同一个模型可以建多条：分日期段、分每日峰谷时段，取用时按调用发生的时刻自动选价。`,o.body.appendChild(u);let f=document.createElement(`div`);f.className=`dsh-ua-form`;let m=document.createElement(`select`);n.length===0&&m.appendChild(new Option(`（尚无供应商记录）`,``)),n.forEach(e=>m.appendChild(new Option(D(e),e.id))),r.vendor&&!n.some(e=>e.id===r.vendor)&&m.appendChild(new Option(`${r.vendor}（历史条目）`,r.vendor)),m.value=r.vendor;let h=document.createElement(`div`);h.className=`dsh-ua-hint`;let g=document.createElement(`select`),_=document.createElement(`div`);_.className=`dsh-ua-hint`;let v=()=>{let e=n.find(e=>e.id===m.value);g.textContent=``,g.appendChild(new Option(`* 该供应商全部模型（兜底价）`,`*`)),(e?.models??[]).forEach(e=>{let t=e.calls>0?`${e.calls} 次`:`仅配置中`;g.appendChild(new Option(`${e.id}（${t}）`,e.id))}),r.model&&r.model!==`*`&&!(e?.models??[]).some(e=>e.id===r.model)&&g.appendChild(new Option(`${r.model}（历史条目）`,r.model)),g.value=r.model||`*`,h.textContent=e?(e.baseURL?`接口地址：${e.baseURL}${e.inferred?`（按供应商名推测，settings.yaml 里没写 baseURL）`:``}`:`这个供应商在 settings.yaml 里没有 baseURL`)+(e.apiKeyEnv?` · 密钥变量 ${e.apiKeyEnv}`:``):`该供应商已不在当前设置中，仅存在于历史事件里`,_.textContent=`${e?.models.length??0} 个模型可选（含配置中未调用过的）；选 * 表示该供应商未单独定价的模型都走这个价`};m.onchange=()=>{r.vendor=m.value,r.model=`*`,v()},g.onchange=()=>{r.model=g.value};let y=document.createElement(`select`);y.append(new Option(`精确匹配这个模型名`,`exact`),new Option(`按前缀匹配（同系列都算）`,`prefix`)),y.value=r.matchType,y.onchange=()=>{r.matchType=y.value};let b=document.createElement(`input`);b.placeholder=`如：谷时 / 峰时 / 涨价前`,b.value=r.label,b.oninput=()=>{r.label=b.value},f.appendChild(p(`供应商`,m)),f.appendChild(p(`模型`,g)),f.appendChild(p(`匹配方式`,y)),f.appendChild(p(`档位标签（可选）`,b)),o.body.appendChild(f);let x=document.createElement(`div`);x.className=`dsh-ua-hints`,x.append(h,_),o.body.appendChild(x);let S=document.createElement(`div`);S.className=`dsh-ua-form`,O.forEach(([e,t,n])=>{let i=document.createElement(`input`);i.type=`number`,i.step=`0.0001`,i.min=`0`,i.placeholder=n,i.value=r[e]===``?``:String(r[e]),i.oninput=()=>{r[e]=i.value},S.appendChild(p(t,i))}),o.body.appendChild(S);let C=document.createElement(`div`);C.className=`dsh-ua-validity`,C.innerHTML=`<div class="dsh-ua-validity-title">⏱ 生效时效 <span class="dsh-ua-muted">留空 = 长期有效、全天适用</span></div>`;let w=document.createElement(`div`);w.className=`dsh-ua-form`;let T=document.createElement(`input`);T.type=`date`,T.value=r.effectiveFrom,T.oninput=()=>{r.effectiveFrom=T.value};let E=document.createElement(`input`);E.type=`date`,E.value=r.effectiveTo,E.oninput=()=>{r.effectiveTo=E.value},w.appendChild(p(`生效起始日（含当天）`,T)),w.appendChild(p(`生效截止日（含当天）`,E)),C.appendChild(w);let k=document.createElement(`div`);k.className=`dsh-ua-windows`;let j=()=>{k.textContent=``;let e=document.createElement(`div`);e.className=`dsh-ua-hint`,e.textContent=c.length===0?`每日时段：未设置 = 全天都按这个价。峰谷计价请分别建两条（如谷时 00:30–08:30 一条、峰时 08:30–00:30 一条）。`:`每日时段（按调用发生的本地时刻判定，结束时间早于开始时间即视为跨零点）：`,k.appendChild(e),c.forEach((e,t)=>{let n=document.createElement(`div`);n.className=`dsh-ua-window-row`;let r=document.createElement(`input`);r.type=`time`,r.value=e.from,r.oninput=()=>{c[t].from=r.value};let i=document.createElement(`input`);i.type=`time`,i.value=e.to,i.oninput=()=>{c[t].to=i.value};let a=d(`移除`);a.onclick=()=>{c.splice(t,1),j()},n.append(r,document.createTextNode(` 至 `),i,a),k.appendChild(n)});let t=d(`＋ 添加时段`);t.onclick=()=>{c.push({from:`00:30`,to:`08:30`}),j()},k.appendChild(t)};j(),C.appendChild(k),o.body.appendChild(C);let M=document.createElement(`div`);if(M.className=`dsh-ua-actions`,i){let e=d(`取消修改`);e.onclick=()=>{i=null,l()},M.appendChild(e)}let N=d(i?`保存修改`:`新增定价`);N.onclick=async()=>{let e={vendor:m.value,model:g.value,matchType:y.value,label:r.label,effectiveFrom:r.effectiveFrom,effectiveTo:r.effectiveTo,windows:c.filter(e=>e.from&&e.to)};if(O.forEach(([t])=>{e[t]=Number(r[t]||0)}),!e.vendor)a(`请选择供应商`,`⚠️`);else try{i?(await s(`/pricing`,{method:`PUT`,body:JSON.stringify({...e,id:i.id})}),a(`定价已更新`,`💰`)):(await s(`/pricing`,{method:`POST`,body:JSON.stringify(e)}),a(`定价已新增`,`💰`)),A(t)}catch(e){a(e?.message||String(e),`⚠️`)}},M.appendChild(N),o.body.appendChild(M),v()}function u(){if(c.body.textContent=``,r.length===0){c.body.innerHTML=`<div class="dsh-ua-muted">还没有定价条目。没有价格时成本一律按 0 计。</div>`;return}let e=document.createElement(`table`);e.className=`dsh-ua-table`;let u=document.createElement(`tr`);[`供应商`,`模型`,`档位`,`生效时效`,`输入`,`输出`,`缓存读`,`缓存写`,`推理`,`操作`].forEach(e=>{let t=document.createElement(`th`);t.textContent=e,u.appendChild(t)}),e.appendChild(document.createElement(`thead`)).appendChild(u);let f=document.createElement(`tbody`);[...r].sort((e,t)=>String(e.vendor).localeCompare(String(t.vendor))||String(e.model).localeCompare(String(t.model))||String(e.effectiveFrom||``).localeCompare(String(t.effectiveFrom||``))).forEach(e=>{let r=n.find(t=>t.id===e.vendor),c=document.createElement(`tr`);[[e.vendor,r?.host?`${e.vendor}\n${r.host}`:String(e.vendor)],[e.model+(e.matchType===`prefix`?` *`:``),e.matchType===`prefix`?`前缀匹配`:`精确匹配`],[e.label||`—`,``],[k(e),``],[String(e.inputPer1M??``),``],[String(e.outputPer1M??``),``],[String(e.cacheReadPer1M??``),``],[String(e.cacheWritePer1M??``),``],[String(e.reasoningPer1M??``),``]].forEach(([e,t])=>{let n=document.createElement(`td`);n.textContent=e,t&&(n.title=t),c.appendChild(n)});let u=document.createElement(`td`);u.style.whiteSpace=`nowrap`;let p=d(`改`);p.onclick=()=>{i=e,l(),o.section.scrollIntoView({behavior:`smooth`,block:`start`})};let m=d(`复制为新档`);m.onclick=()=>{i={...e,id:void 0,label:e.label?e.label+` 副本`:``},l(),o.section.scrollIntoView({behavior:`smooth`,block:`start`})};let h=d(`删`);h.onclick=async()=>{try{await s(`/pricing`,{method:`DELETE`,body:JSON.stringify({id:e.id})}),A(t)}catch(e){a(e?.message||String(e),`⚠️`)}},u.append(p,m,h),c.appendChild(u),f.appendChild(c)}),e.appendChild(f),c.body.appendChild(e);let p=document.createElement(`div`);p.className=`dsh-ua-hint`,p.textContent=`同一模型有多条时：先挑在调用时刻生效的，再取最具体的一条（限时段 > 限日期 > 长期）。`,c.body.appendChild(p)}l(),u()}async function j(e){e.textContent=``;let t=f(`计量司自己的工作区 / 项目映射（与卷宗项目相互独立）`);e.appendChild(t.section);let n=f(`工作区 / 项目目录`);e.appendChild(n.section);try{let[r,i]=await Promise.all([s(`/projects`),s(`/workspaces`)]),o=document.createElement(`div`);o.className=`dsh-ua-form`;let c=document.createElement(`select`);c.appendChild(new Option(`选择工作区`,``)),(i||[]).forEach(e=>c.appendChild(new Option(`${e.title} · ${e.path}`,e.path)));let l=document.createElement(`input`);l.placeholder=`项目根路径`;let u=document.createElement(`input`);u.placeholder=`项目名称`,c.onchange=()=>{l.value||=c.value},o.append(p(`工作区`,c,!0),p(`项目根路径`,l,!0),p(`项目名称`,u,!0));let f=d(`保存映射`);f.onclick=async()=>{try{await s(`/projects`,{method:`POST`,body:JSON.stringify({workspacePath:c.value,rootPath:l.value,name:u.value})}),a(`项目映射已保存`,`🗂️`),j(e)}catch(e){a(e?.message||String(e),`⚠️`)}};let m=document.createElement(`div`);m.className=`dsh-ua-actions`,m.appendChild(f),t.body.append(o,m);let h=document.createElement(`table`);h.className=`dsh-ua-table`;let g=document.createElement(`tr`);[`名称`,`工作区`,`根路径`,`来源`,`操作`].forEach(e=>{let t=document.createElement(`th`);t.textContent=e,g.appendChild(t)}),h.appendChild(document.createElement(`thead`)).appendChild(g);let _=document.createElement(`tbody`);(r||[]).forEach(t=>{let n=document.createElement(`tr`);[t.name,t.workspacePath,t.rootPath,t.source].forEach(e=>{let t=document.createElement(`td`);t.textContent=String(e??``),n.appendChild(t)});let r=document.createElement(`td`);if(t.source===`user`){let n=d(`删`);n.onclick=async()=>{try{await s(`/projects`,{method:`DELETE`,body:JSON.stringify({id:t.id})}),j(e)}catch(e){a(e?.message||String(e),`⚠️`)}},r.appendChild(n)}n.appendChild(r),_.appendChild(n)}),h.appendChild(_),n.body.appendChild(h)}catch(e){t.body.textContent=`读取计量司数据失败：`+(e?.message||String(e))}}function M(i){let c=document.createElement(`div`);c.className=`dsh-ph-overlay`;let l={projects:[],unassigned:[],meta:{lastArchiveAt:null}},u=[],d=[],f=0,p=0,m=0,h=``,g=`all`,_=``,v=null,y=`all`,b=document.createElement(`div`);b.className=`dsh-ph-nav`,b.innerHTML=`
    <div class="dsh-ph-brand">
      <div class="dsh-ph-crest">⚜️</div>
      <div class="dsh-ph-title-box">
        <div class="dsh-ph-title">皇家项目档案馆</div>
        <div class="dsh-ph-subtitle">ROYAL ARCHIVES · 多工作区进度归整与典藏画廊</div>
      </div>
    </div>
    <div style="display:flex; align-items:center; gap:12px;">
      <select class="dsh-ph-btn" id="sel-machine" title="按设备筛选卷宗"><option value="">🌐 全部设备</option></select>
      <button class="dsh-ph-btn dsh-ph-btn-primary" id="btn-new"><span>＋</span> 签署立项</button>
      <button class="dsh-ph-btn" id="btn-archive"><span>↻</span> 同步最新进展</button>
      <button class="dsh-ph-btn dsh-ph-btn-icon dsh-ph-btn-close" id="btn-close" title="按 ESC 退出">✕</button>
    </div>
  `,c.appendChild(b);let x=document.createElement(`div`);x.className=`dsh-ph-layout`,c.appendChild(x);let S=document.createElement(`div`);S.className=`dsh-ph-aside`,x.appendChild(S);let C=document.createElement(`div`);C.className=`dsh-ph-content`,x.appendChild(C),b.querySelector(`#btn-close`)?.addEventListener(`click`,()=>i?.());let w=b.querySelector(`#btn-archive`);w?.addEventListener(`click`,async()=>{w.disabled=!0,w.innerHTML=`<span>⏳</span> 归档同步中…`;try{let e=await n(`/archive`,{});a(`同步完成：Git 提交 ${e.gitAdded??0} 条（${e.repos??0} 个仓库），会话 ${e.archived} 条，未归档 ${e.unassigned} 条`,`🎉`),await B()}catch(e){a(`同步失败: `+e.message,`⚠️`)}finally{w.disabled=!1,w.innerHTML=`<span>↻</span> 同步最新进展`}});let T=b.querySelector(`#sel-machine`);T.onchange=()=>{h=T.value,v=null,B()},b.querySelector(`#btn-new`)?.addEventListener(`click`,()=>D());function D(){let e=document.createElement(`div`);e.className=`dsh-ph-modal-mask`,e.innerHTML=`
      <div class="dsh-ph-modal-card">
        <div class="dsh-ph-modal-title">⚜️ 签署全新项目卷轴</div>
        <div style="margin-bottom: 16px;">
          <label class="dsh-ph-field-lbl">项目典藏名称 *</label>
          <input type="text" id="new-name" class="dsh-ph-control" placeholder="例如：金鱼娘工作流重构 / 知识库索引优化..." autofocus />
        </div>
        <div style="margin-bottom: 16px;">
          <label class="dsh-ph-field-lbl">初始印章状态</label>
          <select id="new-status" class="dsh-ph-control">
            <option value="idea">✨ 星芒·初生灵感 (构想)</option>
            <option value="active" selected>⚜️ 皇家·全力督办 (推进中)</option>
            <option value="paused">⏳ 沙漏·暂时封存 (搁置)</option>
            <option value="done">👑 桂冠·圆满陈列 (已完成)</option>
          </select>
        </div>
        <div style="margin-bottom: 16px;">
          <label class="dsh-ph-field-lbl">卷宗背景与规划目标</label>
          <textarea id="new-desc" class="dsh-ph-control dsh-ph-textarea" placeholder="记录这份卷宗的核心背景、里程碑与预期成效..."></textarea>
        </div>
        <div class="dsh-ph-modal-foot">
          <button class="dsh-ph-btn" id="modal-cancel">搁置</button>
          <button class="dsh-ph-btn dsh-ph-btn-primary" id="modal-submit">烫印立项</button>
        </div>
      </div>
    `,document.body.appendChild(e);let t=e.querySelector(`#new-name`),r=e.querySelector(`#new-status`),i=e.querySelector(`#new-desc`),o=()=>e.remove();e.querySelector(`#modal-cancel`)?.addEventListener(`click`,o),e.addEventListener(`click`,t=>{t.target===e&&o()}),e.querySelector(`#modal-submit`)?.addEventListener(`click`,async()=>{let e=t.value.trim();if(!e)t.focus();else try{let t=await n(`/project`,{name:e,status:r.value,description:i.value.trim()});o(),a(`项目「${t.project.name}」已烫印入库`,`⚜️`),v=t.project.id,await B()}catch(e){a(e.message,`⚠️`)}})}function O(e,t,n){let r=document.createElement(`div`);r.className=`dsh-ph-modal-mask`,r.innerHTML=`
      <div class="dsh-ph-modal-card" style="max-width: 400px;">
        <div class="dsh-ph-modal-title" style="color: #f87171;">⚠️ ${e}</div>
        <div style="font-size: 13px; color: #9ab0da; line-height: 1.6;">${t}</div>
        <div class="dsh-ph-modal-foot">
          <button class="dsh-ph-btn" id="conf-cancel">取消</button>
          <button class="dsh-ph-btn" id="conf-ok" style="background: #991b1b; border-color: #f87171; color: #fff;">确认销毁</button>
        </div>
      </div>
    `,document.body.appendChild(r),r.querySelector(`#conf-cancel`)?.addEventListener(`click`,()=>r.remove()),r.querySelector(`#conf-ok`)?.addEventListener(`click`,()=>{r.remove(),n()})}function k(){S.innerHTML=``;let e={total:l.projects.length,active:0,idea:0,done:0,paused:0};for(let t of l.projects)e[t.status]!==void 0&&e[t.status]++;S.innerHTML=`
      <div class="dsh-ph-aside-title">
        <span>档案卷宗目录</span>
        <span>${e.total} 卷</span>
      </div>
      <div class="dsh-ph-menu">
        <button class="dsh-ph-menu-item ${g===`all`&&!v?`active`:``}" data-tab="all">
          <span>📜 全部馆藏卷宗</span>
          <span class="dsh-ph-badge">${e.total}</span>
        </button>
        <button class="dsh-ph-menu-item ${g===`active`&&!v?`active`:``}" data-tab="active">
          <span>⚜️ 皇家全力督办</span>
          <span class="dsh-ph-badge">${e.active}</span>
        </button>
        <button class="dsh-ph-menu-item ${g===`idea`&&!v?`active`:``}" data-tab="idea">
          <span>✨ 初生灵感星芒</span>
          <span class="dsh-ph-badge">${e.idea}</span>
        </button>
        <button class="dsh-ph-menu-item ${g===`paused`&&!v?`active`:``}" data-tab="paused">
          <span>⏳ 暂时封存沙漏</span>
          <span class="dsh-ph-badge">${e.paused}</span>
        </button>
        <button class="dsh-ph-menu-item ${g===`done`&&!v?`active`:``}" data-tab="done">
          <span>👑 桂冠圆满陈列</span>
          <span class="dsh-ph-badge">${e.done}</span>
        </button>
        <button class="dsh-ph-menu-item ${g===`inbox`&&!v?`active`:``}" data-tab="inbox" style="margin-top: 10px; border-top: 1px solid rgba(225,207,170,0.12); padding-top: 12px;">
          <span>📥 未归档散轶篇章</span>
          <span class="dsh-ph-badge" style="background:#c5a468;color:#07102b;font-weight:700;">${l.unassigned.length}</span>
        </button>
      </div>

      <div class="dsh-ph-aside-divider"></div>
      <div class="dsh-ph-aside-title">
        <span>典藏计量司</span>
        <span>用量</span>
      </div>
      <div class="dsh-ph-menu">
        <button class="dsh-ph-menu-item ${g===`ua-overview`&&!v?`active`:``}" data-tab="ua-overview">
          <span>🔮 灵蕴总览·层级下钻</span>
        </button>
        <button class="dsh-ph-menu-item ${g===`ua-pricing`&&!v?`active`:``}" data-tab="ua-pricing">
          <span>🪙 司库金律·模型定价</span>
        </button>
        <button class="dsh-ph-menu-item ${g===`ua-projects`&&!v?`active`:``}" data-tab="ua-projects">
          <span>🏛️ 工坊司务·工作区消耗</span>
        </button>
      </div>
      <div class="dsh-ph-aside-actions">
        <button id="ua-rebuild" title="清空并重扫历史会话，重建计量司统计">↻ 重建</button>
        <button id="ua-csv" title="导出计量司明细 CSV">⭳ CSV</button>
      </div>

      <div class="dsh-ph-aside-stats">
        <div style="font-size:11px; font-weight:700; color:#eed299; margin-bottom:10px; letter-spacing:0.06em; font-family:Georgia,serif;">
          馆藏总督概况
        </div>
        <div class="dsh-ph-aside-stat-row">
          <span>活跃督办率</span>
          <span class="dsh-ph-aside-stat-val">${e.total?Math.round(e.active/e.total*100):0}%</span>
        </div>
        <div class="dsh-ph-aside-stat-row">
          <span>圆满达成数</span>
          <span class="dsh-ph-aside-stat-val">${e.done} 卷</span>
        </div>
        <div class="dsh-ph-aside-stat-row">
          <span>关联工作区</span>
          <span class="dsh-ph-aside-stat-val">${u.length} 个</span>
        </div>
      </div>
    `,S.querySelectorAll(`.dsh-ph-menu-item`).forEach(e=>{e.addEventListener(`click`,()=>{g=e.getAttribute(`data-tab`)||`all`,v=null,z()})});let t=S.querySelector(`#ua-rebuild`);t?.addEventListener(`click`,async()=>{let e=t.textContent;t.disabled=!0,t.textContent=`⏳ 重建中`;try{await s(`/rebuild`,{method:`POST`}),a(`计量司已开始重扫历史会话`,`📊`)}catch(e){a(`重建失败: `+(e?.message||e),`⚠️`)}finally{t.disabled=!1,t.textContent=e}}),S.querySelector(`#ua-csv`)?.addEventListener(`click`,()=>{let e=document.createElement(`a`);e.href=o+`/export.csv`,e.download=`dsh-usage-analytics.csv`,e.click()})}function M(){C.innerHTML=``;let e=l.projects.filter(e=>g===`all`||e.status===g);_&&(e=e.filter(e=>e.name.toLowerCase().includes(_)||e.description.toLowerCase().includes(_)));let t=document.createElement(`div`);t.className=`dsh-ph-content-header`,t.innerHTML=`
      <div class="dsh-ph-view-title">${{all:`全部馆藏卷宗`,active:`皇家全力督办中`,idea:`初生灵感星芒`,paused:`暂时封存沙漏`,done:`桂冠圆满陈列`}[g]||`卷宗列表`} (${e.length})</div>
      <div class="dsh-ph-search-bar">
        <span class="dsh-ph-search-icon">🔍</span>
        <input type="text" class="dsh-ph-search-input" placeholder="检索馆藏卷宗、描述..." value="${_}" />
      </div>
    `;let n=t.querySelector(`input`);n.oninput=()=>{_=n.value.trim().toLowerCase(),N()},C.appendChild(t);let r=document.createElement(`div`);r.id=`grid-body`,C.appendChild(r),N()}function N(){let n=C.querySelector(`#grid-body`);if(!n)return;n.innerHTML=``;let i=l.projects.filter(e=>g===`all`||e.status===g);if(_&&(i=i.filter(e=>e.name.toLowerCase().includes(_)||e.description.toLowerCase().includes(_))),i.length===0){n.innerHTML=`
        <div class="dsh-ph-empty">
          <div class="dsh-ph-empty-icon">📜</div>
          <div class="dsh-ph-empty-text">${_?`未觅得匹配的卷宗印记`:`此处尚无卷宗入库`}</div>
          <div style="margin-top: 16px;">
            <button class="dsh-ph-btn dsh-ph-btn-primary" id="btn-empty-new">＋ 签署第一份卷轴</button>
          </div>
        </div>
      `,n.querySelector(`#btn-empty-new`)?.addEventListener(`click`,D);return}let a=document.createElement(`div`);a.className=`dsh-ph-grid`;for(let n of i){let i=t[n.status]||t.idea,o=(n.machines??[]).map(e=>d.find(t=>t.id===e)?.title||e),s=document.createElement(`div`);s.className=`dsh-ph-card`,s.onclick=()=>{v=n.id,z()},s.innerHTML=`
        <div>
          <div class="dsh-ph-card-top">
            <span class="dsh-ph-card-id">${n.id}</span>
            <span class="dsh-ph-seal-tag" style="background:${i.bg}; color:${i.color}; border:1px solid ${i.border};">
              ${i.seal} ${i.label}
            </span>
          </div>
          <div class="dsh-ph-card-title">${n.name}</div>
          <div class="dsh-ph-card-desc">${n.description||`<span style="opacity:0.4;font-style:italic;">暂无详细背景记录</span>`}</div>
        </div>

        <div class="dsh-ph-progress-box">
          <div class="dsh-ph-progress-info">
            <span>督办达成度</span>
            <span style="font-weight:700; color:#eed299;">${n.progress}%</span>
          </div>
          <div class="dsh-ph-track">
            <div class="dsh-ph-fill" style="width: ${n.progress}%;"></div>
          </div>
          <div class="dsh-ph-card-foot">
            <div class="dsh-ph-ws-chips">
              ${o.length?o.map(t=>`<span class="dsh-ph-ws-chip-sm" title="${e(n.localPath||``)}">${n.origin===`device`?`🖥`:`🌿`} ${e(t)}</span>`).join(``):`<span style="color:#6f7c99;">未标注归属设备</span>`}
            </div>
            <span>${r(n.updatedAt)}</span>
          </div>
        </div>
      `,a.appendChild(s)}n.appendChild(a)}function P(){if(C.innerHTML=`
      <div class="dsh-ph-content-header">
        <div class="dsh-ph-view-title">散轶篇章整编箱 (${l.unassigned.length})</div>
      </div>
    `,l.unassigned.length===0){let e=document.createElement(`div`);e.className=`dsh-ph-empty`,e.innerHTML=`
        <div class="dsh-ph-empty-icon">👑</div>
        <div class="dsh-ph-empty-text">所有工坊产出皆已整编归档！</div>
        <div style="font-size:12px;color:#8a9fc4;margin-top:6px;">近期工作区会话均已对齐专属项目卷宗。</div>
      `,C.appendChild(e);return}let t=document.createElement(`div`);t.style.cssText=`display:flex; flex-direction:column; gap:14px;`;for(let i of[...l.unassigned].reverse()){let o=document.createElement(`div`);o.style.cssText=`
        background: rgba(14, 28, 70, 0.65); border: 1px solid rgba(225, 207, 170, 0.25);
        border-radius: 10px; padding: 20px 24px; display: flex; align-items: center;
        justify-content: space-between; gap: 16px; backdrop-filter: blur(10px);
      `,o.innerHTML=`
        <div>
          <div style="font-size:15px; font-weight:700; color:#fffdf8; font-family:Georgia,serif;">💬 ${e(i.title)}</div>
          <div style="font-size:12px; color:#8a9fc4; margin-top:6px; display:flex; gap:14px;">
            <span>📂 来源工作区：${e(i.workspace||`未知`)}</span>
            <span>⏱️ ${r(i.at)}</span>
            <span style="color:#6f7c99;">${e(i.sessionId)}</span>
          </div>
        </div>
        <div style="display:flex; gap:8px; align-items:center;">
          <select class="dsh-ph-control" style="min-width: 200px;">
            <option value="">＋ 归入专属项目卷宗…</option>
            ${l.projects.map(t=>`<option value="${e(t.id)}">${e(t.id)} · ${e(t.name)}</option>`).join(``)}
          </select>
          <button class="dsh-ph-btn" title="从整编箱移除，不归入任何卷宗">忽略</button>
        </div>
      `;let s=o.querySelector(`select`);s.onchange=async()=>{if(s.value){s.disabled=!0;try{let e=await n(`/unassigned/assign`,{id:s.value,sessionId:i.sessionId});a(e.gitAdded>0?`已归入卷宗，并拉入 ${e.gitAdded} 条 Git 提交`:`已归入卷宗`,`📥`),await B()}catch(e){s.disabled=!1,a(e.message,`⚠️`)}}};let c=o.querySelector(`button`);c.onclick=async()=>{try{await n(`/unassigned/dismiss`,{sessionId:i.sessionId}),a(`已从整编箱移除`,`🗑️`),await B()}catch(e){a(e.message,`⚠️`)}},t.appendChild(o)}C.appendChild(t)}function F(t){let n=document.createElement(`div`);n.className=`dsh-ph-entry`;let i=`${r(t.at)} · ${t.at.slice(0,16).replace(`T`,` `)}`;if(t.kind===`git-commit`&&t.commit){let r=t.commit,a=r.insertions-r.deletions;if(n.innerHTML=`
        <div class="dsh-ph-node-dot git"></div>
        <div class="dsh-ph-entry-head">
          <span class="dsh-ph-entry-source">
            <span class="dsh-ph-git-hash">${e(r.short)}</span>
            <span style="color:#eed299;">📦 ${e(r.repoName)}</span>
            ${r.branch?`<span style="color:#8a9fc4;">· ⑂ ${e(r.branch)}</span>`:``}
            ${r.author?`<span style="color:#8a9fc4;">· ${e(r.author)}</span>`:``}
          </span>
          <span>${i}</span>
        </div>
        <div class="dsh-ph-entry-text" style="font-weight:600;">${e(r.subject)}</div>
        <div class="dsh-ph-git-stat">
          <span>${r.files} 文件</span>
          <span class="add">+${r.insertions}</span>
          <span class="del">-${r.deletions}</span>
          <span style="color:${a>=0?`#7ee7c9`:`#fca5a5`};">净 ${a>=0?`+`:``}${a}</span>
          ${r.fileList&&r.fileList.length?`<button class="dsh-ph-git-more">展开改动文件</button>`:``}
        </div>
      `,r.fileList&&r.fileList.length){let t=document.createElement(`div`);t.className=`dsh-ph-git-files`,t.style.display=`none`,t.innerHTML=r.fileList.map(t=>`<div>${e(t)}</div>`).join(``)+(r.files>r.fileList.length?`<div style="color:#8a9fc4;">…另有 ${r.files-r.fileList.length} 个文件</div>`:``),n.appendChild(t);let i=n.querySelector(`.dsh-ph-git-more`);i.onclick=()=>{let e=t.style.display===`none`;t.style.display=e?`block`:`none`,i.textContent=e?`收起改动文件`:`展开改动文件`}}return n}let a=t.kind===`auto-archive`;return n.innerHTML=`
      <div class="dsh-ph-node-dot ${a?`auto`:``}"></div>
      <div class="dsh-ph-entry-head">
        <span class="dsh-ph-entry-source">
          ${a?`💬 会话归档`:`✍️ 手工记录`}
          ${t.source?`<span style="color:#8a9fc4;">· 📂 ${e(t.source)}</span>`:``}
        </span>
        <span>${i}</span>
      </div>
      <div class="dsh-ph-entry-text">${e(t.text)}</div>
    `,n}async function I(t,i){let o=[],s=[];try{let e=await n(`/project/repos?id=${encodeURIComponent(i.id)}`);o=e.repos??[],s=e.pinned??[]}catch(n){t.innerHTML=`<div style="font-size:12px;color:#fca5a5;">仓库勘查失败：${e(n.message)}</div>`;return}if(t.textContent=``,o.length===0){let e=document.createElement(`div`);e.className=`dsh-ph-repo-empty`,e.innerHTML=`
        <div style="font-size:13px;color:#eed299;font-weight:600;margin-bottom:6px;">未探测到 Git 仓库</div>
        <div style="font-size:12px;color:#8a9fc4;line-height:1.7;">
          此卷宗关联的工作区下没有 <code>.git</code> 目录，所以时间线里不会有任何提交记录。<br>
          要么把项目绑定到一个 Git 仓库所在的工作区，要么在下面直接指定仓库绝对路径。
        </div>
      `,t.appendChild(e)}else{let c=document.createElement(`div`);c.className=`dsh-ph-repo-list`;for(let t of o){let o=s.includes(t.path),l=document.createElement(`div`);l.className=`dsh-ph-repo`+(o?` pinned`:``),l.innerHTML=`
          <div style="min-width:0;flex:1;">
            <div class="dsh-ph-repo-name">
              📦 ${e(t.name)}
              <span class="dsh-ph-repo-branch">⑂ ${e(t.branch)}</span>
              ${t.dirty>0?`<span class="dsh-ph-repo-dirty">● ${t.dirty} 个文件未提交</span>`:`<span class="dsh-ph-repo-clean">✓ 工作区干净</span>`}
              ${t.ahead>0?`<span class="dsh-ph-repo-dirty">↑ ${t.ahead} 未推送</span>`:``}
            </div>
            <div class="dsh-ph-repo-meta">
              ${t.lastCommitAt?`最后提交 ${r(t.lastCommitAt)}：${e(t.lastSubject)}`:`尚无提交`}
            </div>
            <div class="dsh-ph-repo-path">${e(t.path)}</div>
          </div>
          <button class="dsh-ph-repo-pin">${o?`📌 已固定`:`固定此仓库`}</button>
        `;let u=l.querySelector(`.dsh-ph-repo-pin`);u.onclick=async()=>{let e=o?s.filter(e=>e!==t.path):[...s,t.path];try{await n(`/project/update`,{id:i.id,repos:e}),a(o?`已取消固定`:`已固定，同步只看这些仓库`,`📌`),await B()}catch(e){a(e.message,`⚠️`)}},c.appendChild(l)}if(t.appendChild(c),s.length>0){let e=document.createElement(`div`);e.style.cssText=`font-size:11px;color:#8a9fc4;margin-top:8px;`,e.textContent=`已固定 ${s.length} 个仓库——同步只抓这几个，取消全部固定则回到自动探测。`,t.appendChild(e)}}let c=document.createElement(`div`);c.className=`dsh-ph-repo-adder`,c.innerHTML=`
      <input type="text" class="dsh-ph-control" placeholder="手动指定仓库绝对路径，如 /Users/you/code/my-repo" />
      <button class="dsh-ph-btn">加入</button>
    `;let l=c.querySelector(`input`),u=c.querySelector(`button`),d=async()=>{let e=l.value.trim();if(e)try{await n(`/project/update`,{id:i.id,repos:[...s,e]}),a(`仓库已加入`,`📦`),await B()}catch(e){a(e.message,`⚠️`)}};u.onclick=d,l.onkeydown=e=>{e.key===`Enter`&&d()},t.appendChild(c)}function L(){let e=l.projects.find(e=>e.id===v);if(!e){v=null,z();return}C.innerHTML=``;let r=document.createElement(`div`);r.className=`dsh-ph-dossier`,r.innerHTML=`
      <div style="margin-bottom: 18px;">
        <button class="dsh-ph-btn" id="btn-back"><span>←</span> 返回卷宗陈列</button>
      </div>

      <div class="dsh-ph-dossier-panel">
        <div class="dsh-ph-dossier-head">
          <div style="flex: 1;">
            <div style="display:flex; align-items:center; gap:8px; margin-bottom:4px;">
              <span class="dsh-ph-card-id">${e.id}</span>
              <span style="font-size:12px; color:#8a9fc4;">· 始建于 ${e.createdAt.slice(0,10)}</span>
            </div>
            <input type="text" id="detail-name" class="dsh-ph-dossier-title-edit" value="${e.name}" />
          </div>
          <div>
            <button class="dsh-ph-btn" id="btn-del" style="color: #fca5a5; border-color: rgba(239, 68, 68, 0.45); background: rgba(180, 50, 50, 0.25);">
              <span>🗑️</span> 销毁卷宗
            </button>
          </div>
        </div>

        <div class="dsh-ph-form-grid">
          <div>
            <label class="dsh-ph-field-lbl">卷宗状态印记</label>
            <select id="detail-status" class="dsh-ph-control">
              ${Object.entries(t).map(([t,n])=>`
                <option value="${t}" ${t===e.status?`selected`:``}>${n.seal} ${n.title}</option>
              `).join(``)}
            </select>
          </div>

          <div>
            <label class="dsh-ph-field-lbl">督办达成度</label>
            <div class="dsh-ph-range-row">
              <input type="range" id="detail-progress" class="dsh-ph-range" min="0" max="100" value="${e.progress}" />
              <span class="dsh-ph-range-val" id="progress-val">${e.progress}%</span>
            </div>
            <div class="dsh-ph-shortcuts">
              <button class="dsh-ph-sc-btn" data-pct="0">0%</button>
              <button class="dsh-ph-sc-btn" data-pct="25">25%</button>
              <button class="dsh-ph-sc-btn" data-pct="50">50%</button>
              <button class="dsh-ph-sc-btn" data-pct="75">75%</button>
              <button class="dsh-ph-sc-btn" data-pct="100">100%</button>
            </div>
          </div>
        </div>

        <div style="margin-bottom: 24px;">
          <label class="dsh-ph-field-lbl">卷宗背景与纲领目标</label>
          <textarea id="detail-desc" class="dsh-ph-control dsh-ph-textarea" placeholder="填写项目目标、关键里程碑、待办备忘...">${e.description||``}</textarea>
        </div>

        <div style="margin-bottom: 30px;">
          <label class="dsh-ph-field-lbl">
            关联工坊工作区 <span style="font-weight:normal;color:#8a9fc4;">(每日同步引擎将抓取这些工作区的最新进展)</span>
          </label>
          <div class="dsh-ph-ws-wrap" id="ws-picker"></div>
        </div>

        <!-- 代码仓库：项目进展的事实来源 -->
        <div style="margin-bottom: 30px;">
          <label class="dsh-ph-field-lbl" style="display:flex; align-items:center; justify-content:space-between;">
            <span>📦 关联代码仓库 <span style="font-weight:normal;color:#8a9fc4;">(进展以这些仓库的提交为准)</span></span>
            <button class="dsh-ph-btn" id="btn-git-sync" style="padding:5px 12px;font-size:11px;"><span>⟳</span> 拉取新提交</button>
          </label>
          <div id="repo-box"><div style="font-size:12px;color:#8a9fc4;padding:10px 0;">正在勘查仓库…</div></div>
        </div>

        <!-- 进展印记时间线 -->
        <div class="dsh-ph-timeline-box">
          <div class="dsh-ph-timeline-title">
            <span>🕒 编年史·进展印记 (${e.log.length})</span>
            <span class="dsh-ph-tl-filters" id="tl-filters"></span>
          </div>

          <div class="dsh-ph-composer">
            <input type="text" id="new-log-text" class="dsh-ph-control" placeholder="书写一条新的进展印记，按 Enter 烫印保存..." />
            <button class="dsh-ph-btn dsh-ph-btn-primary" id="btn-add-log">烫印印记</button>
          </div>

          <div class="dsh-ph-stream" id="timeline-stream"></div>
        </div>
      </div>
    `,r.querySelector(`#btn-back`)?.addEventListener(`click`,()=>{v=null,z()}),r.querySelector(`#btn-del`)?.addEventListener(`click`,()=>{O(`销毁项目卷宗`,`确定彻底移除项目「${e.name}」吗？所有历史印记也将一并封存销毁。`,async()=>{try{await n(`/project/delete`,{id:e.id}),a(`卷宗已销毁`,`🗑️`),v=null,await B()}catch(e){a(e.message,`⚠️`)}})});let i=r.querySelector(`#detail-name`);i?.addEventListener(`change`,async()=>{let t=i.value.trim();t&&(await n(`/project/update`,{id:e.id,name:t}),a(`卷宗名称已更新`),await B())});let o=r.querySelector(`#detail-status`);o?.addEventListener(`change`,async()=>{await n(`/project/update`,{id:e.id,status:o.value}),a(`状态已切换为 ${t[o.value]?.label||o.value}`),await B()});let s=r.querySelector(`#detail-progress`),c=r.querySelector(`#progress-val`);s?.addEventListener(`input`,()=>{c.textContent=s.value+`%`}),s?.addEventListener(`change`,async()=>{await n(`/project/update`,{id:e.id,progress:Number(s.value)}),await B()}),r.querySelectorAll(`.dsh-ph-sc-btn`).forEach(t=>{t.addEventListener(`click`,async()=>{let r=Number(t.getAttribute(`data-pct`));s.value=String(r),c.textContent=r+`%`,await n(`/project/update`,{id:e.id,progress:r}),a(`进度设为 ${r}%`),await B()})});let d=r.querySelector(`#detail-desc`);d?.addEventListener(`change`,async()=>{await n(`/project/update`,{id:e.id,description:d.value}),a(`卷宗描述已保存`),await B()});let f=r.querySelector(`#ws-picker`);if(u.length===0)f.innerHTML=`<span style="font-size:12px;color:#8a9fc4;">暂无可绑定的活跃工作区</span>`;else for(let t of u){let r=(e.workspaces??[]).includes(t.id),i=document.createElement(`div`);i.className=`dsh-ph-ws-pill ${r?`checked`:``}`,i.innerHTML=`<span>${r?`✓`:`＋`}</span> <span>${t.title}</span>`,i.title=t.path,i.onclick=async()=>{let i=e.workspaces??[],o=r?i.filter(e=>e!==t.id):[...i,t.id];await n(`/project/update`,{id:e.id,workspaces:o}),a(r?`已解绑 ${t.title}`:`已关联 ${t.title}`),await B()},f.appendChild(i)}let p=r.querySelector(`#new-log-text`),m=r.querySelector(`#btn-add-log`),h=async()=>{let t=p.value.trim();if(t)try{await n(`/project/log`,{id:e.id,text:t}),p.value=``,a(`进展印记已烫印入库`,`⚜️`),await B()}catch(e){a(e.message,`⚠️`)}};m?.addEventListener(`click`,h),p?.addEventListener(`keydown`,e=>{e.key===`Enter`&&h()}),I(r.querySelector(`#repo-box`),e);let g=r.querySelector(`#btn-git-sync`);g?.addEventListener(`click`,async()=>{g.disabled=!0;let t=g.innerHTML;g.innerHTML=`<span>⏳</span> 拉取中…`;try{let t=await n(`/project/sync`,{id:e.id,full:!0});a(t.repos===0?`未找到关联仓库，无提交可拉`:`拉入 ${t.added} 条新提交（扫描 ${t.repos} 个仓库）`,t.added?`📦`:`ℹ️`),await B()}catch(e){a(e.message,`⚠️`)}finally{g.disabled=!1,g.innerHTML=t}});let _=r.querySelector(`#timeline-stream`),b=r.querySelector(`#tl-filters`),x={all:e.log.length,git:e.log.filter(e=>e.kind===`git-commit`).length,session:e.log.filter(e=>e.kind===`auto-archive`).length,manual:e.log.filter(e=>e.kind===`manual`).length},S=[[`all`,`全部`,x.all],[`git`,`📦 Git 提交`,x.git],[`session`,`💬 会话`,x.session],[`manual`,`✍️ 手工`,x.manual]];for(let[e,t,n]of S){let r=document.createElement(`button`);r.className=`dsh-ph-tl-chip`+(y===e?` on`:``),r.textContent=`${t} ${n}`,r.onclick=()=>{y=e,z()},b.appendChild(r)}let w=e=>e.kind===`git-commit`?`git`:e.kind===`auto-archive`?`session`:`manual`,T=e.log.filter(e=>y===`all`||w(e)===y);if(T.length===0)_.innerHTML=`
        <div style="padding: 28px 0; font-size:13px; color:#8a9fc4; text-align:center; font-family:Georgia,serif;">
          ${e.log.length===0?`尚无编年印记。绑定含 .git 的工作区后点「拉取新提交」，或手工记上一笔。`:`此分栏下暂无印记。`}
        </div>
      `;else for(let e of[...T].sort((e,t)=>Date.parse(t.at)-Date.parse(e.at)))_.appendChild(F(e));C.appendChild(r)}function R(){C.innerHTML=``;let e={"ua-overview":`🔮 典藏计量司 · 灵蕴总览与层级下钻`,"ua-pricing":`🪙 典藏计量司 · 司库金律与模型定价`,"ua-projects":`🏛️ 典藏计量司 · 工坊司务与工作区消耗`},t=document.createElement(`div`);t.className=`dsh-ph-content-header`,t.innerHTML=`<div class="dsh-ph-view-title">${e[g]||`典藏计量司`}</div>`,C.appendChild(t);let n=document.createElement(`div`);n.className=`dsh-ph-ua`,C.appendChild(n),g===`ua-pricing`?A(n):g===`ua-projects`?j(n):E(n)}function z(){k(),v?L():g.startsWith(`ua-`)?R():g===`inbox`?P():M()}async function B(){try{let e=h?`/state?machine=${encodeURIComponent(h)}`:`/state`,[t,r]=await Promise.all([n(e),n(`/workspaces`)]);l={projects:t.projects??[],unassigned:t.unassigned??[],meta:t.meta??{lastArchiveAt:null}},u=r.workspaces??[],d=t.machines??[],f=Number(t.unmachinedCount??0),p=Number(t.allCount??0),m=Number(t.onDeviceCount??0);let i=e=>e>0?` ${e}`:``;T.innerHTML=``,f>0&&T.appendChild(new Option(`🗃 全部项目${i(p)}`,`__all__`)),T.appendChild(new Option(`🌐 全部设备${i(m)}`,``));for(let e of d)T.appendChild(new Option(`💻 ${e.title||e.id}`,e.id));f>0&&T.appendChild(new Option(`🌿 服务端 Git · 未归机 ${f}`,`__unmachined__`));let a=h===``||(h===`__unmachined__`||h===`__all__`)&&f>0||d.some(e=>e.id===h);T.value=a?h:h=``,z()}catch(e){C.innerHTML=`
        <div class="dsh-ph-empty">
          <div class="dsh-ph-empty-icon">⚠️</div>
          <div class="dsh-ph-empty-text">加载项目卷宗失败: ${e?.message||e}</div>
        </div>
      `}}return C.innerHTML=`
    <div class="dsh-ph-empty">
      <div class="dsh-ph-empty-icon">⚜️</div>
      <div class="dsh-ph-empty-text">正在展开皇家档案馆卷轴...</div>
    </div>
  `,B(),c}async function N(){try{let e=await fetch(`/api/auth/me`);if(!e.ok)return null;let t=await e.json().catch(()=>null);return t?.ok?String(t.username):null}catch{return null}}function P(e){i(),document.body.innerHTML=``;let t=document.createElement(`div`);t.style.cssText=`
    position: fixed; inset: 0; z-index: 9999; display: flex; align-items: center; justify-content: center;
    background:
      radial-gradient(1200px 600px at 20% -10%, rgba(38, 64, 138, 0.55), transparent 60%),
      radial-gradient(900px 500px at 110% 110%, rgba(64, 46, 22, 0.45), transparent 55%),
      linear-gradient(160deg, #070d20 0%, #0a1230 55%, #081026 100%);
    font-family: Georgia, 'Times New Roman', 'Songti SC', serif;
  `,t.innerHTML=`
    <div style="
      width: min(380px, calc(100vw - 48px)); padding: 40px 38px 32px; border-radius: 16px;
      background: rgba(12, 22, 52, 0.82); border: 1px solid rgba(225, 207, 170, 0.28);
      box-shadow: 0 24px 80px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.08);
      backdrop-filter: blur(14px); color: #f8f6f0; text-align: center;
    ">
      <div style="font-size: 40px; margin-bottom: 10px;">⚜️</div>
      <div style="font-size: 22px; font-weight: 700; letter-spacing: 0.08em; color: #eed299;">皇家项目档案馆</div>
      <div style="font-size: 11px; letter-spacing: 0.22em; color: #8a9fc4; margin: 6px 0 26px;">ROYAL ARCHIVES · GUARDED ENTRANCE</div>
      <input id="li-user" type="text" placeholder="持馆人名号" autocomplete="username"
        style="width:100%; box-sizing:border-box; margin-bottom:12px; padding:11px 14px; border-radius:8px;
        border:1px solid rgba(225,207,170,0.3); background:rgba(7,13,32,0.6); color:#f8f6f0; font-size:14px; outline:none;" />
      <input id="li-pass" type="password" placeholder="进门暗语" autocomplete="current-password"
        style="width:100%; box-sizing:border-box; margin-bottom:6px; padding:11px 14px; border-radius:8px;
        border:1px solid rgba(225,207,170,0.3); background:rgba(7,13,32,0.6); color:#f8f6f0; font-size:14px; outline:none;" />
      <div id="li-err" style="min-height:18px; font-size:12px; color:#fca5a5; margin-bottom:8px;"></div>
      <button id="li-go" style="width:100%; padding:12px; border-radius:8px; cursor:pointer; font-size:14px; font-weight:700;
        letter-spacing:0.12em; color:#07102b; background:linear-gradient(135deg, #e7c987, #d3ae6e);
        border:1px solid rgba(225,207,170,0.6); font-family:inherit;">推门而入</button>
      <div style="margin-top:18px; font-size:11px; color:#6f7c99; letter-spacing:0.05em;">
        连续失败过多将被暂时锁门外
      </div>
    </div>
  `,document.body.appendChild(t);let n=t.querySelector(`#li-user`),r=t.querySelector(`#li-pass`),a=t.querySelector(`#li-err`),o=t.querySelector(`#li-go`),s=async()=>{let i=n.value.trim(),s=r.value;if(!i||!s)a.textContent=`请填写名号与暗语`;else{o.disabled=!0,o.textContent=`验证中…`;try{let n=await fetch(`/api/auth/login`,{method:`POST`,headers:{"content-type":`application/json`},body:JSON.stringify({username:i,password:s})}),r=await n.json().catch(()=>({}));if(n.ok&&r?.ok){t.remove(),e();return}a.textContent=String(r?.error||`登录失败`)}catch{a.textContent=`网络异常，请重试`}o.disabled=!1,o.textContent=`推门而入`}};o.onclick=()=>void s(),r.onkeydown=e=>{e.key===`Enter`&&s()},n.onkeydown=e=>{e.key===`Enter`&&r.focus()},n.focus()}function F(){i(),document.getElementById(`boot`)?.remove();let e=M();document.body.appendChild(e),requestAnimationFrame(()=>e.classList.add(`open`))}async function I(){await N()?F():P(()=>F())}I()})();