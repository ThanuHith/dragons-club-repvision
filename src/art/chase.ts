import { drawDragon, prepareDragon, type Dragon, type Pt } from './dragon'

/**
 * The home page scene: the dragon flies in, closes into a ring and keeps chasing a flaming pearl around it.
 * The ring tips slowly in space, so the near side swells and the far side recedes.
 */
const TURN = Math.PI * 2
/** How much of the ring the body fills. The rest is the gap the pearl runs in. */
const BODY = TURN * 0.775
const PEARL_LEAD = 0.76
const SPINE_POINTS = 34
const EMBERS = 34

export interface Chase {
  dragon: Dragon
  cx: number
  cy: number
  radius: number
  girth: number
}

const ease = (v: number) => 1 - (1 - Math.min(1, Math.max(0, v))) ** 3
/** Repeatable scatter, so embers need no stored state. */
const scatter = (n: number) => {
  const v = Math.sin(n * 127.1) * 43758.5453
  return v - Math.floor(v)
}

/** The ring sits in a square of `size` centred on `cx`, `cy`. The dragon may fly anywhere on the canvas. */
export function prepareChase(cx: number, cy: number, size: number): Chase {
  const radius = size * 0.392
  const girth = radius * 0.275
  const spine = Array.from({ length: SPINE_POINTS }, (_, i): Pt => {
    const a = -(BODY * i) / (SPINE_POINTS - 1)
    return [cx + Math.cos(a) * radius, cy + Math.sin(a) * radius]
  })
  return { dragon: prepareDragon({ spine, girth, flip: -1, legs: [0.24, 0.6] }), cx, cy, radius, girth }
}

export interface ChaseState {
  /** Seconds since the scene began. */
  time: number
  /** How far round the head is, in radians. Kept by the caller so speed can change smoothly. */
  head: number
  /** 0 cruising, 1 in full pursuit. */
  urge: number
}

/** A point on the tipping ring, with how near it is to the viewer. */
function onRing({ cx, cy, radius }: Chase, angle: number, reach: number, time: number) {
  const tilt = 0.3 + Math.sin(time * 0.31) * 0.08
  const axis = time * 0.23
  const [x, y] = [Math.cos(angle) * reach, Math.sin(angle) * reach]
  // Split into parts along and across the tipping axis; only the part across moves in depth.
  const along = x * Math.cos(axis) + y * Math.sin(axis)
  const across = -x * Math.sin(axis) + y * Math.cos(axis)
  const z = across * Math.sin(tilt)
  const near = 1 / (1 - (z / radius) * 0.42)
  // Depth shows in size more than in squash, so the ring always reads as round.
  const flat = across * (1 - (1 - Math.cos(tilt)) * 0.3)
  const pull = 1 + (near - 1) * 0.12
  return {
    x: cx + (along * Math.cos(axis) - flat * Math.sin(axis)) * pull,
    y: cy + (along * Math.sin(axis) + flat * Math.cos(axis)) * pull,
    near,
  }
}

export function drawChase(ctx: CanvasRenderingContext2D, chase: Chase, { time, head, urge }: ChaseState) {
  const { cx, cy, radius, girth, dragon } = chase
  const arrive = ease(time / 2.4)
  const breath = 0.5 + 0.5 * Math.sin(time * 1.3)

  // Furnace glow behind the headline
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius * 1.35)
  glow.addColorStop(0, `rgba(214, 74, 30, ${(0.34 + breath * 0.1 + urge * 0.14) * arrive})`)
  glow.addColorStop(0.55, `rgba(150, 28, 20, ${0.26 * arrive})`)
  glow.addColorStop(1, 'rgba(90, 10, 12, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)

  // The body swims: a wave runs from neck to tail while the whole ring travels.
  const swim = (f: number) => Math.sin(time * 3.4 - f * 19) * (0.012 + 0.02 * f) * (1 + urge * 0.4)
  // On arrival the tail is still flung wide, and winds in.
  const spiral = (f: number) => (1 - ease(time / 2.4 - f * 0.32)) * (0.5 + f * 1.6)
  const place = (f: number) => onRing(chase, head - BODY * f, radius * (1 + swim(f) + spiral(f)), time)

  drawEmbers(ctx, chase, time, urge, arrive)

  const spine = Array.from({ length: SPINE_POINTS }, (_, i): Pt => {
    const { x, y } = place(i / (SPINE_POINTS - 1))
    return [x, y]
  })
  // Snap at the pearl every few seconds, and keep the mouth wide in full pursuit.
  const beat = (time % 4.2) / 4.2
  const snap = beat > 0.72 ? Math.sin(((beat - 0.72) / 0.28) * Math.PI * 2) ** 2 : 0
  const wink = time % 5.3
  const lunge = 0.07 * snap

  const pearl = onRing(chase, head + PEARL_LEAD - lunge + Math.sin(time * 1.7) * 0.03, radius * (1 + Math.sin(time * 3.4) * 0.05), time)
  if (arrive > 0.6) drawPearl(ctx, pearl.x, pearl.y, girth * 0.34 * pearl.near * ((arrive - 0.6) / 0.4), head + PEARL_LEAD, time)
  drawDragon(ctx, dragon, {
    time, spine,
    depth: (f) => place(f).near,
    jaw: Math.max(snap, urge * 0.8, 0.12 + breath * 0.12),
    blink: wink < 0.18 ? Math.sin((wink / 0.18) * Math.PI) : 0,
  })
}

