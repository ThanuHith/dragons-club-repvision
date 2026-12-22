import type { Calibration } from '../vision/calibration'
import {
  distance, JOINTS, LM, median, MIN_VISIBILITY, SIDES, visible, type Point, type PoseFrame, type Side,
} from '../vision/landmarks'
import {
  CRITERIA, EXERCISE_IDS, EXERCISES, FAULT_SHARE, MIN_SAMPLE_RATE, PASS_SHARE, TRACKING_FAIL, TRACKING_WARN,
  type Criterion, type CriterionRule, type ExerciseId, type ExerciseRules, type Measure, type Ramp,
} from './exerciseRules'
import {
  contactHeights, gripPoint, jointCentre, measureBoth, measureSide, torsoLength,
  type Quantities, type Quantity, type XY,
} from './quantities'

/** Every rep moves out from the start, turns, and comes back. */
export type Phase = 'out' | 'turn' | 'back'
export type RepSide = Side | 'both'

type Angles = Record<'elbow' | 'knee' | 'hip', number | null>

export interface RepMetrics {
  /** Joint angles at the start and at the turning point, degrees. */
  start: Angles
  turn: Angles
  /** Raw number behind each check. Lengths are % of torso. */
  measured: Partial<Record<Criterion, number>>
  /** Distance the tracked part moved, in cm when calibrated. */
  travelCm: number | null
}

export type CheckStatus = 'pass' | 'warn' | 'fail'

export interface Check {
  key: Criterion
  label: string
  /** Measured value, ready to show. */
  value: string
  status: CheckStatus
  /** Clip time when this can first be judged. */
  readyAt: number
}

export interface Rep {
  number: number
  side: RepSide
  start: number
  /** Reaches the turning zone, turns, and leaves it. */
  turnStart: number
  turn: number
  turnEnd: number
  end: number
  /** Seconds spent lifting, holding and lowering, whichever order this exercise does them in. */
  lift: number
  hold: number
  lower: number
  /** Clip times when the lift and the lowering are complete. */
  liftDoneAt: number
  lowerDoneAt: number
  score: number
  /** Points lost per criterion. */
  lost: Partial<Record<Criterion, number>>
  /** Main correction, or null for a clean rep. */
  fault: Criterion | null
  cue: string
  checks: Check[]
  /** Fastest and average speed of the lift, frame heights per second. */
  peakSpeed: number
  averageSpeed: number
  metrics: RepMetrics
}

export interface Sample {
  t: number
  /** Movement signal: higher means further into the lift. Null when joints are hidden. */
  value: number | null
  /** Height of the tracked part above the set's lowest point (or distance pulled), in frame heights. */
  height: number | null
  /** Upward (or pulling) speed of the same part, frame heights per second. Negative coming back. */
  speed: number | null
}

export interface Scale {
  /** Typical shoulder-to-hip length, in frame heights. */
  torso: number
  /** Null until a height is entered and enough of the body is seen. */
  cmPerUnit: number | null
}

export interface Analysis {
  exercise: ExerciseId
  reps: Rep[]
  averageScore: number | null
  /** Movements that looked like reps but failed a guard. */
  ignored: Array<{ t: number; reason: string }>
  /** Waveform per tracked side. */
  tracks: Array<{ side: RepSide; samples: Sample[] }>
  mainSide: RepSide
  scale: Scale
  /** A rep still under way at the last frame. Only matters while tracking is running. */
  pending: { side: RepSide; start: number; phase: Phase } | null
  /** Share of frames where the working joints were readable, 0 to 1. */
  tracking: number
  sampleRate: number
  view: 'front' | 'side' | 'angled' | null
  warnings: string[]
  /** False when tracking is too poor to score. */
  reliable: boolean
}

interface Reading {
  t: number
  value: number
  q: Quantities
  /** Position of the tracked part, increasing downward (or away, for cables). Null when hidden. */
  height: number | null
  /** Anchor joint per side. Kept apart, because averaging jumps whenever one side is hidden. */
  anchors: Array<XY | null>
  visibility: number
}

