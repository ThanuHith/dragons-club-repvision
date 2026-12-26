/**
 * Works out which exercise a clip really shows, from how the body is held and what moves.
 * Every exercise is tried on the clip, then its reps are compared with that exercise's `looks`.
 * Counting reps is not enough: a push-up also has the elbow motion of a row.
 */
import { MIN_VISIBILITY, JOINTS, median, SIDES, type Joint, type PoseFrame, type Side } from '../vision/landmarks'
import { analyze, type Analysis, type Rep } from './analyzer'
import { EXERCISE_IDS, EXERCISES, type ExerciseId, type Motion, type Trait } from './exerciseRules'
import { jointCentre, measureBoth, measureSide, type Quantity } from './quantities'

export interface Match {
  id: ExerciseId
  /** 0 to 1: how well the clip fits this exercise. */
  fit: number
  reps: number
}

export type Verdict =
  /** The chosen exercise fits, or nothing fits clearly better. */
  | { kind: 'match' }
  /** Clearly a different exercise. `also` are ones this camera angle cannot tell from it. */
  | { kind: 'other'; id: ExerciseId; also: ExerciseId[] }
  /** Another exercise fits a little better, so say so but leave the choice alone. */
  | { kind: 'maybe'; id: ExerciseId }

/** How far outside its range a trait can be before it counts as a complete miss. */
const SLACK_DEGREES = 25
const SLACK_LENGTH = 30
const DEGREES: ReadonlySet<Quantity> = new Set(['elbow', 'knee', 'hip', 'armRaise', 'upperArm', 'lean', 'leanSize', 'bodyLine', 'shin'])
/** A trait the camera could not see is weak evidence against, so guesses never beat what was seen. */
const UNSEEN_MISS = 0.3
/** A fit this good is recognised. */
const CLEAR_FIT = 0.6
/** The chosen exercise keeps its place unless its fit is below this share of the best one. */
const CLEARLY_WORSE = 0.6
const SLIGHTLY_WORSE = 0.8
/** Exercises this close to the winner are named as alternatives. */
const TOO_CLOSE = 0.88
/** Reps should fill about this share of the time that the best exercise's reps do. */
const FULL_COVER = 0.6
const WINDOW_S = 0.15
/** More reps than this add time, not certainty. */
const REPS_SAMPLED = 12

const near = (frames: PoseFrame[], t: number) => frames.filter((f) => f.points && Math.abs(f.t - t) <= WINDOW_S)

function posture(frames: PoseFrame[], rep: Rep, t: number, of: Quantity, torso: number): number | null {
  const values = near(frames, t).flatMap(({ points }) => {
    const v = (rep.side === 'both' ? measureBoth(points!, torso) : measureSide(points!, rep.side, torso))[of]
    return v === null ? [] : [v]
  })
  return median(values)
}

function height(frames: PoseFrame[], t: number, joint: Joint, side: Side | null): number | null {
  return median(
    near(frames, t).flatMap(({ points }) => {
      if (!side) return jointCentre(points!, joint)?.y ?? []
      const p = points![JOINTS[side][joint]]
      return p.visibility >= MIN_VISIBILITY ? p.y : []
    }),
  )
}

const MOVED: Record<Motion, Joint> = { shoulderRise: 'shoulder', hipRise: 'hip', handRise: 'wrist', footRise: 'ankle', otherHandRise: 'wrist' }

function rise(frames: PoseFrame[], rep: Rep, of: Motion, torso: number): number | null {
  // Limbs are followed one side at a time, because an average jumps whenever one side is hidden.
  const working: readonly Side[] = rep.side === 'both' ? SIDES : [rep.side]
  const sides = of === 'otherHandRise' ? (rep.side === 'both' ? SIDES : SIDES.filter((s) => s !== rep.side)) : of === 'shoulderRise' || of === 'hipRise' ? SIDES : working
  const moved = sides.flatMap((side) => {
    const from = height(frames, rep.start, MOVED[of], side)
    const to = height(frames, rep.turn, MOVED[of], side)
    return from === null || to === null ? [] : [((from - to) / torso) * 100]
  })
  return moved.length ? moved.reduce((a, b) => a + b, 0) / moved.length : null
}

