import { PALETTE } from '../hud/palette'

/**
 * The club dragon, drawn scale by scale on a canvas so that any share of its body can be lit.
 * Lit scales are how the app shows a score or progress. Used on the page, in the video and in the PDF.
 */
export type Pt = readonly [number, number]

export interface Pose {
  /** Spine from head to tail, in canvas pixels. */
  spine: Pt[]
  /** Body thickness at its widest. */
  girth: number
  /** Which side the back fin is on: 1 when the head faces left, -1 when it faces right. */
  flip: 1 | -1
  /** Leave the head off when it would be outside the picture. */
  head?: boolean
  /** Where along the body legs sit, 0 to 1. */
  legs?: number[]
}

interface Slice {
  /** Position along the body, 0 at the head. */
  f: number
  width: number
  step: number
}

const SAMPLES = 260

function sampleSpine(points: Pt[]): Pt[] {
  const out: Pt[] = []
  const at = (i: number) => points[Math.max(0, Math.min(points.length - 1, i))]
  for (let k = 0; k < SAMPLES; k++) {
    const u = (k / (SAMPLES - 1)) * (points.length - 1)
    const i = Math.min(points.length - 2, Math.floor(u))
    const t = u - i
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
    const axis = (q: 0 | 1) =>
      0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t)
    out.push([axis(0), axis(1)])
  }
  return out
}

/** Turns a spine into a lookup from "share of body length" to position and direction. */
function measure(points: Pt[]) {
  const line = sampleSpine(points)
  const along = [0]
  for (let i = 1; i < line.length; i++) along[i] = along[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1])
  const length = along[along.length - 1]
  let cursor = 1
  return {
    length,
    at(f: number) {
      const target = Math.max(0, Math.min(1, f)) * length
      while (cursor > 1 && along[cursor - 1] > target) cursor--
      while (cursor < line.length - 1 && along[cursor] < target) cursor++
      const share = (target - along[cursor - 1]) / (along[cursor] - along[cursor - 1] || 1)
      const [p, q] = [line[cursor - 1], line[cursor]]
      const [a, b] = [line[Math.max(0, cursor - 4)], line[Math.min(line.length - 1, cursor + 3)]]
      return { x: p[0] + (q[0] - p[0]) * share, y: p[1] + (q[1] - p[1]) * share, angle: Math.atan2(b[1] - a[1], b[0] - a[0]) }
    },
  }
}

const taper = (f: number, hasHead: boolean) => {
  const neck = hasHead ? 0.74 + 0.26 * Math.min(1, f / 0.22) : 1
  const tail = Math.min(1, 0.1 + (1 - f) * 1.65)
  return neck * tail
}

export interface Dragon {
  pose: Pose
  slices: Slice[]
  sprites?: Sprites
  restLength?: number
}

/** Works out the scales once; drawing then only moves them. */
export function prepareDragon(pose: Pose): Dragon {
  const { length } = measure(pose.spine)
  const slices: Slice[] = []
  for (let d = 0; d < length; ) {
    const width = pose.girth * taper(d / length, pose.head !== false)
    const step = Math.max(1.6, width * 0.17)
    slices.push({ f: d / length, width, step })
    d += step
  }
  return { pose, slices }
}

// Shapes in unit space, scaled into place. Tips point towards the tail so nearer scales overlap further ones.
let shapes: Record<'scale' | 'fin' | 'plate' | 'flame', Path2D> | null = null
const unitShapes = () =>
  (shapes ??= {
    scale: new Path2D('M-1 -1L0 -1Q1 -0.86 1.12 0Q1 0.86 0 1L-1 1Z'),
    plate: new Path2D('M-1 -1L0.35 -1Q0.95 0 0.35 1L-1 1Z'),
    fin: new Path2D('M-1 0Q-0.2 -0.5 1.25 -1Q0.75 -0.4 0.9 0Z'),
    flame: new Path2D('M0 -0.3C0.35 -0.75 0.75 -0.25 1.2 -0.6C1.02 0.05 0.5 0.42 0 0.3Z'),
  })

const LIT = { back: ['#8A0F13', '#B4171A', '#D42A20', '#BC1A1B'], edge: '#EDBD58', belly: '#E3A93F', bellyEdge: '#8F4A12', fin: '#F3C968' }
const DARK = { back: ['#33060A', '#43090C', '#4E0C0E', '#43090C'], edge: '#7A2A20', belly: '#5C1A14', bellyEdge: '#33060A', fin: '#6A2218' }

