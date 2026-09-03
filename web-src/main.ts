import { buildOverlay, ensureStyles } from './panel'

/**
 * 独立网页入口：先探会话——没登录就渲染登录门，登录过直接展开面板。
 * 面板内部遇到 401 会 location.reload()，自然回到这道门。
 */

async function checkSession(): Promise<string | null> {
  try {
    const res = await fetch('/api/auth/me')
    if (!res.ok) return null
    const data = await res.json().catch(() => null)
    return data?.ok ? String(data.username) : null
  } catch {
    return null
  }
}

function showLogin(onOk: () => void): void {
  ensureStyles()
  document.body.innerHTML = ''

  const mask = document.createElement('div')
  mask.style.cssText = `
    position: fixed; inset: 0; z-index: 9999; display: flex; align-items: center; justify-content: center;
    background:
      radial-gradient(1200px 600px at 20% -10%, rgba(38, 64, 138, 0.55), transparent 60%),
      radial-gradient(900px 500px at 110% 110%, rgba(64, 46, 22, 0.45), transparent 55%),
      linear-gradient(160deg, #070d20 0%, #0a1230 55%, #081026 100%);
    font-family: Georgia, 'Times New Roman', 'Songti SC', serif;
  `
  mask.innerHTML = `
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
  `
  document.body.appendChild(mask)

  const userInput = mask.querySelector('#li-user') as HTMLInputElement
  const passInput = mask.querySelector('#li-pass') as HTMLInputElement
  const errLine = mask.querySelector('#li-err') as HTMLElement
  const goBtn = mask.querySelector('#li-go') as HTMLButtonElement

  const submit = async (): Promise<void> => {
    const username = userInput.value.trim()
    const password = passInput.value
    if (!username || !password) {
      errLine.textContent = '请填写名号与暗语'
      return
    }
    goBtn.disabled = true
    goBtn.textContent = '验证中…'
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username, password }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data?.ok) {
        mask.remove()
        onOk()
        return
      }
      errLine.textContent = String(data?.error || '登录失败')
    } catch {
      errLine.textContent = '网络异常，请重试'
    }
    goBtn.disabled = false
    goBtn.textContent = '推门而入'
  }

  goBtn.onclick = () => void submit()
  passInput.onkeydown = (e) => { if (e.key === 'Enter') void submit() }
  userInput.onkeydown = (e) => { if (e.key === 'Enter') passInput.focus() }
  userInput.focus()
}

function mountPanel(): void {
  ensureStyles()
  document.getElementById('boot')?.remove()
  const overlay = buildOverlay() // 独立页面：不传 close，没有 ✕
  document.body.appendChild(overlay)
  requestAnimationFrame(() => overlay.classList.add('open'))
}

async function main(): Promise<void> {
  const user = await checkSession()
  if (user) mountPanel()
  else showLogin(() => mountPanel())
}

void main()
