import { JOINTS, MIN_VISIBILITY, type Joint, type Point, type PoseFrame, type Side } from '../vision/landmarks'
import {
  anchorDistance, anchorPoints, formatLength, judge, moverPoint, repAt,
  type Analysis, type CheckStatus, type CurrentRep, type Rep, type Sample,
} from './analyzer'
import { EXERCISES, type ExerciseRules, type LiveRule } from './exerciseRules'
import { measureBoth, measureSide, type XY } from './quantities'

export interface LiveMeasure {
  /** Badge number on the body, or null for a panel-only value. */
  badge: number | null
  label: string
  value: string
  /** `info` values have no right or wrong. */
  status: CheckStatus | 'info'
  /** Where the badge points, in frame-height units. */
  at: XY | null
}

export interface Moment {
  t: number
  points: Point[] | null
  current: CurrentRep | null
  /** Most recently finished rep. */
  last: Rep | null
  /** Side being followed. When both work as one, the clearer side. */
  side: Side
  /** Pose at the start of the rep in progress, for the ghost and "vs start" values. */
  baseline: Point[] | null
  /** The point whose height and speed are tracked. */
  mover: XY | null
  sample: Sample | null
  measures: LiveMeasure[]
}

/** Index of the last item at or before `t`. */
export function indexAt(items: ReadonlyArray<{ t: number }>, t: number): number {
  let lo = 0
  let hi = items.length - 1
  let found = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (items[mid].t <= t + 0.001) {
      found = mid
      lo = mid + 1
    } else hi = mid - 1
  }
  return found
}

/** Pose at `t`, blended between analysed frames so the overlay glides at any playback speed. */
export function poseAt(frames: PoseFrame[], t: number): Point[] | null {
  const i = Math.max(0, indexAt(frames, t))
  const a = frames[i]
  if (!a?.points || Math.abs(t - a.t) > 0.4) return null
  const b = frames[i + 1]
  if (!b?.points || b.t - a.t > 0.25 || t <= a.t) return a.points
  const k = (t - a.t) / (b.t - a.t)
  return a.points.map((p, n) => {
    const q = b.points![n]
    return { x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k, visibility: Math.min(p.visibility, q.visibility) }
  })
}

const wrap = (d: number) => ((d + 540) % 360) - 180

export const clearerSide = (points: Point[] | null, { arc }: ExerciseRules): Side => {
  if (!points) return 'left'
  const seen = (s: Side) => arc.reduce((sum, joint) => sum + points[JOINTS[s][joint]].visibility, 0)
  return seen('left') >= seen('right') ? 'left' : 'right'
}

function measure(
  analysis: Analysis, points: Point[], baseline: Point[] | null, side: Side, mover: XY | null, travel: number | null, inRep: boolean,
): LiveMeasure[] {
  const rules = EXERCISES[analysis.exercise]
  const { scale } = analysis
  // Same reading the scores use: both sides averaged only where the exercise is scored that way.
  const read = (p: Point[]) => ('height' in rules.signal ? measureBoth(p, scale.torso) : measureSide(p, side, scale.torso))
  const now = read(points)
  const then = baseline && read(baseline)

  const joint = (name: Joint): XY | null => {
    const p = points[JOINTS[side][name]]
    return p.visibility >= MIN_VISIBILITY ? p : null
  }
  const place = (at: LiveRule['at']): XY | null => {
    if (!at) return null
    if (at === 'mover') return mover
    if (typeof at === 'string') return joint(at)
    const [a, b] = [joint(at[0]), joint(at[1])]
    return a && b && { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  }

  /** The value to judge and how it reads, or null when a joint is hidden. */
  const evaluate = (show: LiveRule['show']): { value: number; text: string } | null => {
    if (show === 'travel') return travel === null ? null : { value: travel, text: formatLength(travel, scale) }
    if (show === 'anchor') {
      const only = rules.follow === 'sides' ? side : null
      const before = baseline ? anchorPoints(baseline, rules, only) : []
      const moved = anchorPoints(points, rules, only).flatMap((to, i) => {
        const from = before[i]
        return to && from ? [anchorDistance(rules, from, to)] : []
      })
      if (!moved.length) return null
      const units = Math.min(...moved)
      return { value: (units / scale.torso) * 100, text: formatLength(units, scale) }
    }
    if ('now' in show) {
      const value = now[show.now]
      return value === null ? null : { value, text: `${Math.round(value)}°` }
    }
    if ('length' in show) {
      const value = now[show.length]
      return value === null ? null : { value, text: formatLength((value / 100) * scale.torso, scale, true) }
    }
    const [a, b] = [now[show.change], then?.[show.change] ?? null]
    if (a === null || b === null) return null
    const value = Math.abs(wrap(a - b))
    return { value, text: `${Math.round(value)}°` }
  }

  let badge = 0
  return rules.live.map((line) => {
    const result = evaluate(line.show)
    const rule = line.judge && rules.criteria[line.judge]
    const visibleFrom = !rule?.needs || !analysis.view || analysis.view === 'angled' || analysis.view === rule.needs
    return {
      badge: line.at ? ++badge : null,
      label: line.label,
      value: result?.text ?? '–',
      // Between reps people walk, rack weights and rest, so nothing is judged then.
      status: result && rule && inRep && visibleFrom ? judge(result.value, rule.ramp) : 'info',
      at: result ? place(line.at) : null,
    }
  })
}

/** Everything the overlay and panel need to describe clip time `t`. */
export function momentAt(frames: PoseFrame[], analysis: Analysis, t: number): Moment {
  const rules = EXERCISES[analysis.exercise]
  const points = poseAt(frames, t)
  const current = repAt(analysis, t)
  let last: Rep | null = null
  for (const r of analysis.reps) if (r.end <= t && (!last || r.end > last.end)) last = r
  const followed = current?.side ?? last?.side ?? analysis.reps[0]?.side ?? analysis.mainSide
  const side: Side = followed === 'both' ? clearerSide(points, rules) : followed
  const from = current?.start ?? last?.start ?? null
  const baseline = from === null ? null : poseAt(frames, from)

  const track = analysis.tracks.find((k) => k.side === followed) ?? analysis.tracks.find((k) => k.side === side) ?? analysis.tracks[0]
  const near = track?.samples[indexAt(track.samples, t)] ?? null
  const sample = near && near.height !== null && t - near.t < 0.4 ? near : null

  const mover = points && moverPoint(points, rules, rules.follow === 'sides' ? side : null)
  return {
    t, points, current, last, side, baseline, mover, sample,
    measures: points ? measure(analysis, points, baseline, side, mover, sample?.height ?? null, current !== null) : [],
  }
}