const put = (ctx: CanvasRenderingContext2D, path: Path2D, x: number, y: number, sx: number, sy: number, fill: string, edge: string, line: number) => {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(sx, sy)
  ctx.fillStyle = fill
  ctx.fill(path)
  ctx.restore()
  // Stroke outside the scaled space, so the gilt line keeps an even width.
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(sx, sy)
  ctx.lineWidth = line / Math.min(Math.abs(sx), Math.abs(sy))
  ctx.strokeStyle = edge
  ctx.stroke(path)
  ctx.restore()
}

/** One ring of the body in its own space: fin above, belly plate below, scales between. */
function drawSlice(ctx: CanvasRenderingContext2D, i: number, w: number, step: number, tone: Tone) {
  const { scale, fin, plate } = unitShapes()
  const line = Math.max(0.55, w * 0.012)
  if (i % 2 === 0) put(ctx, fin, step * 0.6, -w * 0.42, step * 1.5, w * (i % 4 === 0 ? 0.42 : 0.3), tone.fin, tone.edge, line)
  ctx.fillStyle = tone.back[0]
  ctx.fillRect(-step, -w * 0.5, step * 2.1, w)
  put(ctx, plate, step * 0.35, w * 0.37, step * 1.25, w * 0.15, tone.belly, tone.bellyEdge, line)
  const rows = 4
  const cell = (w * 0.76) / rows
  const shift = i % 2 ? cell / 2 : 0
  for (let r = i % 2 ? -1 : 0; r < rows; r++) {
    const top = Math.max(-w * 0.5, -w * 0.5 + r * cell + shift)
    const bottom = Math.min(w * 0.27, -w * 0.5 + (r + 1) * cell + shift)
    if (bottom - top < cell * 0.2) continue
    put(ctx, scale, step * 0.35, (top + bottom) / 2, step * 1.35, (bottom - top) / 2, tone.back[Math.max(0, r)], tone.edge, line)
  }
}

interface Sprites {
  scale: number
  images: HTMLCanvasElement[]
}

/** Paints every slice once. A travelling dragon then only moves pictures, which phones do far faster than redrawing scales. */
function paintSprites({ slices, pose }: Dragon, scale: number): Sprites {
  const images = slices.map(({ width: w, step }, i) => {
    const image = document.createElement('canvas')
    image.width = Math.ceil((step * 4.4 + 4) * scale)
    image.height = Math.ceil((w * 1.6 + 4) * scale)
    const ctx = image.getContext('2d')!
    ctx.setTransform(scale, 0, 0, scale * pose.flip, (step * 1.6 + 2) * scale, image.height * (pose.flip > 0 ? 0.62 : 0.38))
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    drawSlice(ctx, i, w, step, LIT)
    return image
  })
  return { scale, images }
}

export interface DrawOptions {
  /** Share of the body that is lit, from the head down. */
  lit?: number
  /** Seconds, for the slow ripple. Leave out for a still dragon. */
  time?: number
  /** Where the spine is right now, for a dragon that travels. Replaces the resting spine and its ripple. */
  spine?: Pt[]
  /** Size multiplier along the body, for depth. 1 is the resting size. */
  depth?: (f: number) => number
  /** 0 is the resting mouth, 1 wide open. */
  jaw?: number
  /** 0 is an open eye, 1 shut. */
  blink?: number
}

/** Moves the spine in a slow wave that grows towards the tail. */
function ripple(spine: Pt[], girth: number, time: number): Pt[] {
  return spine.map(([x, y], i) => {
    const reach = girth * (0.07 + 0.16 * (i / (spine.length - 1)))
    return [x + Math.cos(time * 0.8 - i * 0.95) * reach * 0.6, y + Math.sin(time * 0.95 - i * 0.95) * reach] as const
  })
}

