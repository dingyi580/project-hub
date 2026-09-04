/**
 * 星点背景：canvas 绘制稀疏星点，缓慢闪烁 + 极慢漂移。
 * 星点 < 150 个，rAF 节流（约 30fps），性能克制。
 */

interface Star {
  x: number // 0-1 归一化坐标，resize 不用重排
  y: number
  r: number
  hue: string
  phase: number // 闪烁相位
  speed: number // 闪烁速度
  drift: number // 漂移量
}

const STAR_COUNT = 130

export function startStarfield(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const stars: Star[] = []
  const palette = ['#e8f4ff', '#e8f4ff', '#e8f4ff', '#4de8c2', '#8a7dff', '#ff7ad9']
  for (let i = 0; i < STAR_COUNT; i++) {
    stars.push({
      x: Math.random(),
      y: Math.random(),
      r: 0.4 + Math.random() * 1.3,
      hue: palette[Math.floor(Math.random() * palette.length)],
      phase: Math.random() * Math.PI * 2,
      speed: 0.4 + Math.random() * 0.9,
      drift: (Math.random() - 0.5) * 0.004,
    })
  }

  let w = 0
  let h = 0
  const resize = (): void => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    w = window.innerWidth
    h = window.innerHeight
    canvas.width = w * dpr
    canvas.height = h * dpr
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  }
  resize()
  window.addEventListener('resize', resize)

  let last = 0
  const frame = (t: number): void => {
    requestAnimationFrame(frame)
    if (t - last < 33) return // 节流到约 30fps
    last = t
    ctx.clearRect(0, 0, w, h)
    const sec = t / 1000
    for (const s of stars) {
      // 闪烁：透明度随正弦呼吸
      const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(s.phase + sec * s.speed))
      const x = (s.x + sec * s.drift * 0.01 % 1 + 1) % 1 * w
      const y = s.y * h
      ctx.globalAlpha = tw
      ctx.fillStyle = s.hue
      ctx.beginPath()
      ctx.arc(x, y, s.r, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }
  requestAnimationFrame(frame)
}
