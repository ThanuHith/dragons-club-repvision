import { BONES, JOINTS, MIN_VISIBILITY, SIDES, type Point, type PoseFrame, type Side } from '../vision/landmarks'
import { moverPoint, phaseName, type Analysis, type RepSide } from './analyzer'
import { EXERCISES, type ExerciseRules } from './exerciseRules'
import { jointCentre } from './quantities'
import { indexAt, type LiveMeasure, type Moment } from './live'
import { DISPLAY_FONT, HUD_FONT, PALETTE } from './palette'

/** Maps frame-height units onto a rectangle of the canvas. */
export interface View {
  x: number
  y: number
  width: number
  height: number
  /** Canvas pixels per frame height. */
  scale: number
  /** Canvas position of the video's top-left corner. Outside the rectangle when the video is cropped. */
  originX: number
  originY: number
}

export const fullView = (width: number, height: number): View => ({ x: 0, y: 0, width, height, scale: height, originX: 0, originY: 0 })

/** Grenze is narrow with a small x-height, so it is set a little larger than its nominal size. */
const TEXT_SCALE = 1.14

/** `display` is the blackletter, for exercise names and big numbers. */
export const font = (size: number, weight = 500, face: 'display' | 'text' = 'text') =>
  face === 'display' ? `600 ${size}px ${DISPLAY_FONT}` : `${weight >= 600 ? 700 : weight >= 500 ? 600 : 400} ${size * TEXT_SCALE}px ${HUD_FONT}`

export const STATUS_COLOR: Record<LiveMeasure['status'], string> = {
  pass: PALETTE.gold,
  warn: PALETTE.fault,
  fail: PALETTE.coral,
  info: PALETTE.ivory,
}

/** Text and line scale, so the overlay stays readable on both phones and wide clips. */
const unitFor = ({ width, height }: View) => Math.max(11, Math.min(26, Math.min(width / 30, height / 30)))

export const sidesOf = (side: RepSide): Side[] => (side === 'both' ? ['left', 'right'] : [side])

const limbJoints = (rules: ExerciseRules, side: Side): number[] => {
  const j = JOINTS[side]
  return rules.limb === 'arm' ? [j.shoulder, j.elbow, j.wrist] : [j.hip, j.knee, j.ankle]
}

const place = (v: View, p: { x: number; y: number }) => [v.originX + p.x * v.scale, v.originY + p.y * v.scale] as const

export function drawSkeleton(ctx: CanvasRenderingContext2D, view: View, points: Point[], rules: ExerciseRules, activeSides: Side[]) {
  const u = unitFor(view)
  const shown = (i: number) => points[i].visibility >= MIN_VISIBILITY
  const active = new Set(activeSides.flatMap((s) => limbJoints(rules, s)))
  ctx.save()
  ctx.lineCap = 'round'
  for (const [a, b] of BONES) {
    if (!shown(a) || !shown(b)) continue
    const isActive = active.has(a) && active.has(b) && (a - b) % 2 === 0 // same-side bones only
    ctx.beginPath()
    ctx.moveTo(...place(view, points[a]))
    ctx.lineTo(...place(view, points[b]))
    ctx.strokeStyle = 'rgba(28, 2, 4, 0.6)'
    ctx.lineWidth = u * (isActive ? 0.46 : 0.36)
    ctx.stroke()
    ctx.strokeStyle = isActive ? PALETTE.ivory : PALETTE.gold
    ctx.lineWidth = u * (isActive ? 0.26 : 0.17)
    ctx.stroke()
  }
  for (let i = 11; i < points.length; i++) {
    if (!shown(i) || (i >= 17 && i <= 22)) continue
    ctx.beginPath()
    ctx.arc(...place(view, points[i]), u * (active.has(i) ? 0.34 : 0.24), 0, Math.PI * 2)
    ctx.fillStyle = PALETTE.base
    ctx.fill()
    ctx.strokeStyle = active.has(i) ? PALETTE.ivory : PALETTE.glow
    ctx.lineWidth = u * 0.13
    ctx.stroke()
  }
  ctx.restore()
}

