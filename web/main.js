(function(){function e(e){return String(e??``).replace(/[&<>"']/g,e=>({"&":`&amp;`,"<":`&lt;`,">":`&gt;`,'"':`&quot;`,"'":`&#39;`})[e])}let t={idea:{label:`构想`,seal:`✨`,title:`星芒·初生灵感`,color:`#93a7d8`,bg:`rgba(147, 167, 216, 0.12)`,border:`rgba(147, 167, 216, 0.35)`},active:{label:`进行`,seal:`⚜️`,title:`皇家·全力督办`,color:`#eed299`,bg:`rgba(238, 210, 153, 0.16)`,border:`rgba(211, 180, 119, 0.65)`},paused:{label:`静止`,seal:`⏳`,title:`沙漏·暂时封存`,color:`#e2a85e`,bg:`rgba(226, 168, 94, 0.14)`,border:`rgba(226, 168, 94, 0.45)`},done:{label:`达成`,seal:`👑`,title:`桂冠·圆满陈列`,color:`#7ee7c9`,bg:`rgba(126, 231, 201, 0.14)`,border:`rgba(126, 231, 201, 0.45)`}},n={gitee:{label:`Gitee`,color:`#8fd3ff`,bg:`rgba(80, 160, 220, 0.16)`},github:{label:`GitHub`,color:`#d6dde8`,bg:`rgba(200, 210, 225, 0.12)`}};function r(e){let t=n[e];return t?`<span style="display:inline-block;padding:1px 7px;border-radius:99px;font-size:10px;font-weight:700;letter-spacing:.04em;color:${t.color};background:${t.bg};border:1px solid ${t.color}33;vertical-align:1px;">${t.label}</span>`:``}async function i(e,t){let n=await fetch(`/api`+e,t===void 0?{method:`GET`}:{method:`POST`,headers:{"content-type":`application/json`},body:JSON.stringify(t)});if(n.status===401)throw location.reload(),Error(`登录已过期，正在返回登录`);let r=await n.json().catch(()=>({}));if(!r.ok)throw Error(r.error||`请求失败`);return r}function a(e){let t=Date.now()-new Date(e).getTime(),n=Math.floor(t/1e3);if(n<60)return`片刻前`;let r=Math.floor(n/60);if(r<60)return`${r} 分钟前`;let i=Math.floor(r/60);if(i<24)return`${i} 小时前`;let a=Math.floor(i/24);return a<30?`${a} 天前`:e.slice(0,10)}function o(){let e=`dsh-project-hub-royal-archive-styles`;if(document.getElementById(e))return;let t=document.createElement(`style`);t.id=e,t.textContent=`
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
  `,document.head.appendChild(t)}function s(e,t=`⚜️`){let n=document.createElement(`div`);n.className=`dsh-ph-toast`,n.innerHTML=`<span>${t}</span> <span>${e}</span>`,document.body.appendChild(n),requestAnimationFrame(()=>n.classList.add(`show`)),setTimeout(()=>{n.classList.remove(`show`),setTimeout(()=>n.remove(),300)},2200)}function c(n){let o=document.createElement(`div`);o.className=`dsh-ph-overlay`;let c={projects:[],meta:{lastSyncAt:null}},l={},u=`all`,d=``,f=null,p=`all`,m=document.createElement(`div`);m.className=`dsh-ph-nav`,m.innerHTML=`
    <div class="dsh-ph-brand">
      <div class="dsh-ph-crest">⚜️</div>
      <div class="dsh-ph-title-box">
        <div class="dsh-ph-title">皇家项目档案馆</div>
        <div class="dsh-ph-subtitle">ROYAL ARCHIVES · 以 Git 提交为准绳的卷宗编年</div>
      </div>
    </div>
    <div style="display:flex; align-items:center; gap:12px;">
      <button class="dsh-ph-btn dsh-ph-btn-primary" id="btn-new"><span>＋</span> 签署立项</button>
      <button class="dsh-ph-btn" id="btn-sync"><span>↻</span> 同步全部提交</button>
      <button class="dsh-ph-btn" id="btn-logout" title="退出登录"><span>👤</span> 退出</button>
      ${n?`<button class="dsh-ph-btn dsh-ph-btn-icon dsh-ph-btn-close" id="btn-close" title="按 ESC 退出">✕</button>`:``}
    </div>
  `,o.appendChild(m);let h=document.createElement(`div`);h.className=`dsh-ph-layout`,o.appendChild(h);let g=document.createElement(`div`);g.className=`dsh-ph-aside`,h.appendChild(g);let _=document.createElement(`div`);_.className=`dsh-ph-content`,h.appendChild(_),m.querySelector(`#btn-close`)?.addEventListener(`click`,()=>n?.()),m.querySelector(`#btn-logout`)?.addEventListener(`click`,async()=>{try{await i(`/auth/logout`,{})}catch{}location.reload()});let v=m.querySelector(`#btn-sync`);v?.addEventListener(`click`,async()=>{v.disabled=!0,v.innerHTML=`<span>⏳</span> 同步中…`;try{let e=await i(`/sync`,{}),t=(e.imported??[]).length;s(t>0?`同步完成：自动立项 ${t} 个项目，新增 ${e.added??0} 条提交`:`同步完成：新增 ${e.added??0} 条提交`,(e.added??0)>0||t>0?`📦`:`ℹ️`),await k()}catch(e){s(`同步失败: `+e.message,`⚠️`)}finally{v.disabled=!1,v.innerHTML=`<span>↻</span> 同步全部提交`}}),m.querySelector(`#btn-new`)?.addEventListener(`click`,()=>y());function y(){let e=document.createElement(`div`);e.className=`dsh-ph-modal-mask`,e.innerHTML=`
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
        <div style="font-size:12px;color:#8a9fc4;line-height:1.7;margin-bottom:8px;">
          立项后进入详情页绑定仓库：纯闭源项目绑 Gitee 私有仓库；有开源部分的项目 Gitee + GitHub 各绑一个，镜像提交自动合并。
        </div>
        <div class="dsh-ph-modal-foot">
          <button class="dsh-ph-btn" id="modal-cancel">搁置</button>
          <button class="dsh-ph-btn dsh-ph-btn-primary" id="modal-submit">烫印立项</button>
        </div>
      </div>
    `,document.body.appendChild(e);let t=e.querySelector(`#new-name`),n=e.querySelector(`#new-status`),r=e.querySelector(`#new-desc`),a=()=>e.remove();e.querySelector(`#modal-cancel`)?.addEventListener(`click`,a),e.addEventListener(`click`,t=>{t.target===e&&a()}),e.querySelector(`#modal-submit`)?.addEventListener(`click`,async()=>{let e=t.value.trim();if(!e){t.focus();return}try{let t=await i(`/project`,{name:e,status:n.value,description:r.value.trim()});a(),s(`项目「${t.project.name}」已烫印入库`,`⚜️`),f=t.project.id,await k()}catch(e){s(e.message,`⚠️`)}})}function b(e,t,n){let r=document.createElement(`div`);r.className=`dsh-ph-modal-mask`,r.innerHTML=`
      <div class="dsh-ph-modal-card" style="max-width: 400px;">
        <div class="dsh-ph-modal-title" style="color: #f87171;">⚠️ ${e}</div>
        <div style="font-size: 13px; color: #9ab0da; line-height: 1.6;">${t}</div>
        <div class="dsh-ph-modal-foot">
          <button class="dsh-ph-btn" id="conf-cancel">取消</button>
          <button class="dsh-ph-btn" id="conf-ok" style="background: #991b1b; border-color: #f87171; color: #fff;">确认销毁</button>
        </div>
      </div>
    `,document.body.appendChild(r),r.querySelector(`#conf-cancel`)?.addEventListener(`click`,()=>r.remove()),r.querySelector(`#conf-ok`)?.addEventListener(`click`,()=>{r.remove(),n()})}function x(){g.innerHTML=``;let e={total:c.projects.length,active:0,idea:0,done:0,paused:0};for(let t of c.projects)e[t.status]!==void 0&&e[t.status]++;let t=new Set(c.projects.flatMap(e=>e.repos.map(e=>`${e.provider}/${e.owner}/${e.repo}`))).size,n=Object.entries(l).map(([e,t])=>`
      <div class="dsh-ph-aside-stat-row">
        <span>${r(e)}</span>
        <span class="dsh-ph-aside-stat-val">${t.configured?`✓ 已配置`:`— 未配置`}</span>
      </div>
    `).join(``);g.innerHTML=`
      <div class="dsh-ph-aside-title">
        <span>档案卷宗目录</span>
        <span>${e.total} 卷</span>
      </div>
      <div class="dsh-ph-menu">
        <button class="dsh-ph-menu-item ${u===`all`&&!f?`active`:``}" data-tab="all">
          <span>📜 全部馆藏卷宗</span>
          <span class="dsh-ph-badge">${e.total}</span>
        </button>
        <button class="dsh-ph-menu-item ${u===`active`&&!f?`active`:``}" data-tab="active">
          <span>⚜️ 皇家全力督办</span>
          <span class="dsh-ph-badge">${e.active}</span>
        </button>
        <button class="dsh-ph-menu-item ${u===`idea`&&!f?`active`:``}" data-tab="idea">
          <span>✨ 初生灵感星芒</span>
          <span class="dsh-ph-badge">${e.idea}</span>
        </button>
        <button class="dsh-ph-menu-item ${u===`paused`&&!f?`active`:``}" data-tab="paused">
          <span>⏳ 暂时封存沙漏</span>
          <span class="dsh-ph-badge">${e.paused}</span>
        </button>
        <button class="dsh-ph-menu-item ${u===`done`&&!f?`active`:``}" data-tab="done">
          <span>👑 桂冠圆满陈列</span>
          <span class="dsh-ph-badge">${e.done}</span>
        </button>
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
          <span>关联远端仓库</span>
          <span class="dsh-ph-aside-stat-val">${t} 个</span>
        </div>
        <div style="height:1px;background:rgba(225,207,170,0.12);margin:10px 0;"></div>
        ${n}
      </div>
    `,g.querySelectorAll(`.dsh-ph-menu-item`).forEach(e=>{e.addEventListener(`click`,()=>{u=e.getAttribute(`data-tab`)||`all`,f=null,O()})})}function S(){_.innerHTML=``;let t=c.projects.filter(e=>u===`all`||e.status===u);d&&(t=t.filter(e=>e.name.toLowerCase().includes(d)||e.description.toLowerCase().includes(d)));let n=document.createElement(`div`);n.className=`dsh-ph-content-header`,n.innerHTML=`
      <div class="dsh-ph-view-title">${{all:`全部馆藏卷宗`,active:`皇家全力督办中`,idea:`初生灵感星芒`,paused:`暂时封存沙漏`,done:`桂冠圆满陈列`}[u]||`卷宗列表`} (${t.length})</div>
      <div class="dsh-ph-search-bar">
        <span class="dsh-ph-search-icon">🔍</span>
        <input type="text" class="dsh-ph-search-input" placeholder="检索馆藏卷宗、描述..." value="${e(d)}" />
      </div>
    `;let r=n.querySelector(`input`);r.oninput=()=>{d=r.value.trim().toLowerCase(),C()},_.appendChild(n);let i=document.createElement(`div`);i.id=`grid-body`,_.appendChild(i),C()}function C(){let n=_.querySelector(`#grid-body`);if(!n)return;n.innerHTML=``;let i=c.projects.filter(e=>u===`all`||e.status===u);if(d&&(i=i.filter(e=>e.name.toLowerCase().includes(d)||e.description.toLowerCase().includes(d))),i.length===0){n.innerHTML=`
        <div class="dsh-ph-empty">
          <div class="dsh-ph-empty-icon">📜</div>
          <div class="dsh-ph-empty-text">${d?`未觅得匹配的卷宗印记`:`此处尚无卷宗入库`}</div>
          <div style="margin-top: 16px;">
            <button class="dsh-ph-btn dsh-ph-btn-primary" id="btn-empty-new">＋ 签署第一份卷轴</button>
          </div>
        </div>
      `,n.querySelector(`#btn-empty-new`)?.addEventListener(`click`,y);return}let o=document.createElement(`div`);o.className=`dsh-ph-grid`;for(let n of i){let i=t[n.status]||t.idea,s=document.createElement(`div`);s.className=`dsh-ph-card`,s.onclick=()=>{f=n.id,O()};let c=n.repos.length?n.repos.map(t=>`<span class="dsh-ph-ws-chip-sm" title="${e(t.provider+`:`+t.owner+`/`+t.repo)}">${r(t.provider)} ${e(t.owner)}/${e(t.repo)}</span>`).join(` `):`<span style="color:#6f7c99;">未关联远端仓库</span>`;s.innerHTML=`
        <div>
          <div class="dsh-ph-card-top">
            <span class="dsh-ph-card-id">${e(n.id)}</span>
            <span class="dsh-ph-seal-tag" style="background:${i.bg}; color:${i.color}; border:1px solid ${i.border};">
              ${i.seal} ${i.label}
            </span>
          </div>
          <div class="dsh-ph-card-title">${e(n.name)}</div>
          <div class="dsh-ph-card-desc">${e(n.description)||`<span style="opacity:0.4;font-style:italic;">暂无详细背景记录</span>`}</div>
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
            <div class="dsh-ph-ws-chips">${c}</div>
            <span>${a(n.updatedAt)}</span>
          </div>
        </div>
      `,o.appendChild(s)}n.appendChild(o)}function w(t){let n=document.createElement(`div`);n.className=`dsh-ph-entry`;let i=`${a(t.at)} · ${t.at.slice(0,16).replace(`T`,` `)}`;if(t.kind===`git-commit`&&t.commit){let a=t.commit,o=a.insertions-a.deletions;if(n.innerHTML=`
        <div class="dsh-ph-node-dot git"></div>
        <div class="dsh-ph-entry-head">
          <span class="dsh-ph-entry-source">
            ${r(a.provider)}
            ${a.url?`<a class="dsh-ph-git-hash" href="${e(a.url)}" target="_blank" rel="noreferrer" style="text-decoration:none;">${e(a.short)}</a>`:`<span class="dsh-ph-git-hash">${e(a.short)}</span>`}
            <span style="color:#eed299;">📦 ${e(a.repoName)}</span>
            ${a.branch?`<span style="color:#8a9fc4;">· ⑂ ${e(a.branch)}</span>`:``}
            ${a.author?`<span style="color:#8a9fc4;">· ${e(a.author)}</span>`:``}
          </span>
          <span>${i}</span>
        </div>
        <div class="dsh-ph-entry-text" style="font-weight:600;">${e(a.subject)}</div>
        <div class="dsh-ph-git-stat">
          <span>${a.files} 文件</span>
          <span class="add">+${a.insertions}</span>
          <span class="del">-${a.deletions}</span>
          <span style="color:${o>=0?`#7ee7c9`:`#fca5a5`};">净 ${o>=0?`+`:``}${o}</span>
          ${a.fileList&&a.fileList.length?`<button class="dsh-ph-git-more">展开改动文件</button>`:``}
        </div>
      `,a.fileList&&a.fileList.length){let t=document.createElement(`div`);t.className=`dsh-ph-git-files`,t.style.display=`none`,t.innerHTML=a.fileList.map(t=>`<div>${e(t)}</div>`).join(``)+(a.files>a.fileList.length?`<div style="color:#8a9fc4;">…另有 ${a.files-a.fileList.length} 个文件</div>`:``),n.appendChild(t);let r=n.querySelector(`.dsh-ph-git-more`);r.onclick=()=>{let e=t.style.display===`none`;t.style.display=e?`block`:`none`,r.textContent=e?`收起改动文件`:`展开改动文件`}}return n}return n.innerHTML=`
      <div class="dsh-ph-node-dot"></div>
      <div class="dsh-ph-entry-head">
        <span class="dsh-ph-entry-source">✍️ 手工记录</span>
        <span>${i}</span>
      </div>
      <div class="dsh-ph-entry-text">${e(t.text)}</div>
    `,n}async function T(t,n){let o=[];try{o=(await i(`/project/repos?id=${encodeURIComponent(n.id)}`)).repos??[]}catch(n){t.innerHTML=`<div style="font-size:12px;color:#fca5a5;">仓库勘查失败：${e(n.message)}</div>`;return}if(t.textContent=``,n.repos.length===0){let e=document.createElement(`div`);e.className=`dsh-ph-repo-empty`,e.innerHTML=`
        <div style="font-size:13px;color:#eed299;font-weight:600;margin-bottom:6px;">尚未绑定远端仓库</div>
        <div style="font-size:12px;color:#8a9fc4;line-height:1.7;">
          进展时间线以仓库提交为准绳——没有绑定就没有编年记录。<br>
          纯闭源项目绑 Gitee 私有仓库即可；有开源部分的项目把 Gitee 和 GitHub 各绑一个，镜像提交自动按 hash 合并。
        </div>
      `,t.appendChild(e)}else{let c=document.createElement(`div`);c.className=`dsh-ph-repo-list`;for(let t=0;t<n.repos.length;t++){let l=n.repos[t],u=o[t],d=document.createElement(`div`);d.className=`dsh-ph-repo`;let f=u?u.ok?`
              <div class="dsh-ph-repo-meta">
                ${u.lastCommitAt?`最后提交 ${a(u.lastCommitAt)}：${e(u.lastSubject||``)}`:`尚无提交`}
              </div>
              ${u.description?`<div class="dsh-ph-repo-meta" style="opacity:0.75;">${e(u.description)}</div>`:``}
            `:`<div class="dsh-ph-repo-meta" style="color:#fca5a5;">⚠️ ${e(u.error||`无法访问`)}</div>`:`<div class="dsh-ph-repo-meta">状态未知</div>`;d.innerHTML=`
          <div style="min-width:0;flex:1;">
            <div class="dsh-ph-repo-name">
              ${r(l.provider)}
              ${u?.htmlUrl?`<a href="${e(u.htmlUrl)}" target="_blank" rel="noreferrer" style="color:#fffdf8;text-decoration:none;">${e(l.owner)}/${e(l.repo)}</a>`:`<span>${e(l.owner)}/${e(l.repo)}</span>`}
              ${u?.ok&&u.defaultBranch?`<span class="dsh-ph-repo-branch">⑂ ${e(u.defaultBranch)}</span>`:``}
              ${u?.ok?u.isPrivate?`<span class="dsh-ph-repo-dirty">🔒 私有</span>`:`<span class="dsh-ph-repo-clean">🌍 公开</span>`:``}
            </div>
            ${f}
          </div>
          <button class="dsh-ph-repo-pin">解除绑定</button>
        `;let p=d.querySelector(`.dsh-ph-repo-pin`);p.onclick=async()=>{let e=n.repos.filter(e=>e.provider!==l.provider||e.owner!==l.owner||e.repo!==l.repo);try{await i(`/project/update`,{id:n.id,repos:e.map(e=>`${e.provider}:${e.owner}/${e.repo}`)}),s(`已解除绑定`,`📦`),await k()}catch(e){s(e.message,`⚠️`)}},c.appendChild(d)}t.appendChild(c)}let c=document.createElement(`div`);c.className=`dsh-ph-repo-adder`,c.innerHTML=`
      <input type="text" class="dsh-ph-control" placeholder="绑定仓库：https://gitee.com/owner/repo 或 github:owner/repo" />
      <button class="dsh-ph-btn">绑定</button>
    `;let l=c.querySelector(`input`),u=c.querySelector(`button`),d=async()=>{let e=l.value.trim();if(e)try{await i(`/project/update`,{id:n.id,repos:[...n.repos.map(e=>`${e.provider}:${e.owner}/${e.repo}`),e]}),s(`仓库已绑定`,`📦`),await k()}catch(e){s(e.message,`⚠️`)}};u.onclick=d,l.onkeydown=e=>{e.key===`Enter`&&d()},t.appendChild(c)}function E(){let n=c.projects.find(e=>e.id===f);if(!n){f=null,O();return}_.innerHTML=``;let r=document.createElement(`div`);r.className=`dsh-ph-dossier`,r.innerHTML=`
      <div style="margin-bottom: 18px;">
        <button class="dsh-ph-btn" id="btn-back"><span>←</span> 返回卷宗陈列</button>
      </div>

      <div class="dsh-ph-dossier-panel">
        <div class="dsh-ph-dossier-head">
          <div style="flex: 1;">
            <div style="display:flex; align-items:center; gap:8px; margin-bottom:4px;">
              <span class="dsh-ph-card-id">${e(n.id)}</span>
              <span style="font-size:12px; color:#8a9fc4;">· 始建于 ${e(n.createdAt.slice(0,10))}</span>
            </div>
            <input type="text" id="detail-name" class="dsh-ph-dossier-title-edit" value="${e(n.name)}" />
          </div>
          <div>
            <button class="dsh-ph-btn" id="btn-pass" title="修改登录密码" style="padding:6px 10px;font-size:12px;"><span>🔑</span> 改密</button>
            <button class="dsh-ph-btn" id="btn-del" style="color: #fca5a5; border-color: rgba(239, 68, 68, 0.45); background: rgba(180, 50, 50, 0.25);">
              <span>🗑️</span> 销毁卷宗
            </button>
          </div>
        </div>

        <div class="dsh-ph-form-grid">
          <div>
            <label class="dsh-ph-field-lbl">卷宗状态印记</label>
            <select id="detail-status" class="dsh-ph-control">
              ${Object.entries(t).map(([e,t])=>`
                <option value="${e}" ${e===n.status?`selected`:``}>${t.seal} ${t.title}</option>
              `).join(``)}
            </select>
          </div>

          <div>
            <label class="dsh-ph-field-lbl">督办达成度</label>
            <div class="dsh-ph-range-row">
              <input type="range" id="detail-progress" class="dsh-ph-range" min="0" max="100" value="${n.progress}" />
              <span class="dsh-ph-range-val" id="progress-val">${n.progress}%</span>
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
          <textarea id="detail-desc" class="dsh-ph-control dsh-ph-textarea" placeholder="填写项目目标、关键里程碑、待办备忘...">${e(n.description||``)}</textarea>
        </div>

        <!-- 代码仓库：项目进展的事实来源 -->
        <div style="margin-bottom: 30px;">
          <label class="dsh-ph-field-lbl" style="display:flex; align-items:center; justify-content:space-between;">
            <span>📦 关联远端仓库 <span style="font-weight:normal;color:#8a9fc4;">(进展以这些仓库的提交为准)</span></span>
            <button class="dsh-ph-btn" id="btn-git-sync" style="padding:5px 12px;font-size:11px;"><span>⟳</span> 拉取新提交</button>
          </label>
          <div id="repo-box"><div style="font-size:12px;color:#8a9fc4;padding:10px 0;">正在勘查仓库…</div></div>
        </div>

        <!-- 进展印记时间线 -->
        <div class="dsh-ph-timeline-box">
          <div class="dsh-ph-timeline-title">
            <span>🕒 编年史·进展印记 (${n.log.length})</span>
            <span class="dsh-ph-tl-filters" id="tl-filters"></span>
          </div>

          <div class="dsh-ph-composer">
            <input type="text" id="new-log-text" class="dsh-ph-control" placeholder="书写一条新的进展印记，按 Enter 烫印保存..." />
            <button class="dsh-ph-btn dsh-ph-btn-primary" id="btn-add-log">烫印印记</button>
          </div>

          <div class="dsh-ph-stream" id="timeline-stream"></div>
        </div>
      </div>
    `,r.querySelector(`#btn-back`)?.addEventListener(`click`,()=>{f=null,O()}),r.querySelector(`#btn-pass`)?.addEventListener(`click`,()=>D()),r.querySelector(`#btn-del`)?.addEventListener(`click`,()=>{b(`销毁项目卷宗`,`确定彻底移除项目「${e(n.name)}」吗？所有历史印记也将一并封存销毁。`,async()=>{try{await i(`/project/delete`,{id:n.id}),s(`卷宗已销毁`,`🗑️`),f=null,await k()}catch(e){s(e.message,`⚠️`)}})});let a=r.querySelector(`#detail-name`);a?.addEventListener(`change`,async()=>{let e=a.value.trim();e&&(await i(`/project/update`,{id:n.id,name:e}),s(`卷宗名称已更新`),await k())});let o=r.querySelector(`#detail-status`);o?.addEventListener(`change`,async()=>{await i(`/project/update`,{id:n.id,status:o.value}),s(`状态已切换为 ${t[o.value]?.label||o.value}`),await k()});let l=r.querySelector(`#detail-progress`),u=r.querySelector(`#progress-val`);l?.addEventListener(`input`,()=>{u.textContent=l.value+`%`}),l?.addEventListener(`change`,async()=>{await i(`/project/update`,{id:n.id,progress:Number(l.value)}),await k()}),r.querySelectorAll(`.dsh-ph-sc-btn`).forEach(e=>{e.addEventListener(`click`,async()=>{let t=Number(e.getAttribute(`data-pct`));l.value=String(t),u.textContent=t+`%`,await i(`/project/update`,{id:n.id,progress:t}),s(`进度设为 ${t}%`),await k()})});let d=r.querySelector(`#detail-desc`);d?.addEventListener(`change`,async()=>{await i(`/project/update`,{id:n.id,description:d.value}),s(`卷宗描述已保存`),await k()});let m=r.querySelector(`#new-log-text`),h=r.querySelector(`#btn-add-log`),g=async()=>{let e=m.value.trim();if(e)try{await i(`/project/log`,{id:n.id,text:e}),m.value=``,s(`进展印记已烫印入库`,`⚜️`),await k()}catch(e){s(e.message,`⚠️`)}};h?.addEventListener(`click`,g),m?.addEventListener(`keydown`,e=>{e.key===`Enter`&&g()}),T(r.querySelector(`#repo-box`),n);let v=r.querySelector(`#btn-git-sync`);v?.addEventListener(`click`,async()=>{v.disabled=!0;let e=v.innerHTML;v.innerHTML=`<span>⏳</span> 拉取中…`;try{let e=await i(`/project/sync`,{id:n.id,full:!0}),t=(e.outcomes??[]).filter(e=>!e.ok);t.length&&s(`部分仓库同步失败：${t.map(e=>`${e.fullName}（${e.error}）`).join(`；`)}`,`⚠️`),s(e.repos===0?`未绑定仓库，无提交可拉`:`拉入 ${e.added} 条新提交（${e.repos} 个仓库）`,e.added?`📦`:`ℹ️`),await k()}catch(e){s(e.message,`⚠️`)}finally{v.disabled=!1,v.innerHTML=e}});let y=r.querySelector(`#timeline-stream`),x=r.querySelector(`#tl-filters`),S={all:n.log.length,git:n.log.filter(e=>e.kind===`git-commit`).length,manual:n.log.filter(e=>e.kind===`manual`).length},C=[[`all`,`全部`,S.all],[`git`,`📦 Git 提交`,S.git],[`manual`,`✍️ 手工`,S.manual]];for(let[e,t,n]of C){let r=document.createElement(`button`);r.className=`dsh-ph-tl-chip`+(p===e?` on`:``),r.textContent=`${t} ${n}`,r.onclick=()=>{p=e,O()},x.appendChild(r)}let E=n.log.filter(e=>p===`all`||(p===`git`?e.kind===`git-commit`:e.kind===`manual`));if(E.length===0)y.innerHTML=`
        <div style="padding: 28px 0; font-size:13px; color:#8a9fc4; text-align:center; font-family:Georgia,serif;">
          ${n.log.length===0?`尚无编年印记。绑定远端仓库后点「拉取新提交」，或手工记上一笔。`:`此分栏下暂无印记。`}
        </div>
      `;else for(let e of[...E].sort((e,t)=>Date.parse(t.at)-Date.parse(e.at)))y.appendChild(w(e));_.appendChild(r)}function D(){let e=document.createElement(`div`);e.className=`dsh-ph-modal-mask`,e.innerHTML=`
      <div class="dsh-ph-modal-card" style="max-width:420px;">
        <div class="dsh-ph-modal-title">🔑 更换登录密钥</div>
        <div style="margin-bottom:14px;">
          <label class="dsh-ph-field-lbl">原密码</label>
          <input type="password" id="pass-old" class="dsh-ph-control" autocomplete="current-password" />
        </div>
        <div style="margin-bottom:14px;">
          <label class="dsh-ph-field-lbl">新密码（至少 6 位）</label>
          <input type="password" id="pass-new" class="dsh-ph-control" autocomplete="new-password" />
        </div>
        <div style="margin-bottom:8px;">
          <label class="dsh-ph-field-lbl">确认新密码</label>
          <input type="password" id="pass-new2" class="dsh-ph-control" autocomplete="new-password" />
        </div>
        <div class="dsh-ph-modal-foot">
          <button class="dsh-ph-btn" id="pass-cancel">取消</button>
          <button class="dsh-ph-btn dsh-ph-btn-primary" id="pass-ok">更换密钥</button>
        </div>
      </div>
    `,document.body.appendChild(e),e.querySelector(`#pass-cancel`)?.addEventListener(`click`,()=>e.remove()),e.addEventListener(`click`,t=>{t.target===e&&e.remove()}),e.querySelector(`#pass-ok`)?.addEventListener(`click`,async()=>{let t=e.querySelector(`#pass-old`).value,n=e.querySelector(`#pass-new`).value,r=e.querySelector(`#pass-new2`).value;if(n.length<6)return s(`新密码至少 6 位`,`⚠️`);if(n!==r)return s(`两次输入的新密码不一致`,`⚠️`);try{await i(`/auth/password`,{oldPassword:t,newPassword:n}),s(`密码已更换，下次登录请使用新密码`,`🔑`),e.remove()}catch(e){s(e.message,`⚠️`)}})}function O(){x(),f?E():S()}async function k(){try{let[e,t]=await Promise.all([i(`/state`),i(`/providers`)]);c={projects:e.projects??[],meta:e.meta??{lastSyncAt:null}},l=t.providers??{},O()}catch(t){_.innerHTML=`
        <div class="dsh-ph-empty">
          <div class="dsh-ph-empty-icon">⚠️</div>
          <div class="dsh-ph-empty-text">加载项目卷宗失败: ${e(t?.message||t)}</div>
        </div>
      `}}return setInterval(()=>{if(document.hidden||document.querySelector(`.dsh-ph-modal-mask`))return;let e=document.activeElement;e&&[`INPUT`,`TEXTAREA`,`SELECT`].includes(e.tagName)||k()},6e4),_.innerHTML=`
    <div class="dsh-ph-empty">
      <div class="dsh-ph-empty-icon">⚜️</div>
      <div class="dsh-ph-empty-text">正在展开皇家档案馆卷轴...</div>
    </div>
  `,k(),o}async function l(){try{let e=await fetch(`/api/auth/me`);if(!e.ok)return null;let t=await e.json().catch(()=>null);return t?.ok?String(t.username):null}catch{return null}}function u(e){o(),document.body.innerHTML=``;let t=document.createElement(`div`);t.style.cssText=`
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
  `,document.body.appendChild(t);let n=t.querySelector(`#li-user`),r=t.querySelector(`#li-pass`),i=t.querySelector(`#li-err`),a=t.querySelector(`#li-go`),s=async()=>{let o=n.value.trim(),s=r.value;if(!o||!s){i.textContent=`请填写名号与暗语`;return}a.disabled=!0,a.textContent=`验证中…`;try{let n=await fetch(`/api/auth/login`,{method:`POST`,headers:{"content-type":`application/json`},body:JSON.stringify({username:o,password:s})}),r=await n.json().catch(()=>({}));if(n.ok&&r?.ok){t.remove(),e();return}i.textContent=String(r?.error||`登录失败`)}catch{i.textContent=`网络异常，请重试`}a.disabled=!1,a.textContent=`推门而入`};a.onclick=()=>void s(),r.onkeydown=e=>{e.key===`Enter`&&s()},n.onkeydown=e=>{e.key===`Enter`&&r.focus()},n.focus()}function d(){o(),document.getElementById(`boot`)?.remove();let e=c();document.body.appendChild(e),requestAnimationFrame(()=>e.classList.add(`open`))}async function f(){await l()?d():u(()=>d())}f()})();