/** Molten pearl with flames streaming behind it as it flees. */
function drawPearl(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, angle: number, time: number) {
  if (r <= 0.5) return
  ctx.save()
  ctx.translate(x, y)
  const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 4.2)
  halo.addColorStop(0, 'rgba(255, 196, 92, 0.75)')
  halo.addColorStop(0.4, 'rgba(240, 110, 40, 0.28)')
  halo.addColorStop(1, 'rgba(240, 90, 30, 0)')
  ctx.fillStyle = halo
  ctx.fillRect(-r * 4.2, -r * 4.2, r * 8.4, r * 8.4)
  // Local x points backwards along the ring, towards the dragon.
  ctx.rotate(angle - Math.PI / 2)
  for (const [spread, length, color] of [[1.05, 2.9, '#D8431F'], [0.8, 2.2, '#F08A2C'], [0.5, 1.6, '#FFD06B']] as const) {
    ctx.beginPath()
    ctx.moveTo(0, -r * spread)
    const lick = Math.sin(time * 9 + length) * 0.35
    ctx.bezierCurveTo(r * length * 0.5, -r * spread, r * length * 0.6, r * lick, r * length, r * lick * 0.8)
    ctx.bezierCurveTo(r * length * 0.7, r * (0.5 + lick * 0.5), r * length * 0.4, r * spread, 0, r * spread)
    ctx.fillStyle = color
    ctx.fill()
  }
  const ball = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r)
  ball.addColorStop(0, '#FFFBEA')
  ball.addColorStop(0.45, '#FFE08A')
  ball.addColorStop(1, '#F0A02E')
  ctx.beginPath()
  ctx.arc(0, 0, r * 0.92, 0, TURN)
  ctx.fillStyle = ball
  ctx.fill()
  ctx.restore()
}

/** Sparks thrown off the ring that rise and burn out. */
function drawEmbers(ctx: CanvasRenderingContext2D, { cx, cy, radius }: Chase, time: number, urge: number, arrive: number) {
  ctx.save()
  for (let i = 0; i < EMBERS; i++) {
    const life = 3.2 + scatter(i) * 2.6
    const clock = time / life + scatter(i + 50)
    const age = clock % 1
    const born = Math.floor(clock) * 7.3 + i
    const angle = scatter(born) * TURN
    const reach = radius * (0.86 + scatter(born + 9) * 0.4)
    const x = cx + Math.cos(angle) * reach + Math.sin(time * 1.6 + i) * radius * 0.05
    const y = cy + Math.sin(angle) * reach - age * radius * (0.5 + scatter(born + 3) * 0.5)
    ctx.globalAlpha = Math.sin(age * Math.PI) * arrive * (0.6 + urge * 0.4)
    ctx.fillStyle = i % 3 ? '#F0A02E' : '#FFE08A'
    ctx.beginPath()
    ctx.arc(x, y, Math.max(0.8, radius * 0.0085 * (1 - age * 0.6) * (0.7 + scatter(born + 1))), 0, TURN)
    ctx.fill()
  }
  ctx.restore()
}
