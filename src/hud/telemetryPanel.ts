import type { Analysis, Check, Phase, Rep } from './analyzer'
import { EXERCISES, type ExerciseRules } from './exerciseRules'
import { font, STATUS_COLOR } from './hudRenderer'
import type { Moment } from './live'
import { PALETTE } from './palette'

/** The panel is laid out in units; these are its natural sizes. */
const COLUMN = { width: 22, height: 71 }
const DOUBLE = { width: 47, height: 38 }
const WAVE_WINDOW_S = 10
const PHASES: Array<Phase | null> = [null, 'out', 'turn', 'back']
const WAITING = '#96604A'

interface Rect {
  x: number
  y: number
  width: number
  height: number
}

/** Small drawing kit for one column: tracks the cursor and converts units to pixels. */
class Column {
  y: number
  readonly ctx: CanvasRenderingContext2D
  readonly x: number
  readonly w: number
  readonly u: number

  constructor(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, u: number) {
    this.ctx = ctx
    this.x = x
    this.y = y
    this.w = w
    this.u = u
  }

  /** Writes text with its baseline `dy` units below the cursor, shrinking it to `maxWidth` if needed. */
  text(value: string, dx: number, dy: number, size: number, color: string = PALETTE.ivory, weight = 500, align: CanvasTextAlign = 'left', maxWidth?: number, face: 'display' | 'text' = 'text') {
    const { ctx, u } = this
    ctx.font = font(size * u, weight, face)
    ctx.fillStyle = color
    ctx.textAlign = align
    ctx.textBaseline = 'alphabetic'
    ctx.fillText(value, this.x + dx, this.y + dy * u, maxWidth)
    return Math.min(ctx.measureText(value).width, maxWidth ?? Infinity)
  }

  box(dx: number, dy: number, w: number, h: number, fill: string | null, stroke?: string) {
    const { ctx, u } = this
    ctx.beginPath()
    ctx.roundRect(this.x + dx, this.y + dy * u, w, h * u, u * 0.18)
    if (fill) {
      ctx.fillStyle = fill
      ctx.fill()
    }
    if (stroke) {
      ctx.strokeStyle = stroke
      ctx.lineWidth = Math.max(1, u * 0.12)
      ctx.stroke()
    }
  }

  /** Small dragon scale: filled once a check has passed, hollow otherwise. */
  scale(dx: number, dy: number, filled: boolean, color: string) {
    const { ctx, u } = this
    const [x, y, w, h] = [this.x + dx, this.y + dy * u, u * 0.95, u * 0.8]
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + w * 0.4, y)
    ctx.quadraticCurveTo(x + w, y + h * 0.1, x + w, y + h / 2)
    ctx.quadraticCurveTo(x + w, y + h * 0.9, x + w * 0.4, y + h)
    ctx.lineTo(x, y + h)
    ctx.closePath()
    if (filled) {
      ctx.fillStyle = PALETTE.lacquer
      ctx.fill()
    }
    ctx.strokeStyle = color
    ctx.lineWidth = Math.max(1, u * 0.12)
    ctx.stroke()
  }

  heading(left: string, right?: string) {
    this.text(left, 0, 1.2, 1.1, PALETTE.ivory, 650)
    if (right) this.text(right, this.w, 1.2, 0.9, PALETTE.label, 400, 'right')
    this.y += this.u * 1.9
  }
}

/** The rep the panel is describing: the one in progress, or the last one finished. */
function focusRep(analysis: Analysis, moment: Moment): { number: number; rep: Rep | null } {
  if (moment.current) {
    const { number } = moment.current
    return { number, rep: analysis.reps.find((r) => r.number === number) ?? null }
  }
  return { number: moment.last?.number ?? 0, rep: moment.last }
}

const isReady = (check: { readyAt: number }, t: number) => t >= check.readyAt

function header(c: Column, analysis: Analysis, moment: Moment) {
  const rules = EXERCISES[analysis.exercise]
  const { number } = focusRep(analysis, moment)
  let outOf = 0
  let scoreWidth = 0
  if (moment.last && analysis.reliable) {
    outOf = c.text('/100', c.w, 3, 1, PALETTE.glow, 500, 'right')
    scoreWidth = c.text(String(moment.last.score), c.w - outOf - c.u * 0.3, 3, 4, PALETTE.ivory, 700, 'right', undefined, 'display')
  }
  c.text(rules.name, 0, 3, 2.35, PALETTE.ivory, 700, 'left', c.w - outOf - scoreWidth - c.u * 1.2, 'display')
  c.y += c.u * 3.5
  const view = analysis.view ? `${analysis.view === 'angled' ? 'Angled' : analysis.view === 'side' ? 'Side' : 'Front'} view` : ''
  const total = analysis.pending ? '' : ` of ${analysis.reps.length}`
  c.text([view, number ? `rep ${number}${total}` : `${analysis.reps.length || 'no'} reps`].filter(Boolean).join(', '), 0, 1.1, 1, PALETTE.label)
  c.y += c.u * 2.1
}