interface Track {
  side: RepSide
  readings: Array<Reading | null>
}

/** Longest dropout inside a rep before that stretch of signal is cut in two. */
const MAX_GAP_S = 0.5
/** Share of the rep's range that counts as the bottom (rest) and top (squeeze) zones. */
const BOTTOM_ZONE = 0.05
const TOP_ZONE = 0.05
/** The return has to cover this much of the way out for the rep to be complete. */
const MIN_RETURN = 0.65
/** Two limbs moving together for this share of a rep are one rep, not two. */
const SAME_REP_OVERLAP = 0.5

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
const ramp = (value: number, { good, bad }: Ramp) => clamp01((value - bad) / (good - bad))

export function judge(value: number, rule: Ramp): CheckStatus {
  const missing = 1 - ramp(value, rule)
  return missing <= PASS_SHARE ? 'pass' : missing <= FAULT_SHARE ? 'warn' : 'fail'
}
const average = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length

// ---------------------------------------------------------------- formatting

/** Formats a length given in frame heights: cm when the scale is known, otherwise % of torso. */
export function formatLength(units: number, { torso, cmPerUnit }: Scale, signed = false): string {
  const value = cmPerUnit ? units * cmPerUnit : (units / torso) * 100
  const text = Math.abs(value) < 10 && cmPerUnit ? value.toFixed(1) : String(Math.round(value))
  const sign = signed && Number(text) > 0 ? '+' : ''
  return `${sign}${text.replace('-', '−')}${cmPerUnit ? ' cm' : '%'}`
}

function formatCriterion(value: number, unit: CriterionRule['unit'], scale: Scale, signed: boolean) {
  if (unit === 'seconds') return `${value.toFixed(1)} s`
  if (unit === 'length') return formatLength((value / 100) * scale.torso, scale, signed)
  return `${Math.round(value)}°`
}

// ---------------------------------------------------------------- reading joints

/** Where the tracked part is. `side` null means both sides as one. */
export function moverPoint(points: Point[], rules: ExerciseRules, side: Side | null): XY | null {
  const { part } = rules.mover
  const sides = side ? [side] : SIDES
  if (part !== 'hand') {
    if (!side) return jointCentre(points, part)
    const p = points[JOINTS[side][part]]
    return p.visibility >= MIN_VISIBILITY ? p : null
  }
  const grips = sides
    .filter((s) => visible(points, JOINTS[s].elbow, JOINTS[s].wrist))
    .map((s) => gripPoint(points[JOINTS[s].elbow], points[JOINTS[s].wrist]))
  if (!grips.length) return null
  return { x: average(grips.map((p) => p.x)), y: average(grips.map((p) => p.y)) }
}

function moverHeight(points: Point[], rules: ExerciseRules, side: Side | null): number | null {
  const at = moverPoint(points, rules, side)
  if (!at) return null
  if (!rules.mover.across) return at.y
  const hips = jointCentre(points, 'hip')
  return hips && Math.abs(at.x - hips.x)
}

/** Anchor joint on each side in play, null where hidden. */
export const anchorPoints = (points: Point[], rules: ExerciseRules, side: Side | null): Array<XY | null> =>
  (side ? [side] : SIDES).map((s) => {
    const p = points[JOINTS[s][rules.anchor.joint]]
    return p.visibility >= MIN_VISIBILITY ? p : null
  })

const limbVisibility = (points: Point[], rules: ExerciseRules, side: Side) =>
  Math.min(...rules.arc.map((joint) => points[JOINTS[side][joint]].visibility))

function readAngle(frame: PoseFrame, rules: ExerciseRules, side: Side, torso: number): Reading | null {
  const { points, t } = frame
  if (!points || !('angle' in rules.signal)) return null
  const q = measureSide(points, side, torso)
  const angle = q[rules.signal.angle]
  if (angle === null) return null
  return {
    t,
    value: rules.signal.opens ? angle : 180 - angle,
    q,
    height: moverHeight(points, rules, side),
    anchors: anchorPoints(points, rules, side),
    visibility: limbVisibility(points, rules, side),
  }
}

