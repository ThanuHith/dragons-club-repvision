import { describe, expect, it } from 'vitest'
import { calibrateFromHeight } from '../src/vision/calibration'
import { jointAngle, type Point } from '../src/vision/landmarks'
import { MonotonicClock, BodyGuard } from '../src/vision/poseEngine'
import { OneEuroFilter, smoothClip } from '../src/vision/smoothing'
import { blank, put } from './helpers'

const pt = (x: number, y: number): Point => ({ x, y, visibility: 1 })

describe('MonotonicClock', () => {
  it('always moves forward through repeats, seeks and new clips', () => {
    const clock = new MonotonicClock()
    const out = [0, 40, 40, 80, 20].map((t) => clock.next(t))
    clock.rebase()
    out.push(...[0, 40, 5000].map((t) => clock.next(t)))
    for (let i = 1; i < out.length; i++) expect(out[i]).toBeGreaterThan(out[i - 1])
  })
})

describe('jointAngle', () => {
  it('measures the interior angle', () => {
    expect(jointAngle(pt(0, 0), pt(0, 1), pt(0, 2))).toBeCloseTo(180)
    expect(jointAngle(pt(0, 0), pt(0, 1), pt(1, 1))).toBeCloseTo(90)
  })
})

describe('OneEuroFilter', () => {
  it('calms jitter when still and keeps up with real movement', () => {
    const still = new OneEuroFilter()
    let worst = 0
    for (let i = 0; i < 100; i++) {
      const v = still.next(0.5 + (i % 2 ? 0.004 : -0.004), 0.04)
      if (i > 10) worst = Math.max(worst, Math.abs(v - 0.5))
    }
    expect(worst).toBeLessThan(0.0025)
    const moving = new OneEuroFilter()
    let v = 0
    for (let i = 0; i <= 25; i++) v = moving.next(i * 0.04, 0.04)
    expect(1 - v).toBeLessThan(0.05)
  })
})

describe('calibrateFromHeight', () => {
  const standing = () => {
    const p = blank()
    put(p, 2, [0.52, 0.1])
    put(p, 5, [0.48, 0.1])
    for (const [i, x] of [[0, 0.55], [1, 0.45]] as const) {
      put(p, 11 + i, [x, 0.25])
      put(p, 23 + i, [x, 0.5])
      put(p, 25 + i, [x, 0.7])
      put(p, 27 + i, [x, 0.88])
      put(p, 29 + i, [x, 0.9])
    }
    return p
  }
  const frames = Array.from({ length: 10 }, (_, i) => ({ t: i / 25, points: standing() }))

  it('derives scale from eye-to-heel length', () => {
    expect(calibrateFromHeight(frames, 180)?.cmPerFrameHeight).toBeCloseTo((180 * 0.91) / 0.8)
  })
  it('works from a side view where the far eye and leg are hidden', () => {
    const side = frames.map((f) => ({ ...f, points: f.points.map((p, i) => (i % 2 === 1 ? p : { ...p, visibility: 0.3 })) }))
    side.forEach((f) => put(f.points, 2, [0.52, 0.1]))
    expect(calibrateFromHeight(side, 180)).toMatchObject({ method: 'standing' })
  })
  it('falls back to limb lengths when nobody stands', () => {
    const cropped = frames.map((f) => ({ ...f, points: f.points.map((p, i) => (i > 26 || i < 11 ? { ...p, visibility: 0.2 } : p)) }))
    expect(calibrateFromHeight(cropped, 180)?.method).toBe('limbs')
  })
  it('declines without a height or with too few frames', () => {
    expect(calibrateFromHeight(frames, null)).toBeNull()
    expect(calibrateFromHeight(frames.slice(0, 3), 180)).toBeNull()
  })
})

describe('BodyGuard', () => {
  const body = (k: number) => {
    const p = blank()
    put(p, 11, [0.5 + 0.1 * k, 0.3])
    put(p, 12, [0.5 - 0.1 * k, 0.3])
    put(p, 23, [0.5 + 0.08 * k, 0.3 + 0.25 * k])
    put(p, 24, [0.5 - 0.08 * k, 0.3 + 0.25 * k])
    put(p, 25, [0.5 + 0.08 * k, 0.3 + 0.47 * k])
    put(p, 26, [0.5 - 0.08 * k, 0.3 + 0.47 * k])
    put(p, 27, [0.5 + 0.08 * k, 0.3 + 0.68 * k])
    put(p, 28, [0.5 - 0.08 * k, 0.3 + 0.68 * k])
    return p
  }
  it('rejects an upside-down body', () => {
    const flipped = body(1).map((p) => ({ ...p, y: 1 - p.y }))
    expect(new BodyGuard().accepts(flipped)).toBe(false)
  })
  it('rejects a skeleton that suddenly shrinks and accepts normal change', () => {
    const guard = new BodyGuard()
    for (let i = 0; i < 20; i++) expect(guard.accepts(body(1 + Math.sin(i) * 0.15))).toBe(true)
    expect(guard.accepts(body(0.4))).toBe(false)
    expect(guard.accepts(body(1.05))).toBe(true)
  })
})

describe('smoothClip', () => {
  it('does not trail behind a fast hand', () => {
    const raw = Array.from({ length: 50 }, (_, i) => {
      const points = blank()
      put(points, 15, [0.5, 0.5 + 0.2 * Math.sin(i * 0.25)])
      return { t: i / 20, points }
    })
    const out = smoothClip(raw)
    // Zero crossings land where the real ones do.
    const err = out.slice(8, 42).map((f, i) => Math.abs(f.points![15].y - raw[i + 8].points[15].y))
    expect(Math.max(...err)).toBeLessThan(0.03)
  })
  it('keeps frames where nobody was found', () => {
    expect(smoothClip([{ t: 0, points: null }])).toEqual([{ t: 0, points: null }])
  })
})
