import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { analyze, suggestExercises } from '../src/hud/analyzer'
import { EXERCISE_IDS, EXERCISES, type ExerciseId } from '../src/hud/exerciseRules'
import { momentAt } from '../src/hud/live'
import type { Point, PoseFrame } from '../src/vision/landmarks'
import { blank, effort, film, pin, pullupPose, sideBody } from './helpers'

const FLOOR: [number, number] = [0.8, 0.95]
const mix = (from: number, to: number, e: number) => from + (to - from) * e

/** One clean rep of each exercise, as a pose for effort 0 (start) to 1 (turning point). */
const CLEAN: Partial<Record<ExerciseId, (e: number) => Point[]>> = {
  squat: (e) => pin(sideBody({ lean: mix(3, 35, e), thigh: mix(0, 88, e), knee: mix(176, 75, e), arm: 60, elbow: 60 }), 27, FLOOR),
  deadlift: (e) => pin(sideBody({ lean: mix(60, 2, e), thigh: mix(45, 0, e), knee: mix(115, 176, e), arm: mix(-8, 0, e) }), 27, FLOOR),
  rdl: (e) => pin(sideBody({ lean: mix(2, 72, e), thigh: mix(0, 28, e), knee: mix(174, 158, e), arm: mix(0, -12, e) }), 27, FLOOR),
  legextension: (e) => sideBody({ lean: -8, thigh: 88, knee: mix(88, 168, e), arm: 10 }),
  dip: (e) => pin(sideBody({ lean: 12, arm: mix(0, -55, e), elbow: mix(172, 85, e), thigh: -20, knee: 90 }), 15, [0.8, 0.5]),
  pushup: (e) => {
    const p = pin(sideBody({ lean: 80, arm: mix(10, -50, e), elbow: mix(172, 85, e), thigh: -80, knee: 178 }), 15, [0.9, 0.9])
    return p
  },
  bench: (e) => sideBody({ lean: -88, arm: mix(178, 100, e), elbow: mix(172, 80, e), thigh: 80, knee: 90 }),
  press: (e) => sideBody({ lean: 0, arm: mix(50, 175, e), elbow: mix(50, 172, e) }),
  pulldown: (e) => sideBody({ lean: -8, arm: mix(170, 25, e), elbow: mix(168, 45, e), thigh: 88, knee: 90 }),
  cablerow: (e) => sideBody({ lean: 0, arm: mix(75, -20, e), elbow: mix(170, 75, e), thigh: 80, knee: 150 }),
  pushdown: (e) => sideBody({ lean: 8, arm: mix(8, 2, e), elbow: mix(75, 170, e) }),
  thrust: (e) => pin(sideBody({ lean: mix(-55, -88, e), thigh: mix(118, 92, e), knee: mix(68, 92, e), arm: 20 }), 27, FLOOR),
  pullup: (e) => pullupPose(e),
}

describe('exercise definitions', () => {
  it.each(EXERCISE_IDS.map((id) => EXERCISES[id]))('$name is complete', (rules) => {
    expect(Object.values(rules.criteria).reduce((sum, c) => sum + c.weight, 0)).toBe(100)
    expect(rules.live.filter((l) => l.at).length).toBeLessThanOrEqual(4)
    expect(rules.live.length).toBeLessThanOrEqual(5)
    for (const line of rules.live) if (line.judge) expect(rules.criteria[line.judge]).toBeDefined()
    expect(rules.checklist.length).toBeGreaterThan(1)
    for (const c of Object.values(rules.criteria)) expect(c.cue('9 cm').length).toBeLessThan(70)
  })
})

describe.each(Object.entries(CLEAN))('%s', (id, pose) => {
  const exercise = id as ExerciseId
  // Slow both ways, so tempo is clean whichever half is the lowering.
  const frames = film(effort(3, { lift: 2.2, hold: 0.5, lower: 2.2, rest: 0.6 }), (e) => pose!(e))

  it('counts three clean reps and scores them well', () => {
    const a = analyze(frames, exercise, null)
    expect(a.ignored).toEqual([])
    expect(a.reps).toHaveLength(3)
    expect(a.averageScore).toBeGreaterThanOrEqual(88)
  })

  it('has a live reading for every line', () => {
    const { measures } = momentAt(frames, analyze(frames, exercise, null), 1.5)
    expect(measures.map((m) => m.value)).not.toContain('–')
  })

  it('ignores standing still', () => {
    const still = frames.map(({ t }) => ({ t, points: pose!(0.02 * Math.sin(t * 9)) }))
    expect(analyze(still, exercise, null).reps).toHaveLength(0)
  })
})

describe('faults in new exercises', () => {
  const fault = (id: ExerciseId, pose: (e: number) => Point[], shape = {}) =>
    analyze(film(effort(2, { lift: 2, lower: 2, ...shape }), (e) => pose(e)), id, null).reps[0]?.fault

  it('squat: too shallow, and dropping too fast', () => {
    expect(fault('squat', (e) => CLEAN.squat!(e * 0.62))).toBe('range')
    // Squats go down first, so the first half of the rep is the lowering.
    expect(fault('squat', CLEAN.squat!, { lift: 0.5 })).toBe('lowering')
    expect(fault('squat', CLEAN.squat!, { lower: 0.8 })).toBeNull()
  })
  it('push-up: sagging hips', () => {
    expect(
      fault('pushup', (e) => pin(sideBody({ lean: 65, arm: mix(10, -50, e), elbow: mix(172, 85, e), thigh: -100, knee: 178 }), 15, [0.9, 0.9])),
    ).toBe('stability')
  })
  it('Romanian deadlift: squatting it', () => {
    expect(fault('rdl', (e) => pin(sideBody({ lean: mix(2, 60, e), thigh: mix(0, 40, e), knee: mix(174, 112, e) }), 27, FLOOR))).toBe('stability')
  })
  it('hip thrust: not reaching the top', () => {
    expect(fault('thrust', (e) => CLEAN.thrust!(e * 0.55))).toBe('range')
  })
})

describe('real clips (joint positions only)', () => {
  const dir = new URL('./fixtures/', import.meta.url)
  const clips = readdirSync(dir).map((name) => {
    const { exercise, reps, joints, frames } = JSON.parse(readFileSync(new URL(name, dir), 'utf8')) as {
      exercise: ExerciseId; reps: number; joints: number[]; frames: number[][]
    }
    const poses = frames.map(([ms, ...v]): PoseFrame => {
      if (!v.length) return { t: ms / 1000, points: null }
      const points = blank()
      joints.forEach((j, i) => {
        points[j] = { x: v[i * 3] / 1000, y: v[i * 3 + 1] / 1000, visibility: v[i * 3 + 2] / 100 }
      })
      return { t: ms / 1000, points }
    })
    return { name, exercise, reps, poses }
  })

  it.each(clips)('$name: $reps reps', ({ exercise, reps, poses }) => {
    expect(analyze(poses, exercise, null).reps).toHaveLength(reps)
  })
  it.each(clips)('$name: suggested when the wrong exercise is picked', ({ exercise, poses }) => {
    expect(suggestExercises(poses, 'bench')).toContain(exercise)
  })
})
