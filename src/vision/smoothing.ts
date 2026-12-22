import { LANDMARK_COUNT, MIN_VISIBILITY, type Point, type PoseFrame } from './landmarks'

const alpha = (cutoffHz: number, dt: number) => {
  const r = 2 * Math.PI * cutoffHz * dt
  return r / (r + 1)
}

/** One-Euro filter: heavy smoothing when still, low lag when moving fast. */
export class OneEuroFilter {
  private value: number | null = null
  private slope = 0
  private readonly minCutoff: number
  private readonly beta: number

  constructor(minCutoff = 2, beta = 5) {
    this.minCutoff = minCutoff
    this.beta = beta
  }

  next(x: number, dt: number): number {
    if (this.value === null || dt <= 0) {
      this.value = x
      this.slope = 0
      return x
    }
    const rawSlope = (x - this.value) / dt
    this.slope += alpha(1, dt) * (rawSlope - this.slope)
    this.value += alpha(this.minCutoff + this.beta * Math.abs(this.slope), dt) * (x - this.value)
    return this.value
  }

  reset() {
    this.value = null
    this.slope = 0
  }
}

/** Longest gap a landmark can be hidden before its filter restarts from scratch. */
const MAX_GAP_S = 0.35

/** Smooths every landmark. Low-visibility points pass through unsmoothed and never feed the filter. */
export class LandmarkSmoother {
  private readonly filters = Array.from({ length: LANDMARK_COUNT }, () => ({
    x: new OneEuroFilter(),
    y: new OneEuroFilter(),
    seenAt: -Infinity,
  }))

  next(points: Point[], t: number): Point[] {
    return points.map((p, i) => {
      if (p.visibility < MIN_VISIBILITY) return p
      const f = this.filters[i]
      const dt = t - f.seenAt
      if (dt > MAX_GAP_S || dt <= 0) {
        f.x.reset()
        f.y.reset()
      }
      f.seenAt = t
      return { x: f.x.next(p.x, dt), y: f.y.next(p.y, dt), visibility: p.visibility }
    })
  }
}

/**
 * Smooths a finished clip without lag. Any live filter trails behind fast movement; running it
 * forwards and backwards and averaging cancels the delay, so the overlay sits on the body.
 */
export function smoothClip(raw: PoseFrame[]): PoseFrame[] {
  const pass = (frames: PoseFrame[], time: (t: number) => number) => {
    const smoother = new LandmarkSmoother()
    return frames.map(({ t, points }) => points && smoother.next(points, time(t)))
  }
  const forward = pass(raw, (t) => t)
  const backward = pass([...raw].reverse(), (t) => -t).reverse()
  return raw.map(({ t }, i) => {
    const [a, b] = [forward[i], backward[i]]
    if (!a || !b) return { t, points: null }
    return { t, points: a.map((p, n) => ({ x: (p.x + b[n].x) / 2, y: (p.y + b[n].y) / 2, visibility: p.visibility })) }
  })
}
