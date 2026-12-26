import { describe, expect, it } from 'vitest'
import { analyze } from '../src/hud/analyzer'
import { EXERCISE_IDS, EXERCISES, type ExerciseId } from '../src/hud/exerciseRules'
import { momentAt } from '../src/hud/live'
import type { Point } from '../src/vision/landmarks'
import { CLEAN, FLOOR, mix } from './cleanReps'
import { effort, film, pin, sideBody } from './helpers'
import { clips } from './realClips'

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
  it.each(clips)('$name: $reps reps', ({ exercise, reps, poses }) => {
    expect(analyze(poses, exercise, null).reps).toHaveLength(reps)
  })
})