export function drawDragon(ctx: CanvasRenderingContext2D, dragon: Dragon, { lit = 1, time, spine, depth, jaw = 0, blink = 0 }: DrawOptions = {}) {
  const { pose, slices } = dragon
  const { girth, flip } = pose
  const hasHead = pose.head !== false
  const body = measure(spine ?? (time === undefined ? pose.spine : ripple(pose.spine, girth, time)))
  const { flame } = unitShapes()
  const sprites = spine ? (dragon.sprites ??= paintSprites(dragon, Math.min(window.devicePixelRatio || 1, 2) * 1.15)) : null
  // A spine longer than the resting one spreads the slices, so widen each to keep the scales overlapping.
  const stretch = sprites ? Math.min(2.2, Math.max(1, body.length / (dragon.restLength ??= measure(pose.spine).length))) : 1
  const legSlices = new Set((pose.legs ?? []).map((at) => slices.findIndex((s) => s.f >= at)))

  ctx.save()
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'

  // Tail tuft
  {
    const { x, y, angle } = body.at(1)
    const tone = lit >= 1 ? LIT : DARK
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(angle)
    for (const [turn, size] of [[-0.75, 0.42], [0.75, 0.42], [-0.35, 0.56], [0.35, 0.56], [0, 0.7]] as const) {
      ctx.save()
      ctx.rotate(turn)
      put(ctx, flame, 0, 0, girth * size, girth * 0.17 * (turn > 0 ? -1 : 1), tone.fin, tone.edge, Math.max(0.6, girth * 0.012))
      ctx.restore()
    }
    ctx.restore()
  }

  for (let i = slices.length - 1; i >= 0; i--) {
    const { f } = slices[i]
    const near = depth ? depth(f) : 1
    const w = slices[i].width * near
    const step = slices[i].step * near
    const { x, y, angle } = body.at(f)
    const tone = f <= lit ? LIT : DARK
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(angle)
    if (sprites) {
      const image = sprites.images[i]
      const k = near / sprites.scale
      ctx.scale(k * stretch, k)
      ctx.drawImage(image, -(slices[i].step * 1.6 + 2) * sprites.scale, -image.height * (flip > 0 ? 0.62 : 0.38))
    } else {
      ctx.scale(1, flip)
      drawSlice(ctx, i, w, step, tone)
    }
    ctx.restore()
    if (legSlices.has(i)) drawLeg(ctx, x, y, angle, girth * near * (spine ? 0.62 : 1), flip, tone, time === undefined ? 0 : Math.sin(time * 5 + f * 9) * 0.32)
  }
  if (hasHead) {
    const { x, y, angle } = body.at(0)
    drawHead(ctx, x, y, angle, girth * (depth ? depth(0) : 1), flip, lit > 0 ? LIT : DARK, time ?? 0, jaw, blink)
  }
  ctx.restore()
}

type Tone = typeof LIT

function drawLeg(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, girth: number, flip: 1 | -1, tone: Tone, swing: number) {
  const k = girth / 100
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.scale(k, k * flip)
  ctx.rotate(swing)
  ctx.lineWidth = 2.4
  ctx.strokeStyle = tone.edge
  // Three claws, like the club mark.
  ctx.fillStyle = tone.fin
  for (const d of ['M-34 100C-52 104 -66 116 -68 134C-56 124 -44 120 -28 116Z', 'M-24 106C-34 118 -38 132 -32 148C-26 134 -18 126 -10 116Z', 'M-10 104C-4 116 2 128 14 138C14 122 8 110 2 100Z']) {
    const claw = new Path2D(d)
    ctx.fill(claw)
    ctx.stroke(claw)
  }
  ctx.fillStyle = tone.back[2]
  const limb = new Path2D('M-22 -14C6 -30 44 -14 44 18C44 46 14 52 6 74C2 86 8 96 4 108C-8 118 -26 118 -38 106C-40 88 -34 76 -30 62C-26 44 -40 8 -22 -14Z')
  ctx.fill(limb)
  ctx.stroke(limb)
  const fold = new Path2D('M-14 4C4 -6 24 4 26 20M-10 20C2 14 14 20 16 32M-24 70C-16 66 -8 66 0 70M-32 88C-22 84 -8 84 2 90')
  ctx.stroke(fold)
  ctx.restore()
}