/** 0 inside the range, 1 a full slack outside it, 2 at most. */
function miss(value: number | null, trait: Trait): number {
  if (value === null) return UNSEEN_MISS
  const outside = Math.max(trait.from - value, value - trait.to, 0)
  const slack = trait.at !== 'rep' && DEGREES.has(trait.of) ? SLACK_DEGREES : SLACK_LENGTH
  return Math.min(2, outside / slack)
}

function fitOf(frames: PoseFrame[], a: Analysis): number {
  const reps = a.reps.slice(0, REPS_SAMPLED)
  const { torso } = a.scale
  let cost = 0
  for (const trait of EXERCISES[a.exercise].looks) {
    const blind = trait.not === 'front' && a.view === 'front'
    const values = blind ? [] : reps.flatMap((rep) => {
      const v = trait.at === 'rep'
        ? rise(frames, rep, trait.of, torso)
        : posture(frames, rep, trait.at === 'start' ? rep.start : rep.turn, trait.of, torso)
      return v === null ? [] : [v]
    })
    cost += (trait.weight ?? 1) * miss(median(values), trait) ** 2
  }
  return Math.exp(-cost)
}

/** Share of the clip spent inside reps, counting overlapping left and right reps once. */
function cover(a: Analysis, span: number): number {
  let total = 0
  let until = -Infinity
  for (const r of a.reps) {
    total += Math.max(0, r.end - Math.max(r.start, until))
    until = Math.max(until, r.end)
  }
  return span > 0 ? total / span : 0
}

/** Every exercise that finds reps in this clip, best fit first. */
export function rankExercises(frames: PoseFrame[]): Match[] {
  const span = frames.length > 1 ? frames[frames.length - 1].t - frames[0].t : 0
  const tried = EXERCISE_IDS.flatMap((id) => {
    const a = analyze(frames, id, null)
    return a.reliable && a.reps.length ? [{ id, reps: a.reps.length, look: fitOf(frames, a), cover: cover(a, span) }] : []
  })
  const most = Math.max(0, ...tried.filter((m) => m.look >= CLEAR_FIT / 2).map((m) => m.cover))
  return tried
    .map(({ id, reps, look, cover: c }) => ({ id, reps, fit: look * (most ? Math.min(1, c / most / FULL_COVER) : 1) }))
    .sort((a, b) => b.fit - a.fit || b.reps - a.reps)
}

/** Below this a movement only happens to share an angle or two with the exercise. */
const WORTH_OFFERING = 0.15

/** What to offer when the chosen exercise finds no reps and nothing was clear enough to switch to. */
export const suggestExercises = (frames: PoseFrame[], chosen: ExerciseId): ExerciseId[] =>
  rankExercises(frames).filter((m) => m.id !== chosen && m.fit >= WORTH_OFFERING).slice(0, 3).map((m) => m.id)

/** Whether the clip shows the chosen exercise. Close calls always go to the person's own choice. */
export function checkChoice(ranked: Match[], chosen: ExerciseId): Verdict {
  const [best] = ranked
  const own = ranked.find((m) => m.id === chosen)?.fit ?? 0
  if (!best || best.id === chosen || best.fit < CLEAR_FIT || own >= best.fit * SLIGHTLY_WORSE) return { kind: 'match' }
  if (own >= best.fit * CLEARLY_WORSE) return { kind: 'maybe', id: best.id }
  const also = ranked.filter((m) => m !== best && m.id !== chosen && m.fit >= best.fit * TOO_CLOSE).map((m) => m.id)
  return { kind: 'other', id: best.id, also: also.slice(0, 2) }
}
