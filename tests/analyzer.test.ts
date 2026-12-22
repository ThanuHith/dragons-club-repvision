import { describe, expect, it } from 'vitest'
import { analyze, repAt } from '../src/hud/analyzer'
import { setInsights } from '../src/hud/insights'
import { momentAt } from '../src/hud/live'
import { blank, curlPose, effort, film, pullupPose, rowPose } from './helpers'

const curl = (e: number) => curlPose(15 + e * 120)

describe('bicep curl', () => {
  it('counts clean reps and scores them highly', () => {
    const a = analyze(film(effort(5), curl), 'curl', null)
    expect(a.reps).toHaveLength(5)
    expect(a.averageScore).toBeGreaterThanOrEqual(95)
    expect(a.reps.every((r) => r.fault === null)).toBe(true)
  })

  it('times phases in order and close to the real tempo', () => {
    const [rep] = analyze(film(effort(1), curl), 'curl', null).reps
    expect(rep.start).toBeLessThan(rep.turnStart)
    expect(rep.turnStart).toBeLessThan(rep.turnEnd)
    expect(rep.turnEnd).toBeLessThan(rep.end)
    expect(rep.end - rep.start).toBeGreaterThan(2)
    expect(rep.end - rep.start).toBeLessThan(3.4)
    expect(rep.lower).toBeGreaterThan(rep.lift)
  })

  it('flags fast lowering', () => {
    const a = analyze(film(effort(3, { lower: 0.6 }), curl), 'curl', null)
    expect(a.reps.map((r) => r.fault)).toEqual(['lowering', 'lowering', 'lowering'])
  })

  it('flags torso swing and elbow drift', () => {
    const swing = analyze(film(effort(3), (e) => curlPose(15 + e * 120, { lean: -e * 22 })), 'curl', null)
    expect(swing.reps[0].fault).toBe('swing')
    const drift = analyze(film(effort(3), (e) => curlPose(15 + e * 120, { drift: e * 45 })), 'curl', null)
    expect(drift.reps[0].fault).toBe('stability')
  })

  it('merges arms moving together and separates alternating arms', () => {
    const motion = effort(4)
    const both = analyze(film(motion, (e) => curlPose(15 + e * 120, { right: 15 + e * 120 })), 'curl', null)
    expect(both.reps.map((r) => r.side)).toEqual(['both', 'both', 'both', 'both'])
    const cycle = 4
    const alternating = analyze(
      film(motion, (e, t) => {
        const leftTurn = Math.floor(Math.max(0, t - 0.6) / cycle) % 2 === 0
        return curlPose(leftTurn ? 15 + e * 120 : 15, { right: leftTurn ? 15 : 15 + e * 120 })
      }),
      'curl', null,
    )
    expect(alternating.reps.map((r) => r.side)).toEqual(['left', 'right', 'left', 'right'])
  })

  it('does not count partial moves, twitches or bending for the weights', () => {
    expect(analyze(film(effort(4), (e) => curlPose(15 + e * 35)), 'curl', null).reps).toHaveLength(0)
    const twitch = effort(4, { lift: 0.15, hold: 0.04, lower: 0.15 })
    expect(analyze(film(twitch, curl), 'curl', null).reps).toHaveLength(0)
    const bent = analyze(film(effort(1), (e) => curlPose(15 + e * 120, { lean: 60 })), 'curl', null)
    expect(bent.reps).toHaveLength(0)
    expect(bent.ignored[0].reason).toMatch(/bent over/i)
  })

  it('drops the last rep if the clip ends before the weight comes down', () => {
    const motion = effort(3).filter(([t]) => t < 0.6 + 2 * 4 + 1)
    expect(analyze(film(motion, curl), 'curl', null).reps).toHaveLength(2)
  })

  it('survives half-second-or-less tracking dropouts but not long ones', () => {
    const hide = (from: number, to: number) =>
      film(effort(1), curl).map((f) => (f.t > from && f.t < to ? { ...f, points: null } : f))
    expect(analyze(hide(1, 1.3), 'curl', null).reps).toHaveLength(1)
    expect(analyze(hide(0.9, 2.8), 'curl', null).reps).toHaveLength(0)
  })
})

describe('dumbbell row', () => {
  it('counts clean reps', () => {
    const a = analyze(film(effort(4), (e) => rowPose(e)), 'row', null)
    expect(a.reps).toHaveLength(4)
    expect(a.averageScore).toBeGreaterThanOrEqual(95)
  })

  it('flags torso heave and short pulls', () => {
    const heave = analyze(film(effort(3), (e) => rowPose(e, 70 - e * 25)), 'row', null)
    expect(heave.reps[0].fault).toBe('stability')
    const short = analyze(film(effort(3), (e) => rowPose(e * 0.45)), 'row', null)
    expect(short.reps[0].fault).toBe('range')
  })

  it('scores a lifter facing either direction the same', () => {
    const right = film(effort(3), (e) => rowPose(e))
    const left = right.map((f) => ({ ...f, points: f.points!.map((p) => ({ ...p, x: 1.6 - p.x })) }))
    expect(analyze(left, 'row', null).averageScore).toBe(analyze(right, 'row', null).averageScore)
  })

  it('ignores arm bends while standing upright', () => {
    expect(analyze(film(effort(3), curl), 'row', null).reps).toHaveLength(0)
  })
})