function readHeight(frame: PoseFrame, rules: ExerciseRules, torso: number, contact: number | null): Reading | null {
  const { points, t } = frame
  if (!points || contact === null || !('height' in rules.signal)) return null
  const at = jointCentre(points, rules.signal.height)
  if (!at) return null
  const above = ((contact - at.y) / torso) * 100
  const { from } = rules.signal
  const gaps = SIDES.map((s) => points[JOINTS[s][from]])
    .filter((p) => p.visibility >= MIN_VISIBILITY)
    .map((p) => (Math.abs(p.y - contact) / torso) * 100)
  return {
    t,
    value: rules.signal.rises ? above : -above,
    q: { ...measureBoth(points, torso), aboveContact: above, contactGap: gaps.length ? Math.min(...gaps) : null },
    height: moverHeight(points, rules, null),
    anchors: anchorPoints(points, rules, null),
    visibility: Math.max(...SIDES.map((s) => limbVisibility(points, rules, s))),
  }
}

/** Replaces single-frame spikes with their neighbours' middle value, leaving real motion alone. */
function despike(readings: Array<Reading | null>): Array<Reading | null> {
  return readings.map((r, i) => {
    const [a, b] = [readings[i - 1], readings[i + 1]]
    return r && a && b ? { ...r, value: median([a.value, r.value, b.value])! } : r
  })
}

function buildTracks(frames: PoseFrame[], rules: ExerciseRules, torso: number): Track[] {
  if ('height' in rules.signal) {
    const contacts = contactHeights(frames, rules.signal.from)
    return [{ side: 'both', readings: despike(frames.map((f, i) => readHeight(f, rules, torso, contacts[i]))) }]
  }
  const tracks = SIDES.map((side): Track => ({ side, readings: despike(frames.map((f) => readAngle(f, rules, side, torso))) }))
  if (rules.follow === 'sides') return tracks
  // Both sides work as one, so follow the one the camera sees best. Mixing them would add jumps.
  const seen = ({ readings }: Track) => readings.reduce((sum, r) => sum + (r?.visibility ?? 0), 0)
  return [seen(tracks[0]) >= seen(tracks[1]) ? tracks[0] : tracks[1]]
}

// ---------------------------------------------------------------- finding reps

/** Splits a track wherever the joints were hidden too long to trust the motion in between. */
function continuousRuns(readings: Array<Reading | null>): Reading[][] {
  const runs: Reading[][] = []
  let current: Reading[] = []
  for (const r of readings) {
    if (!r) continue
    if (current.length && r.t - current[current.length - 1].t > MAX_GAP_S) {
      runs.push(current)
      current = []
    }
    current.push(r)
  }
  if (current.length) runs.push(current)
  return runs
}

interface Swing {
  valley: number
  peak: number
  /** Lowest point after the peak so far. */
  after: number
}

/** Turning points with hysteresis: a peak or valley only counts once the signal moves `minRom` away. */
function findSwings(run: Reading[], minRom: number): Swing[] {
  const swings: Swing[] = []
  let valley = 0
  let peak = -1 // -1 while still looking for a rise
  let after = -1
  for (let i = 1; i < run.length; i++) {
    const v = run[i].value
    if (peak < 0) {
      if (v < run[valley].value) valley = i
      else if (v - run[valley].value >= minRom) peak = i
    } else if (after < 0) {
      if (v > run[peak].value) peak = i
      else if (run[peak].value - v >= minRom * 0.6) after = i
    } else if (v < run[after].value) {
      after = i
    } else if (v - run[after].value >= minRom * 0.6) {
      swings.push({ valley, peak, after })
      valley = after
      peak = i
      after = -1
    }
  }
  if (peak >= 0) swings.push({ valley, peak, after })
  return swings
}