/** Shaded arc inside the working joint. With `label`, also writes the angle beside it. */
export function drawJointArc(ctx: CanvasRenderingContext2D, view: View, points: Point[], rules: ExerciseRules, side: Side, label: boolean) {
  const [s, e, w] = rules.arc.map((joint) => points[JOINTS[side][joint]])
  if ([s, e, w].some((p) => p.visibility < MIN_VISIBILITY)) return
  const u = unitFor(view)
  const [x, y] = place(view, e)
  const from = Math.atan2(s.y - e.y, s.x - e.x)
  let sweep = Math.atan2(w.y - e.y, w.x - e.x) - from
  if (sweep > Math.PI) sweep -= Math.PI * 2
  if (sweep < -Math.PI) sweep += Math.PI * 2
  const radius = u * 1.7
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.arc(x, y, radius, from, from + sweep, sweep < 0)
  ctx.closePath()
  ctx.fillStyle = 'rgba(246, 209, 121, 0.28)'
  ctx.fill()
  ctx.beginPath()
  ctx.arc(x, y, radius, from, from + sweep, sweep < 0)
  ctx.strokeStyle = PALETTE.glow
  ctx.lineWidth = u * 0.18
  ctx.stroke()
  if (label) {
    const outward = from + sweep / 2 + Math.PI
    const text = `${Math.round((Math.abs(sweep) * 180) / Math.PI)}°`
    ctx.font = font(u * 1.2, 650)
    const half = ctx.measureText(text).width / 2 + u * 0.4
    const lx = Math.min(view.x + view.width - half, Math.max(view.x + half, x + Math.cos(outward) * u * 2.5))
    const ly = y + Math.sin(outward) * u * 2
    ctx.fillStyle = 'rgba(28, 2, 4, 0.78)'
    ctx.beginPath()
    ctx.roundRect(lx - half, ly - u * 0.85, half * 2, u * 1.7, u * 0.3)
    ctx.fill()
    ctx.fillStyle = PALETTE.ivory
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, lx, ly + u * 0.08)
  }
  ctx.restore()
}

/** Faint pose from the start of the rep, so movement that should not happen is visible. */
function drawGhost(ctx: CanvasRenderingContext2D, view: View, points: Point[]) {
  const u = unitFor(view)
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = 'rgba(255, 240, 201, 0.26)'
  ctx.lineWidth = u * 0.6
  ctx.beginPath() // one path, so overlapping bones do not stack up opacity
  for (const [a, b] of BONES) {
    if (points[a].visibility < MIN_VISIBILITY || points[b].visibility < MIN_VISIBILITY || a >= 27) continue
    ctx.moveTo(...place(view, points[a]))
    ctx.lineTo(...place(view, points[b]))
  }
  ctx.stroke()
  ctx.restore()
}

/** Dotted line to judge the movement against, such as knee height for squats or the elbow for curls. */
function drawReferenceLine(ctx: CanvasRenderingContext2D, view: View, analysis: Analysis, moment: Moment) {
  const base = moment.baseline ?? moment.points
  if (!base) return
  const { guide, follow } = EXERCISES[analysis.exercise]
  const single = base[JOINTS[moment.side][guide.joint]]
  const spot = follow === 'body' ? jointCentre(base, guide.joint) : single.visibility >= MIN_VISIBILITY ? single : null
  if (!spot) return
  const [x, y] = place(view, spot)
  const u = unitFor(view)
  ctx.save()
  ctx.strokeStyle = 'rgba(255, 240, 201, 0.8)'
  ctx.fillStyle = PALETTE.ivory
  ctx.shadowColor = 'rgba(28, 2, 4, 0.8)'
  ctx.shadowBlur = u * 0.4
  ctx.lineWidth = u * 0.16
  ctx.lineCap = 'round'
  ctx.setLineDash([0.01, u * 0.5])
  ctx.font = font(u * 0.95, 600)
  ctx.beginPath()
  if (guide.line === 'level') {
    ctx.moveTo(view.x, y)
    ctx.lineTo(view.x + view.width, y)
    ctx.stroke()
    ctx.fillText(guide.label, view.x + u * 0.8, y - u * 0.6)
  } else {
    ctx.moveTo(x, view.y)
    ctx.lineTo(x, view.y + view.height)
    ctx.stroke()
    ctx.fillText(guide.label, x + u * 0.6, view.y + u * 1.6)
  }
  ctx.restore()
}