function phaseTabs(c: Column, analysis: Analysis, moment: Moment) {
  const names = EXERCISES[analysis.exercise].phaseNames
  const gap = c.u * 0.35
  const w = (c.w - gap * 3) / 4
  const now = moment.current?.phase ?? null
  names.forEach((name, i) => {
    const on = PHASES[i] === now
    c.box(i * (w + gap), 0, w, 2, on ? (now === 'turn' ? PALETTE.ivory : PALETTE.gold) : PALETTE.line)
    c.text(name, i * (w + gap) + w / 2, 1.36, 1, on ? PALETTE.base : PALETTE.label, on ? 650 : 450, 'center', w - c.u * 0.3)
  })
  c.y += c.u * 2.5
}

function repCards(c: Column, analysis: Analysis, moment: Moment) {
  const { reps } = analysis
  const { number } = focusRep(analysis, moment)
  const shown = 4
  const first = Math.max(0, Math.min(Math.max(0, reps.length - shown), number - 3))
  const gap = c.u * 0.35
  const w = (c.w - gap * (shown - 1)) / shown
  for (let i = 0; i < shown; i++) {
    const rep: Rep | undefined = reps[first + i]
    const x = i * (w + gap)
    const label = first + i + 1
    const isFocus = label === number
    if (!rep && !isFocus) {
      c.box(x, 0, w, 3.7, null, PALETTE.line)
      continue
    }
    const finished = rep && moment.t >= rep.end
    c.box(x, 0, w, 3.7, isFocus ? 'rgba(246, 209, 121, 0.14)' : PALETTE.panel, isFocus ? PALETTE.gold : PALETTE.line)
    c.text(`Rep ${label}`, x + c.u * 0.4, 1.05, 0.8, PALETTE.label)
    c.text(finished && analysis.reliable ? String(rep.score) : '–', x + w - c.u * 0.4, 2.65, 1.9, PALETTE.ivory, 700, 'right', undefined, 'display')
    const checks = rep?.checks ?? []
    const inner = w - c.u * 0.8
    const step = inner / Math.max(1, checks.length)
    checks.forEach((check, k) => {
      c.box(x + c.u * 0.4 + k * step, 3, step - c.u * 0.12, 0.32, isReady(check, moment.t) ? STATUS_COLOR[check.status] : PALETTE.line)
    })
  }
  c.y += c.u * 4.5
}

const waveLabel = ({ mover }: ExerciseRules) => (mover.across ? `${mover.name} pulled in` : `${mover.name.replace(/s$/, '')} height above the bottom`)