function drawHead(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, girth: number, flip: 1 | -1, tone: Tone, time: number, jaw: number, blink: number) {
  const k = girth / 92
  const { flame } = unitShapes()
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle + Math.PI)
  ctx.scale(k, -k * flip)
  ctx.lineWidth = 2.4
  ctx.strokeStyle = tone.edge
  const paint = (d: string, fill: string | null, width = 2.4) => {
    const p = new Path2D(d)
    if (fill) {
      ctx.fillStyle = fill
      ctx.fill(p)
    }
    ctx.lineWidth = width
    ctx.stroke(p)
  }
  // Mane: flame locks streaming back from the jaw and crown
  const locks: Array<[number, number, number, number]> = [
    [-12, 44, 2.5, 74], [-24, 34, 2.8, 88], [-30, 18, 3.02, 96], [-34, 0, 3.2, 100], [-32, -18, 3.42, 94], [-24, -34, 3.66, 84],
  ]
  locks.forEach(([lx, ly, turn, size], i) => {
    ctx.save()
    ctx.translate(lx, ly)
    ctx.rotate(turn + Math.sin(time * 1.4 + i) * 0.05)
    ctx.scale(size, size * 0.42 * (i % 2 ? 1 : -1))
    ctx.fillStyle = i % 2 ? tone.back[2] : tone.fin
    ctx.fill(flame)
    ctx.lineWidth = 2.2 / (size * 0.5)
    ctx.stroke(flame)
    ctx.restore()
  })
  // Horns
  paint('M-20 -36C-40 -80 -78 -92 -98 -128C-64 -114 -24 -92 0 -44Z', tone.fin)
  paint('M-34 -28C-62 -54 -94 -52 -122 -76C-108 -40 -78 -28 -46 -12Z', tone.fin)
  // Beard and lower jaw hinge below the cheek, then the head goes over them
  ctx.save()
  ctx.translate(-14, 34)
  ctx.rotate(jaw * 0.34)
  ctx.translate(14, -34)
  paint('M34 48C30 70 14 82 18 104C32 92 50 84 58 56Z', tone.fin)
  paint('M4 26C30 36 66 34 98 32C106 42 98 53 82 55C46 63 4 60 -24 48Z', tone.back[1])
  paint('M22 34L30 22L38 34M50 35L57 25L64 35M76 34L82 26L88 33', '#FFF6DE', 1.4)
  ctx.restore()
  paint('M-42 -44C-8 -64 36 -54 58 -40C84 -42 114 -32 128 -13C134 -2 128 9 115 9L70 11C48 12 24 16 6 28C2 40 -10 50 -26 48C-48 38 -54 -20 -42 -44Z', tone.back[2])
  paint('M100 9L95 22L88 10M72 11L67 21L61 11', '#FFF6DE', 1.4)
  // Cheek scales, brow, nostril
  paint('M-30 -18C-18 -22 -12 -12 -16 -2M-34 2C-22 -2 -14 8 -18 18M-12 -8C0 -12 6 -2 2 8M-14 14C-4 10 2 18 0 26', null, 2)
  paint('M108 -20C116 -26 124 -18 120 -11C116 -8 111 -10 110 -14', null)
  paint('M6 -40C20 -30 38 -27 52 -32C48 -15 20 -11 6 -24Z', '#FFF0C9')
  ctx.fillStyle = PALETTE.base
  ctx.beginPath()
  ctx.ellipse(34, -25, 4.6, 7, 0.15, 0, Math.PI * 2)
  ctx.fill()
  if (blink > 0.05) {
    ctx.save()
    ctx.clip(new Path2D('M6 -40C20 -30 38 -27 52 -32C48 -15 20 -11 6 -24Z'))
    ctx.fillStyle = tone.back[1]
    ctx.fillRect(0, -44, 60, 34 * blink)
    ctx.restore()
  }
  paint('M-8 -46C14 -54 42 -48 60 -36C46 -36 22 -36 2 -30Z', tone.fin, 2)
  // Whiskers
  const w = Math.sin(time * 1.1) * 7
  paint(`M114 0C150 ${4 + w} 158 ${34 + w} 196 ${22 + w * 1.6}M108 6C132 ${26 - w} 134 ${60 - w} 168 ${70 - w * 1.4}`, null, 3.2)
  ctx.restore()
}

/** Poses used around the app. Each returns a spine that suits the given size. */
export const poses = {
  /** Curled round a score. The head meets the tail at the top. */
  ring(w: number, h: number): Pose {
    const r = Math.min(w, h) * 0.325
    const [cx, cy] = [w / 2, h * 0.555]
    const spine = Array.from({ length: 13 }, (_, i): Pt => {
      const a = ((-84 - i * 23.6) * Math.PI) / 180
      return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]
    })
    return { spine, girth: r * 0.4, flip: -1 }
  },
  /** Body only, winding down one edge. */
  edge(w: number, h: number): Pose {
    const n = Math.max(4, Math.round(h / 190))
    return {
      spine: Array.from({ length: n + 1 }, (_, i): Pt => [w * (i % 2 ? 0.7 : 0.42), -40 + ((h + 80) * i) / n]),
      girth: w * 0.52, flip: 1, head: false,
    }
  },
  /** Stretched along a strip, head on the left, for progress. */
  strip(w: number, h: number): Pose {
    const girth = Math.min(h * 0.4, w * 0.075)
    const start = girth * 2.1
    const n = Math.max(6, Math.round(w / 90))
    return {
      spine: Array.from({ length: n + 1 }, (_, i): Pt => [start + ((w - start - girth * 0.9) * i) / n, h * (0.56 + (i % 2 ? 0.1 : -0.08) * (i ? 1 : 0))]),
      girth, flip: 1,
    }
  },
}