/** Time the signal crosses `level` between two neighbouring samples. */
function crossing(a: Reading, b: Reading, level: number): number {
  const span = b.value - a.value
  return span === 0 ? b.t : a.t + clamp01((level - a.value) / span) * (b.t - a.t)
}

interface Phases {
  start: number
  turnStart: number
  turn: number
  turnEnd: number
  end: number
}

function timePhases(run: Reading[], { valley, peak, after }: Swing): Phases {
  const top = run[peak].value
  const rise = top - run[valley].value
  const fall = top - run[after].value
  const startLevel = run[valley].value + rise * BOTTOM_ZONE
  const endLevel = run[after].value + fall * BOTTOM_ZONE
  const topLevel = top - Math.min(rise, fall) * TOP_ZONE
  let i = peak
  while (i > valley && run[i - 1].value > topLevel) i--
  const turnStart = i > valley ? crossing(run[i - 1], run[i], topLevel) : run[i].t
  while (i > valley && run[i - 1].value > startLevel) i--
  const start = i > valley ? crossing(run[i - 1], run[i], startLevel) : run[i].t
  let k = peak
  while (k < after && run[k + 1].value > topLevel) k++
  const turnEnd = k < after ? crossing(run[k], run[k + 1], topLevel) : run[k].t
  while (k < after && run[k + 1].value > endLevel) k++
  const end = k < after ? crossing(run[k], run[k + 1], endLevel) : run[k].t
  return { start, turnStart, turn: run[peak].t, turnEnd, end }
}

/** True while the lifter is still coming back at the newest frame, so the rep cannot be scored yet. */
function stillReturning(run: Reading[], { peak, after }: Swing): boolean {
  const newest = run[run.length - 1]
  if (after < 0 || newest.t - run[after].t > 0.1) return false
  const earlier = run.findLast((r) => newest.t - r.t >= 0.15)
  return earlier !== undefined && earlier.value - newest.value > (run[peak].value - newest.value) * 0.05
}

/** Neither half of a rep can be quicker than this. */
const MIN_HALF_S = 0.18

const middleOf = (readings: Reading[]): Quantities => {
  const out = { ...readings[0].q }
  for (const key of Object.keys(out) as Quantity[]) {
    out[key] = median(readings.flatMap((r) => (r.q[key] === null ? [] : [r.q[key]])))
  }
  return out
}

const near = (run: Reading[], at: Reading, window: number) => run.filter((r) => Math.abs(r.t - at.t) <= window)

/** Reasons a movement is not a rep of this exercise: rack work, picking up weights, partial moves. */
function rejectReason(rules: ExerciseRules, run: Reading[], swing: Swing, p: Phases, torso: number, view: View): string | null {
  if (swing.after < 0) return 'Not finished when the clip or tracking ended'
  const out = run[swing.peak].value - run[swing.valley].value
  const back = run[swing.peak].value - run[swing.after].value
  if (back < out * MIN_RETURN) return 'Never returned to the start position'
  if (back > out / (MIN_RETURN * 0.7)) return 'Did not begin from the start position'
  if (p.end - p.start < rules.minRepSeconds) return 'Too quick to be a rep'
  if (p.end - p.start > rules.maxRepSeconds) return 'Too slow to be a single rep'
  if (p.turnStart - p.start < MIN_HALF_S || p.end - p.turnEnd < MIN_HALF_S) return 'Too sudden to be a rep'
  const context = {
    start: middleOf(near(run, run[swing.valley], 0.15)),
    turn: middleOf(near(run, run[swing.peak], 0.15)),
    middle: middleOf(run.slice(swing.valley, swing.after + 1)),
    anchorShift: anchorShift(rules, run.slice(swing.valley, swing.after + 1), torso),
    view,
  }
  if ('height' in rules.signal && (context.middle.contactGap ?? 0) > 40) {
    return rules.signal.from === 'wrist' ? 'Hands moved, so not this exercise' : 'Feet moved, so not this exercise'
  }
  return rules.gates.find((gate) => !gate.ok(context))?.reason ?? null
}