function wave(c: Column, analysis: Analysis, moment: Moment) {
  const { ctx, u } = c
  const { scale } = analysis
  const samples = (moment.current?.side ?? moment.last?.side) === undefined
    ? analysis.tracks[0]?.samples
    : (analysis.tracks.find((k) => k.side === (moment.current?.side ?? moment.last?.side)) ?? analysis.tracks[0])?.samples
  const end = samples?.at(-1)?.t ?? 0
  c.heading(waveLabel(EXERCISES[analysis.exercise]), `${moment.t.toFixed(1)} of ${end.toFixed(1)} s`)
  if (!samples?.length) {
    c.y += u * 9
    return
  }
  const span = Math.min(WAVE_WINDOW_S, Math.max(end, 1))
  const from = Math.max(0, Math.min(end - span, moment.t - span * 0.6))
  const left = c.x + u * 1.9
  const w = c.w - u * 1.9
  const px = (t: number) => left + ((t - from) / span) * w
  const top = c.y
  const h = u * 5.8
  const highest = samples.reduce((m, s) => Math.max(m, s.height ?? 0), 0.02) * 1.08
  const py = (v: number) => top + h - (v / highest) * h
  const unit = scale.cmPerUnit ? 1 / scale.cmPerUnit : scale.torso / 100
  c.text(String(Math.round(highest / unit)), u * 1.6, 0.7, 0.8, PALETTE.label, 400, 'right')
  c.text('0', u * 1.6, 5.8, 0.8, PALETTE.label, 400, 'right')

  ctx.save()
  ctx.beginPath()
  ctx.rect(left, top, w, u * 9)
  ctx.clip()
  for (const rep of analysis.reps) {
    if (rep.end < from || rep.start > from + span) continue
    ctx.fillStyle = 'rgba(246, 209, 121, 0.07)'
    ctx.fillRect(px(rep.start), top, px(rep.end) - px(rep.start), h)
    ctx.fillStyle = 'rgba(255, 240, 201, 0.12)'
    ctx.fillRect(px(rep.turnStart), top, px(rep.turnEnd) - px(rep.turnStart), h)
    ctx.fillStyle = PALETTE.label
    ctx.font = font(u * 0.8)
    ctx.textAlign = 'left'
    ctx.fillText(String(rep.number), px(rep.start) + u * 0.25, top + u * 0.9)
  }
  const trace = (until: number, after: number) => {
    let lastX: number | null = null
    let firstX: number | null = null
    ctx.beginPath()
    for (const s of samples) {
      if (s.t < from - 0.2 || s.t > until || s.t < after) continue
      if (s.height === null) continue
      const x = px(s.t)
      if (lastX === null) {
        firstX = x
        ctx.moveTo(x, py(s.height))
      } else ctx.lineTo(x, py(s.height))
      lastX = x
    }
    return { firstX, lastX }
  }
  trace(from + span + 0.2, moment.t)
  ctx.strokeStyle = WAITING
  ctx.lineWidth = u * 0.12
  ctx.stroke()
  const { firstX, lastX } = trace(moment.t, -1)
  ctx.strokeStyle = PALETTE.gold
  ctx.lineWidth = u * 0.2
  ctx.lineJoin = 'round'
  ctx.stroke()
  if (firstX !== null && lastX !== null) {
    ctx.lineTo(lastX, top + h)
    ctx.lineTo(firstX, top + h)
    ctx.fillStyle = 'rgba(246, 209, 121, 0.22)'
    ctx.fill()
  }

  // Speed strip: gold going up, ivory coming down.
  const floor = top + u * 8
  const fastest = samples.reduce((m, s) => Math.max(m, Math.abs(s.speed ?? 0)), 0.01)
  for (let i = 1; i < samples.length; i++) {
    const [a, b] = [samples[i - 1], samples[i]]
    if (b.t > moment.t || b.t < from || a.speed === null || b.speed === null) continue
    ctx.fillStyle = b.speed >= 0 ? PALETTE.gold : 'rgba(233, 207, 166, 0.75)'
    ctx.beginPath()
    ctx.moveTo(px(a.t) - 0.3, floor)
    ctx.lineTo(px(a.t) - 0.3, floor - (Math.abs(a.speed) / fastest) * u * 1.7)
    ctx.lineTo(px(b.t) + 0.3, floor - (Math.abs(b.speed) / fastest) * u * 1.7)
    ctx.lineTo(px(b.t) + 0.3, floor)
    ctx.fill()
  }
  ctx.fillStyle = PALETTE.ivory
  ctx.fillRect(px(moment.t) - u * 0.06, top, u * 0.12, u * 8)
  if (moment.sample?.height != null) {
    ctx.beginPath()
    ctx.arc(px(moment.t), py(moment.sample.height), u * 0.4, 0, Math.PI * 2)
    ctx.fillStyle = PALETTE.gold
    ctx.fill()
    ctx.strokeStyle = PALETTE.base
    ctx.lineWidth = u * 0.14
    ctx.stroke()
  }
  ctx.restore()
  ctx.fillStyle = PALETTE.line
  ctx.fillRect(left, top + h, w, Math.max(1, u * 0.08))
  c.text('Speed', 0, 7.7, 0.8, PALETTE.label, 400, 'left', u * 1.8)
  c.y += u * 9
}