describe('pull-up', () => {
  it('counts clean reps', () => {
    const a = analyze(film(effort(4), (e) => pullupPose(e)), 'pullup', null)
    expect(a.reps).toHaveLength(4)
    expect(a.averageScore).toBeGreaterThanOrEqual(95)
  })

  it('flags chin below the bar, short hang and kipping', () => {
    const low = analyze(film(effort(2), (e) => pullupPose(e * 0.6)), 'pullup', null)
    expect(low.reps[0].fault).toBe('range')
    const short = analyze(film(effort(2), (e) => pullupPose(0.35 + e * 0.65)), 'pullup', null)
    expect(short.reps[0].fault).toBe('extension')
    const kip = analyze(film(effort(2), (e, t) => pullupPose(e, 25 * Math.sin(t * 4))), 'pullup', null)
    expect(kip.reps[0].fault).toBe('swing')
  })

  it('still scores when the face is hidden (filmed from behind)', () => {
    const frames = film(effort(2), (e) => {
      const p = pullupPose(e)
      for (const i of [0, 9, 10]) p[i].visibility = 0.1
      return p
    })
    const a = analyze(frames, 'pullup', null)
    expect(a.reps).toHaveLength(2)
    expect(a.averageScore).toBeGreaterThanOrEqual(90)
  })

  it('ignores curls', () => {
    expect(analyze(film(effort(3), curl), 'pullup', null).reps).toHaveLength(0)
  })
})

describe('reliability', () => {
  it('withholds scores when joints are mostly hidden', () => {
    const frames = film(effort(5), curl).map((f, i) => (i % 3 ? { ...f, points: blank() } : f))
    const a = analyze(frames, 'curl', null)
    expect(a.reliable).toBe(false)
    expect(a.averageScore).toBeNull()
    expect(a.warnings.length).toBeGreaterThan(0)
  })

  it('handles empty input', () => {
    expect(analyze([], 'row', null).reps).toEqual([])
    expect(analyze([{ t: 0, points: null }], 'curl', null).tracking).toBe(0)
  })
})

describe('live use', () => {
  it('never shows a rep before it is finished, and reports the phase in progress', () => {
    const frames = film(effort(1), curl) // lift 0.6-1.4, hold to 1.8, lower to 4
    const at = (t: number) => analyze(frames.filter((f) => f.t <= t), 'curl', null, true)
    expect(repAt(at(1.2), 1.2)).toMatchObject({ number: 1, phase: 'out' })
    expect(repAt(at(2.8), 2.8)).toMatchObject({ number: 1, phase: 'back' })
    for (let t = 0.6; t < 3.6; t += 0.1) expect(at(t).reps).toHaveLength(0)
    expect(at(4.5).reps).toHaveLength(1)
  })
})

describe('speed and measured cues', () => {
  const scale = { cmPerFrameHeight: 200, method: 'standing' as const }

  it('reports upward speed on the lift and downward speed on the way down', () => {
    const frames = film(effort(1), curl)
    const a = analyze(frames, 'curl', scale)
    const speedAt = (t: number) => momentAt(frames, a, t).sample!.speed!
    expect(speedAt(1)).toBeGreaterThan(0.1)
    expect(speedAt(2.9)).toBeLessThan(-0.05)
    expect(Math.abs(speedAt(4.3))).toBeLessThan(0.02)
    expect(a.reps[0].peakSpeed).toBeGreaterThan(a.reps[0].averageSpeed)
  })

  it('puts the measured number in the cue', () => {
    const a = analyze(film(effort(2, { lower: 0.6 }), curl), 'curl', scale)
    expect(a.reps[0].cue).toMatch(/^Lower slower: 0\.\d s down/)
  })

  it('fills the checklist as the rep goes on', () => {
    const [rep] = analyze(film(effort(1), curl), 'curl', scale).reps
    expect(rep.checks).toHaveLength(8)
    const order = ['extension', 'lift', 'squeeze', 'lowering'].map((k) => rep.checks.find((c) => c.key === k)!.readyAt)
    expect([...order].sort((x, y) => x - y)).toEqual(order)
  })

  it('shows cm when scaled and % of torso when not', () => {
    const frames = film(effort(2), (e) => rowPose(e))
    const value = (cal: typeof scale | null) => momentAt(frames, analyze(frames, 'row', cal), 2).measures.at(-1)!.value
    expect(value(scale)).toMatch(/cm$/)
    expect(value(null)).toMatch(/%$/)
  })
})

describe('set insights', () => {
  it('spots a fault repeated across the set', () => {
    const [first] = setInsights(analyze(film(effort(4, { lower: 0.6 }), curl), 'curl', null))
    expect(first.tone).toBe('fix')
    expect(first.detail).toBe('Same fix on 4 of 4 reps')
  })

  it('spots lifting speed fading', () => {
    const fresh = effort(2, { lift: 0.6 })
    const end = fresh.at(-1)![0] + 0.04
    const tired = effort(2, { lift: 1.6 }).map(([t, e]): [number, number] => [t + end, e])
    const titles = setInsights(analyze(film([...fresh, ...tired], curl), 'curl', null)).map((i) => i.title)
    expect(titles.some((t) => /speed fell \d\d%/.test(t))).toBe(true)
  })

  it('says nothing when scores are withheld', () => {
    expect(setInsights(analyze([], 'curl', null))).toEqual([])
  })
})