// ---------------------------------------------------------------- scoring

/** Range a value covers, ignoring the odd outlier frame. */
function spread(values: number[]): number | null {
  if (values.length < 3) return null
  const sorted = [...values].sort((a, b) => a - b)
  const at = (q: number) => sorted[Math.round(q * (sorted.length - 1))]
  return at(0.95) - at(0.05)
}

type Candidate = Omit<Rep, 'number'> & { visibility: number }

/** Upward speed at each reading, from a slope over roughly a tenth of a second either side. */
function speeds(readings: Array<Reading | null>): Array<number | null> {
  return readings.map((r, i) => {
    if (!r) return null
    let a = i
    let b = i
    while (a > 0 && readings[a - 1] && r.t - readings[a - 1]!.t <= 0.09) a--
    while (b < readings.length - 1 && readings[b + 1] && readings[b + 1]!.t - r.t <= 0.09) b++
    const [from, to] = [readings[a]!, readings[b]!]
    if (from.height === null || to.height === null || to.t <= from.t) return null
    return (from.height - to.height) / (to.t - from.t)
  })
}

const MISREAD_FOOT = 40

/** How far the anchor joint strays from where it was when the rep began, % of torso. */
function anchorShift(rules: ExerciseRules, inRep: Reading[], torso: number): number | null {
  const shifts = inRep[0].anchors.flatMap((_, side) => {
    const spots = inRep.flatMap((r) => r.anchors[side] ?? [])
    if (spots.length < Math.max(3, inRep.length * 0.6)) return []
    const moved = spots.map((p) => anchorDistance(rules, spots[0], p)).sort((a, b) => a - b)
    return [quantile(moved, 0.9)]
  })
  if (!shifts.length) return null
  // The far side is often misread, so believe the steadier one.
  const shift = (Math.min(...shifts) / torso) * 100
  // Feet that slide this far and come back were misread in poor light, not moved.
  return rules.anchor.joint === 'ankle' && shift > MISREAD_FOOT ? null : shift
}

export function anchorDistance({ anchor }: ExerciseRules, from: XY, to: XY): number {
  if (anchor.along === 'up') return Math.max(0, from.y - to.y)
  if (anchor.along === 'sideways') return Math.abs(to.x - from.x)
  return Math.hypot(to.x - from.x, to.y - from.y)
}

/** Value at share `q` through a sorted list. */
const quantile = (sorted: number[], q: number) => sorted[Math.round(q * (sorted.length - 1))]

interface RepContext {
  rules: ExerciseRules
  run: Reading[]
  inRep: Reading[]
  swing: Swing
  p: Phases
  torso: number
  times: { lift: number; hold: number; lower: number }
  liftDoneAt: number
  lowerDoneAt: number
}

/** Works out one criterion's number and when in the clip it becomes known. */
function takeMeasure(m: Measure, c: RepContext): { value: number | null; readyAt: number } {
  const { run, inRep, swing, p } = c
  const sorted = (of: Quantity, from: Reading[]) =>
    from.flatMap((r) => (r.q[of] === null ? [] : [r.q[of]])).sort((a, b) => a - b)
  switch (m.at) {
    case 'start':
    case 'finish': {
      // About the most open (or closed) moment around the start, less any outlier frame.
      const values = sorted(m.of, near(run, run[m.at === 'start' ? swing.valley : swing.after], 0.35))
      const value = values.length ? quantile(values, m.pick === 'open' ? 0.85 : 0.15) : null
      return { value, readyAt: m.at === 'start' ? p.start : p.end }
    }
    case 'turn': {
      const values = m.best
        ? sorted(m.of, inRep.filter((r) => r.t >= p.turnStart - 0.05 && r.t <= p.turnEnd + 0.05))
        : sorted(m.of, near(run, run[swing.peak], 0.12))
      return { value: values.length ? quantile(values, m.best ? 0.9 : 0.5) : null, readyAt: p.turnEnd }
    }
    case 'drift':
      return { value: spread(inRep.flatMap((r) => (r.q[m.of] === null ? [] : [r.q[m.of]!]))), readyAt: p.end }
    case 'lowest':
    case 'highest': {
      const values = sorted(m.of, inRep)
      return { value: values.length < 3 ? null : quantile(values, m.at === 'lowest' ? 0.08 : 0.92), readyAt: p.end }
    }
    case 'anchor':
      return { value: anchorShift(c.rules, inRep, c.torso), readyAt: p.end }
    case 'time':
      return {
        value: c.times[m.of],
        readyAt: m.of === 'hold' ? p.turnEnd : m.of === 'lift' ? c.liftDoneAt : c.lowerDoneAt,
      }
  }
}