/** Path of the tracked part through the rep in progress. */
function drawTrail(ctx: CanvasRenderingContext2D, view: View, frames: PoseFrame[], analysis: Analysis, moment: Moment) {
  if (!moment.mover) return
  const u = unitFor(view)
  const rules = EXERCISES[analysis.exercise]
  ctx.save()
  if (moment.current) {
    const last = indexAt(frames, moment.t)
    for (let i = Math.max(0, indexAt(frames, moment.current.start)); i <= last; i++) {
      const p = frames[i].points
      if (!p) continue
      const spot = moverPoint(p, rules, rules.follow === 'sides' ? moment.side : null)
      if (!spot) continue
      ctx.beginPath()
      ctx.arc(...place(view, spot), u * 0.16, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(246, 209, 121, 0.85)'
      ctx.fill()
    }
  }
  const [x, y] = place(view, moment.mover)
  ctx.beginPath()
  ctx.arc(x, y, u * 0.8, 0, Math.PI * 2)
  ctx.strokeStyle = PALETTE.gold
  ctx.lineWidth = u * 0.24
  ctx.stroke()
  ctx.restore()
}

/** Places to try for a badge: straight outward first, then round the joint, then further away. */
const BADGE_SPOTS = [3.2, 5].flatMap((reach) => [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8, 2.5, Math.PI].map((turn) => [turn, reach] as const))

/** Numbered badges beside the joints they measure. Numbers match the panel's live list. */
function drawBadges(ctx: CanvasRenderingContext2D, view: View, moment: Moment) {
  const { points, measures } = moment
  if (!points) return
  const u = unitFor(view)
  const r = u * 0.95
  const seen = points.filter((p, i) => ((i >= 11 && i <= 16) || (i >= 23 && i <= 28)) && p.visibility >= MIN_VISIBILITY)
  if (!seen.length) return
  const centre = place(view, {
    x: seen.reduce((a, p) => a + p.x, 0) / seen.length,
    y: seen.reduce((a, p) => a + p.y, 0) / seen.length,
  })
  const placed: Array<readonly [number, number]> = []
  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (const m of measures) {
    if (!m.badge || !m.at) continue
    const [ax, ay] = place(view, m.at)
    const away = Math.atan2(ay - centre[1], ax - centre[0])
    // Step round the joint until the badge is inside the picture and clear of the others.
    let spot: readonly [number, number] = [ax, ay]
    for (const [turn, reach] of BADGE_SPOTS) {
      spot = [ax + Math.cos(away + turn) * u * reach, ay + Math.sin(away + turn) * u * reach]
      const inside =
        spot[0] > view.x + r * 1.3 && spot[0] < view.x + view.width - r * 1.3 &&
        spot[1] > view.y + r * 1.3 && spot[1] < view.y + view.height - r * 1.3
      if (inside && placed.every((q) => Math.hypot(q[0] - spot[0], q[1] - spot[1]) > r * 2.4)) break
    }
    placed.push(spot)
    const color = STATUS_COLOR[m.status]
    ctx.strokeStyle = color
    ctx.lineWidth = u * 0.14
    ctx.beginPath()
    ctx.moveTo(ax, ay)
    ctx.lineTo(...spot)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(...spot, r, 0, Math.PI * 2)
    ctx.fillStyle = color
    ctx.fill()
    ctx.strokeStyle = PALETTE.base
    ctx.lineWidth = u * 0.16
    ctx.stroke()
    ctx.fillStyle = PALETTE.base
    ctx.font = font(u * 1.15, 700)
    ctx.fillText(String(m.badge), spot[0], spot[1] + u * 0.07)
  }
  ctx.restore()
}

/** Score and cue on the picture itself, for small screens where the panel is out of view. */
function drawCompactReadout(ctx: CanvasRenderingContext2D, view: View, analysis: Analysis, moment: Moment) {
  const u = unitFor(view)
  const { last, current } = moment
  ctx.save()
  const w = u * 6
  const x = view.x + view.width - w - u * 0.7
  const y = view.y + u * 0.7
  ctx.fillStyle = 'rgba(28, 2, 4, 0.78)'
  ctx.beginPath()
  ctx.roundRect(x, y, w, u * 4.4, u * 0.4)
  ctx.fill()
  ctx.textAlign = 'right'
  ctx.fillStyle = PALETTE.ivory
  ctx.font = font(u * 2.8, 700, 'display')
  ctx.fillText(last && analysis.reliable ? String(last.score) : '–', x + w - u * 0.6, y + u * 2.6)
  ctx.fillStyle = PALETTE.label
  ctx.font = font(u * 0.9)
  ctx.fillText(last ? `Rep ${last.number} score` : 'No reps yet', x + w - u * 0.6, y + u * 3.8)

  const fault = last?.fault && moment.t - last.end < 2.5
  const text = fault ? last.cue : current ? `Rep ${current.number}: ${phaseName(EXERCISES[analysis.exercise], current.phase)}` : moment.points ? null : 'Looking for you in the frame'
  if (text) {
    ctx.font = font(u * 1.05, 600)
    const bw = Math.min(view.width - u * 1.4, ctx.measureText(text).width + u * 1.6)
    const by = view.y + view.height - u * 2.9
    ctx.beginPath()
    ctx.roundRect(view.x + u * 0.7, by, bw, u * 2.2, u * 0.3)
    ctx.fillStyle = fault ? PALETTE.fault : 'rgba(28, 2, 4, 0.78)'
    ctx.fill()
    ctx.fillStyle = fault ? PALETTE.base : PALETTE.ivory
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, view.x + u * 1.5, by + u * 1.15, bw - u * 1.6)
  }
  ctx.restore()
}

