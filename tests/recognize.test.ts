import { describe, expect, it } from 'vitest'
import { EXERCISE_IDS, type ExerciseId } from '../src/hud/exerciseRules'
import { checkChoice, rankExercises, suggestExercises } from '../src/hud/recognize'
import type { Point } from '../src/vision/landmarks'
import { CLEAN, FLOOR, mix } from './cleanReps'
import { curlPose, effort, film, pin, rowPose, sideBody } from './helpers'
import { clips } from './realClips'

/** Pairs one camera can confuse. The person's own choice decides between them. */
const LOOKALIKES: ExerciseId[][] = [['row', 'barbellrow'], ['curl', 'pushdown'], ['press', 'pulldown'], ['squat', 'lunge'], ['deadlift', 'rdl']]
const alike = (a: ExerciseId, b: ExerciseId) => LOOKALIKES.some((pair) => pair.includes(a) && pair.includes(b))

const POSES: Partial<Record<ExerciseId, (e: number) => Point[]>> = {
  ...CLEAN,
  curl: (e) => curlPose(15 + e * 120),
  row: (e) => rowPose(e),
  lateral: (e) => sideBody({ arm: 5 + e * 85, elbow: 165 }),
}

const cases = [
  ...Object.entries(POSES).map(([id, pose]) => ({
    name: `clean ${id}`, exercise: id as ExerciseId, poses: film(effort(4, { lift: 1.4, lower: 1.8 }), (e) => pose!(e)),
  })),
  ...clips,
]

describe.each(cases)('$name', ({ exercise, poses }) => {
  const ranked = rankExercises(poses)

  it('is left alone when the right exercise was picked', () => {
    expect(checkChoice(ranked, exercise).kind).toBe('match')
  })

  it('is corrected whatever wrong exercise was picked', () => {
    for (const chosen of EXERCISE_IDS) {
      if (chosen === exercise) continue
      const verdict = checkChoice(ranked, chosen)
      if (alike(chosen, exercise)) {
        // A close call may stay as chosen, but must never turn into a third exercise.
        if (verdict.kind !== 'match') expect(verdict.id).toBe(exercise)
      } else {
        expect(verdict.kind, `picked ${chosen}`).toBe('other')
        if (verdict.kind === 'other' && verdict.id !== exercise) {
          expect(alike(verdict.id, exercise), `picked ${chosen}, found ${verdict.id}`).toBe(true)
          expect(verdict.also).toContain(exercise)
        }
      }
    }
  })
})

describe('unclear clips', () => {
  it('keeps the choice when nothing moves', () => {
    const ranked = rankExercises(film(effort(3), () => sideBody({})))
    expect(ranked).toEqual([])
    expect(checkChoice(ranked, 'curl')).toEqual({ kind: 'match' })
  })
  it('does not name an exercise for a movement it does not know', () => {
    // Side bends: only the torso moves.
    const ranked = rankExercises(film(effort(3), (e) => sideBody({ lean: 30 * e })))
    expect(checkChoice(ranked, 'curl').kind).toBe('match')
  })
  it('offers the likely exercise when the chosen one finds nothing', () => {
    for (const { exercise, poses } of clips) expect(suggestExercises(poses, 'bench')).toContain(exercise)
  })
})

describe('bad form is still the same exercise', () => {
  const kept = (exercise: ExerciseId, pose: (e: number) => Point[], shape = {}) =>
    expect(checkChoice(rankExercises(film(effort(4, { lift: 1, lower: 1, ...shape }), (e) => pose(e))), exercise).kind).toBe('match')
  const feet = (p: Point[]) => pin(p, 27, FLOOR)

  it('shallow, tipped-over, fast and dumbbell squats', () => {
    kept('squat', (e) => CLEAN.squat!(e * 0.6))
    kept('squat', (e) => feet(sideBody({ lean: 58 * e, thigh: 88 * e, knee: mix(176, 75, e), arm: 60, elbow: 60 })))
    kept('squat', CLEAN.squat!, { lift: 0.5, lower: 0.5 })
    kept('squat', (e) => feet(sideBody({ lean: 25 * e, thigh: 88 * e, knee: mix(176, 75, e), arm: 0, elbow: 175 })))
  })
  it('swinging, drifting and half curls', () => {
    kept('curl', (e) => curlPose(15 + e * 120, { lean: -e * 25 }))
    kept('curl', (e) => curlPose(15 + e * 120, { drift: e * 50 }))
    kept('curl', (e) => curlPose(15 + e * 75))
  })
  it('half presses, short rows and bent-knee hinges', () => {
    kept('press', (e) => CLEAN.press!(e * 0.65))
    kept('row', (e) => rowPose(e * 0.5))
    kept('row', (e) => rowPose(e, 70 - e * 25))
    kept('rdl', (e) => feet(sideBody({ lean: mix(2, 60, e), thigh: mix(0, 40, e), knee: mix(174, 120, e) })))
  })
  it('sagging push-ups, half pull-ups and half hip thrusts', () => {
    kept('pushup', (e) => pin(sideBody({ lean: 65, arm: mix(10, -50, e), elbow: mix(172, 85, e), thigh: -100, knee: 178 }), 15, [0.9, 0.9]))
    kept('pullup', (e) => CLEAN.pullup!(e * 0.6))
    kept('thrust', (e) => CLEAN.thrust!(e * 0.55))
  })
})