const anglesNear = (run: Reading[], at: Reading): Angles => {
  const { elbow, knee, hip } = middleOf(near(run, at, 0.12))
  return { elbow, knee, hip }
}

function scoreRep(
  rules: ExerciseRules, side: RepSide, run: Reading[], swing: Swing, p: Phases, scale: Scale, view: View,
): Candidate | null {
  const inRep = run.filter((r) => r.t >= p.start && r.t <= p.end)
  const outTime = p.turnStart - p.start
  const backTime = p.end - p.turnEnd
  const times = {
    lift: rules.lowersFirst ? backTime : outTime,
    hold: p.turnEnd - p.turnStart,
    lower: rules.lowersFirst ? outTime : backTime,
  }
  const liftDoneAt = rules.lowersFirst ? p.end : p.turnStart
  const lowerDoneAt = rules.lowersFirst ? p.turnStart : p.end
  const context: RepContext = { rules, run, inRep, swing, p, torso: scale.torso, times, liftDoneAt, lowerDoneAt }

  // Criteria the camera could not see are left out and the rest rescaled, not guessed.
  let available = 0
  let earned = 0
  let fault: Criterion | null = null
  let cue = 'Clean rep, keep that tempo'
  const lost: Rep['lost'] = {}
  const measured: RepMetrics['measured'] = {}
  const checks: Check[] = []
  for (const key of CRITERIA) {
    const rule = rules.criteria[key]
    if (!rule || (rule.needs && view && view !== 'angled' && view !== rule.needs)) continue
    const { value, readyAt } = takeMeasure(rule.measure, context)
    if (value === null) continue
    measured[key] = value
    const share = ramp(value, rule.ramp)
    const missing = 1 - share
    const points = rule.weight * missing
    available += rule.weight
    earned += rule.weight * share
    lost[key] = points
    const text = formatCriterion(value, rule.unit, scale, rule.measure.at === 'turn')
    checks.push({ key, label: rule.label, value: text, readyAt, status: judge(value, rule.ramp) })
    if (missing > FAULT_SHARE && points > (fault ? lost[fault]! : 0)) {
      fault = key
      cue = rule.cue(text)
    }
  }
  if (!available) return null

  const [liftFrom, liftTo] = rules.lowersFirst ? [p.turnEnd, p.end] : [p.start, p.turnStart]
  const lifting = run.filter((r) => r.t >= liftFrom - 0.02 && r.t <= liftTo + 0.02)
  const pace = speeds(lifting).flatMap((v) => (v === null ? [] : [Math.abs(v)]))
  const heights = inRep.flatMap((r) => (r.height === null ? [] : [r.height]))
  const covered = lifting.flatMap((r) => (r.height === null ? [] : [r.height]))
  return {
    side, ...p, ...times, liftDoneAt, lowerDoneAt,
    score: Math.round((earned / available) * 100),
    lost, fault, cue, checks,
    peakSpeed: pace.length ? Math.max(...pace) : 0,
    averageSpeed: covered.length && times.lift > 0 ? Math.abs(covered[0] - covered[covered.length - 1]) / times.lift : 0,
    metrics: {
      start: anglesNear(run, run[swing.valley]),
      turn: anglesNear(run, run[swing.peak]),
      measured,
      travelCm: scale.cmPerUnit && heights.length ? (Math.max(...heights) - Math.min(...heights)) * scale.cmPerUnit : null,
    },
    visibility: average(inRep.map((r) => r.visibility)),
  }
}