function speedNow(c: Column, analysis: Analysis, moment: Moment) {
  const { ctx, u } = c
  const { cmPerUnit } = analysis.scale
  const raw = moment.sample?.speed ?? null
  const { name: mover, across } = EXERCISES[analysis.exercise].mover
  // Below this, landmark jitter is all there is.
  const still = raw === null || Math.abs(raw) * (cmPerUnit ?? 200) < 4
  const value = cmPerUnit === null ? '–' : raw === null ? '–' : ((Math.abs(raw) * cmPerUnit) / 100).toFixed(2)
  const w = c.text(value, 0, 3.2, 4, PALETTE.ivory, 700, 'left', undefined, 'display')
  if (cmPerUnit !== null) c.text('m/s', w + u * 0.5, 3.2, 1.1, PALETTE.ivory, 600)
  const x = c.x + w + u * 1.5
  if (!still && cmPerUnit !== null) {
    const up = raw > 0
    const y = c.y + u * 0.6
    ctx.beginPath()
    ctx.moveTo(x - u * 0.8, up ? y + u * 1.2 : y)
    ctx.lineTo(x + u * 0.8, up ? y + u * 1.2 : y)
    ctx.lineTo(x, up ? y : y + u * 1.2)
    ctx.closePath()
    ctx.fillStyle = up ? PALETTE.gold : PALETTE.label
    ctx.fill()
  }
  const tx = w + u * 3.6
  c.text(`${mover} speed now`, tx, 1.5, 0.95, PALETTE.label, 450, 'left', c.w - tx)
  c.text(
    cmPerUnit === null ? 'Add your height for m/s' : still ? `${mover} still` : raw > 0 ? `${mover} ${across ? 'pulling' : 'rising'}` : `${mover} ${across ? 'returning' : 'lowering'}`,
    tx, 2.9, 1.05, PALETTE.glow, 600, 'left', c.w - tx,
  )
  c.y += u * 4.5
}

/** Splits a cue over at most two lines. */
function wrapText(ctx: CanvasRenderingContext2D, value: string, width: number): string[] {
  // Keep a number with its unit.
  const words = value.replace(/(\d) (s|cm)\b/g, '$1\u00A0$2').split(' ')
  let line = ''
  const lines: string[] = []
  for (const word of words) {
    const next = line ? `${line} ${word}` : word
    if (line && ctx.measureText(next).width > width && lines.length === 0) {
      lines.push(line)
      line = word
    } else line = next
  }
  return [...lines, line]
}

function cueBar(c: Column, moment: Moment) {
  const { ctx, u } = c
  const { last } = moment
  const text = last ? last.cue : moment.current ? 'First rep under way' : 'Waiting for the first rep'
  ctx.font = font(u * 1.12, 650)
  const lines = wrapText(ctx, text, c.w - u * 1.4)
  const fill = !last ? PALETTE.line : last.fault ? PALETTE.fault : PALETTE.gold
  c.box(0, 0, c.w, 3.7, fill)
  const start = lines.length === 1 ? 2.25 : 1.6
  lines.forEach((line, i) => c.text(line, u * 0.7, start + i * 1.4, 1.12, last ? PALETTE.base : PALETTE.label, 650, 'left', c.w - u * 1.4))
  c.y += u * 4.6
}

function liveList(c: Column, moment: Moment) {
  const { ctx, u } = c
  c.heading('Live', 'now')
  for (const m of moment.measures) {
    const color = STATUS_COLOR[m.status]
    if (m.badge) {
      ctx.beginPath()
      ctx.arc(c.x + u * 0.75, c.y + u * 0.8, u * 0.72, 0, Math.PI * 2)
      ctx.fillStyle = color
      ctx.fill()
      c.text(String(m.badge), u * 0.75, 1.15, 0.95, PALETTE.base, 700, 'center')
    }
    c.text(m.label, u * 2, 1.17, 1.05, PALETTE.ivory)
    c.text(m.value, c.w, 1.25, 1.4, color, 650, 'right', undefined, 'display')
    c.y += u * 1.75
  }
  c.y += u * (0.6 + (5 - moment.measures.length) * 1.75)
}

function checkList(c: Column, analysis: Analysis, moment: Moment) {
  const { u } = c
  const { number, rep } = focusRep(analysis, moment)
  const criteria = Object.values(EXERCISES[analysis.exercise].criteria)
  c.heading(number ? `Rep ${number} checks` : 'Rep checks')
  for (const { label } of criteria) {
    const check: Check | undefined = rep?.checks.find((k) => k.label === label)
    const ready = check && isReady(check, moment.t)
    // A finished rep with no reading means the camera never saw that joint.
    const unseen = rep && !check && moment.t >= rep.end
    const color = ready ? STATUS_COLOR[check.status] : WAITING
    c.scale(u * 0.1, 0.35, ready === true && check?.status === 'pass', color)
    c.text(label, u * 1.5, 1.1, 1, ready ? PALETTE.ivory : PALETTE.label, 450)
    c.text(ready ? check.value : unseen ? 'not seen' : 'waiting', c.w, 1.1, 1, ready ? color : PALETTE.label, ready ? 600 : 400, 'right')
    c.y += u * 1.6
  }
  c.y += u * (0.7 + (8 - criteria.length) * 1.6)
}