/** Draws the body overlay for one moment. Does not clear the canvas. */
export function renderOverlay(
  ctx: CanvasRenderingContext2D, view: View, frames: PoseFrame[], analysis: Analysis, moment: Moment, compact: boolean,
) {
  ctx.save()
  ctx.beginPath()
  ctx.rect(view.x, view.y, view.width, view.height)
  ctx.clip()
  if (moment.points) {
    drawReferenceLine(ctx, view, analysis, moment)
    if (moment.current && moment.baseline) drawGhost(ctx, view, moment.baseline)
    const rules = EXERCISES[analysis.exercise]
    const active: readonly Side[] = 'height' in rules.signal || moment.current?.side === 'both' ? SIDES : [moment.side]
    drawSkeleton(ctx, view, moment.points, rules, [...active])
    for (const side of active) drawJointArc(ctx, view, moment.points, rules, side, false)
    drawTrail(ctx, view, frames, analysis, moment)
    drawBadges(ctx, view, moment)
  }
  if (compact) drawCompactReadout(ctx, view, analysis, moment)
  ctx.restore()
}

/** Matches the canvas's backing store to its CSS size and returns a cleared context in CSS pixels. */
export function fitCanvas(canvas: HTMLCanvasElement, width: number, height: number): CanvasRenderingContext2D | null {
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const w = Math.round(width * dpr)
  const h = Math.round(height * dpr)
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w
    canvas.height = h
  }
  const ctx = canvas.getContext('2d')
  ctx?.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx?.clearRect(0, 0, width, height)
  return ctx
}