/** Joins left and right reps that happened together. Alternating sides stay separate reps. */
function mergeSides(candidates: Candidate[]): Candidate[] {
  const merged: Candidate[] = []
  for (const c of [...candidates].sort((a, b) => a.start - b.start)) {
    const twin = merged.findIndex((m) => {
      if (m.side === c.side || m.side === 'both') return false
      const overlap = Math.min(m.end, c.end) - Math.max(m.start, c.start)
      return overlap > SAME_REP_OVERLAP * Math.min(m.end - m.start, c.end - c.start)
    })
    if (twin < 0) {
      merged.push(c)
      continue
    }
    const m = merged[twin]
    // Trust the clearly visible side. If both are clear, report the weaker one.
    const clearer = Math.abs(m.visibility - c.visibility) > 0.08
    const keep = clearer ? (m.visibility > c.visibility ? m : c) : m.score <= c.score ? m : c
    merged[twin] = { ...keep, side: clearer ? keep.side : 'both' }
  }
  return merged
}

// ---------------------------------------------------------------- whole clip

type View = Analysis['view']

function detectView(frames: PoseFrame[]): View {
  const ratio = median(
    frames.flatMap(({ points }) => {
      const torso = torsoLength(points)
      return torso && points ? [distance(points[LM.leftShoulder], points[LM.rightShoulder]) / torso] : []
    }),
  )
  if (ratio === null) return null
  return ratio > 0.55 ? 'front' : ratio < 0.35 ? 'side' : 'angled'
}

/**
 * Scores a whole clip. Pure and quick, so the app reruns it during tracking for the live HUD
 * and again whenever the exercise or height changes, without touching the video.
 * Pass `live` while frames are still arriving, to hold back a rep until it has finished.
 */