function repNumbers(c: Column, analysis: Analysis, moment: Moment) {
  const { u } = c
  const { number, rep } = focusRep(analysis, moment)
  const { cmPerUnit } = analysis.scale
  const { phaseNames, lowersFirst } = EXERCISES[analysis.exercise]
  const [liftName, turnName, lowerName] = [phaseNames[lowersFirst ? 3 : 1], phaseNames[2], phaseNames[lowersFirst ? 1 : 3]]
  const metres = (v: number) => (cmPerUnit ? `${((v * cmPerUnit) / 100).toFixed(2)} m/s` : '–')
  const first = analysis.reps[0]
  const change = rep && first?.peakSpeed ? Math.round((rep.peakSpeed / first.peakSpeed - 1) * 100) : 0
  const cells: Array<[string, string, number]> = rep
    ? [
        [`${liftName} time`, `${rep.lift.toFixed(1)} s`, rep.liftDoneAt],
        [`${turnName} time`, `${rep.hold.toFixed(1)} s`, rep.turnEnd],
        [`${lowerName} time`, `${rep.lower.toFixed(1)} s`, rep.lowerDoneAt],
        ['Peak speed', metres(rep.peakSpeed), rep.liftDoneAt],
        ['Average speed', metres(rep.averageSpeed), rep.liftDoneAt],
        ['Peak vs rep 1', rep.number === 1 ? '–' : `${change > 0 ? '+' : change < 0 ? '−' : ''}${Math.abs(change)}%`, rep.liftDoneAt],
      ]
    : [`${liftName} time`, `${turnName} time`, `${lowerName} time`, 'Peak speed', 'Average speed', 'Peak vs rep 1'].map((l) => [l, '–', 0])
  c.heading(number ? `Rep ${number} numbers` : 'Rep numbers')
  const w = c.w / 3
  cells.forEach(([label, value, readyAt], i) => {
    const x = (i % 3) * w
    const dy = Math.floor(i / 3) * 3.1
    c.text(label, x, dy + 0.9, 0.85, PALETTE.label, 400, 'left', w - u * 0.4)
    c.text(moment.t >= readyAt ? value : '–', x, dy + 2.4, 1.4, PALETTE.ivory, 650, 'left', w - u * 0.4, 'display')
  })
  c.y += u * 6.6
}

/** Draws the telemetry panel into `rect`, in one tall column or two side by side. */
export function renderPanel(ctx: CanvasRenderingContext2D, rect: Rect, analysis: Analysis, moment: Moment, layout: 'column' | 'double') {
  const natural = layout === 'column' ? COLUMN : DOUBLE
  const u = Math.min(rect.width / natural.width, rect.height / natural.height)
  ctx.save()
  if (layout === 'column') {
    const c = new Column(ctx, rect.x, rect.y + Math.max(0, (rect.height - natural.height * u) / 2), rect.width, u)
    header(c, analysis, moment)
    phaseTabs(c, analysis, moment)
    repCards(c, analysis, moment)
    wave(c, analysis, moment)
    speedNow(c, analysis, moment)
    cueBar(c, moment)
    liveList(c, moment)
    checkList(c, analysis, moment)
    repNumbers(c, analysis, moment)
  } else {
    const width = natural.width * u
    const x = rect.x + (rect.width - width) / 2
    const y = rect.y + Math.max(0, (rect.height - natural.height * u) / 2)
    const columnWidth = COLUMN.width * u
    const a = new Column(ctx, x, y, columnWidth, u)
    header(a, analysis, moment)
    phaseTabs(a, analysis, moment)
    repCards(a, analysis, moment)
    wave(a, analysis, moment)
    cueBar(a, moment)
    repNumbers(a, analysis, moment)
    const b = new Column(ctx, x + width - columnWidth, y, columnWidth, u)
    speedNow(b, analysis, moment)
    b.y += u * 1.2
    liveList(b, moment)
    b.y += u * 0.6
    checkList(b, analysis, moment)
  }
  ctx.restore()
}