export function analyze(frames: PoseFrame[], exercise: ExerciseId, calibration: Calibration | null, live = false): Analysis {
  const rules = EXERCISES[exercise]
  const torso = median(frames.map((f) => torsoLength(f.points)).filter((v) => v !== null))
  const scale: Scale = { torso: torso ?? 1, cmPerUnit: calibration?.cmPerFrameHeight ?? null }
  const tracks = torso ? buildTracks(frames, rules, torso) : []
  const view = detectView(frames)
  const candidates: Candidate[] = []
  const ignored: Analysis['ignored'] = []
  const lastFrameAt = frames.at(-1)?.t ?? 0
  let pending: Analysis['pending'] = null

  for (const { side, readings } of tracks) {
    for (const run of continuousRuns(readings)) {
      for (const swing of findSwings(run, rules.minRom)) {
        const phases = timePhases(run, swing.after < 0 ? { ...swing, after: run.length - 1 } : swing)
        const reason = rejectReason(rules, run, swing, phases, scale.torso, view)
        const unfinished = swing.after < 0 || (live && stillReturning(run, swing))
        if (live && unfinished && lastFrameAt - run[run.length - 1].t < 0.3) {
          const phase = phases.turnEnd < phases.end ? 'back' : phases.turnStart < phases.turn ? 'turn' : 'out'
          pending = { side, start: phases.start, phase }
        }
        if (live && unfinished) continue
        if (reason) ignored.push({ t: phases.start, reason })
        else {
          const rep = scoreRep(rules, side, run, swing, phases, scale, view)
          if (rep) candidates.push(rep)
        }
      }
    }
  }

  const reps = mergeSides(candidates)
    .sort((a, b) => a.start - b.start)
    .map(({ visibility: _visibility, ...rep }, i): Rep => ({ number: i + 1, ...rep }))

  const readable = (track: Track) => track.readings.filter(Boolean).length / Math.max(1, frames.length)
  const best = tracks.reduce<Track | null>((a, b) => (a && readable(a) >= readable(b) ? a : b), null)
  const tracking = best ? readable(best) : 0
  const span = frames.length > 1 ? frames[frames.length - 1].t - frames[0].t : 0
  const sampleRate = span > 0 ? (frames.length - 1) / span : 0
  const reliable = tracking >= TRACKING_FAIL

  const warnings: string[] = []
  if (!reliable) {
    warnings.push('Your working joints were hidden for most of this clip, so scores are withheld. Refilm with your whole body in shot and good light.')
  } else if (tracking < TRACKING_WARN) {
    warnings.push(`Joints were readable in only ${Math.round(tracking * 100)}% of frames. Some reps may be missing.`)
  }
  if (view && !rules.views.includes(view)) {
    warnings.push(`This looks like ${view === 'angled' ? 'an angled' : `a ${view}`} view. ${rules.viewHint}`)
  }
  const unseen = Object.values(rules.criteria).filter(({ needs }) => needs && view && view !== 'angled' && view !== needs)
  if (reliable && unseen.reduce((sum, c) => sum + c.weight, 0) >= 20) {
    const names = unseen.map((c) => c.label.toLowerCase())
    const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]
    warnings.push(`Not judged from this angle, so left out of the score: ${list}.`)
  }
  if (span > 0 && sampleRate < MIN_SAMPLE_RATE) {
    warnings.push('This device could only read a few frames per second, so phase timings are rough. Try the Lite model.')
  }

  return {
    exercise,
    reps,
    averageScore: reliable && reps.length ? Math.round(average(reps.map((r) => r.score))) : null,
    ignored: ignored.sort((a, b) => a.t - b.t),
    tracks: tracks.map(({ side, readings }) => {
      const depths = readings.flatMap((r) => (r && r.height !== null ? [r.height] : [])).sort((a, b) => a - b)
      const lowest = depths[Math.floor(depths.length * 0.98)] ?? 0
      const speed = speeds(readings)
      return {
        side,
        samples: readings.map((r, i) => ({
          t: frames[i].t,
          value: r?.value ?? null,
          height: r && r.height !== null ? Math.max(0, lowest - r.height) : null,
          speed: speed[i],
        })),
      }
    }),
    scale,
    mainSide: best?.side ?? 'both',
    pending,
    tracking,
    sampleRate,
    view,
    warnings,
    reliable,
  }
}

export interface CurrentRep {
  number: number
  side: RepSide
  phase: Phase
  start: number
}

/** The rep in progress at `t`, with its phase. */
export function repAt(analysis: Analysis, t: number): CurrentRep | null {
  // Alternating arms can overlap slightly; the newer rep wins.
  const rep = analysis.reps.findLast((r) => t >= r.start && t <= r.end)
  if (!rep) {
    const { pending } = analysis
    return pending && t >= pending.start ? { number: analysis.reps.length + 1, ...pending } : null
  }
  return { number: rep.number, side: rep.side, start: rep.start, phase: t < rep.turnStart ? 'out' : t <= rep.turnEnd ? 'turn' : 'back' }
}

/** Names the phase in this exercise's own words. */
export const phaseName = ({ phaseNames }: ExerciseRules, phase: Phase) =>
  phaseNames[phase === 'out' ? 1 : phase === 'turn' ? 2 : 3]

/**
 * Exercises that fit this clip better, best first. Used when the chosen one finds no reps,
 * which usually means the wrong exercise was picked.
 */
export function suggestExercises(frames: PoseFrame[], chosen: ExerciseId): ExerciseId[] {
  return EXERCISE_IDS.filter((id) => id !== chosen)
    .map((id) => {
      const { reps, averageScore, reliable } = analyze(frames, id, null)
      return { id, reps: reliable ? reps.length : 0, score: averageScore ?? 0 }
    })
    .filter(({ reps }) => reps > 0)
    .sort((a, b) => b.reps - a.reps || b.score - a.score)
    .slice(0, 3)
    .map(({ id }) => id)
}
