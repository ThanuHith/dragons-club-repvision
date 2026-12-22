import type { Point, PoseFrame } from '../src/vision/landmarks'

const rad = (d: number) => (d * Math.PI) / 180
type XY = [number, number]
const TORSO = 0.28
const UPPER = 0.17
const FORE = 0.15

export function blank(): Point[] {
  return Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0 }))
}
export function put(points: Point[], i: number, [x, y]: XY, visibility = 0.95) {
  points[i] = { x, y, visibility }
}
/** Point `length` away from `from`, `deg` clockwise from straight down (y grows downward). */
const hang = ([x, y]: XY, length: number, deg: number): XY => [x - length * Math.sin(rad(deg)), y + length * Math.cos(rad(deg))]

/** The model still guesses a position for hidden joints, close behind the visible side. */
function hideFarSide(p: Point[]) {
  for (const i of [11, 13, 15, 23]) p[i + 1] = { ...p[i], visibility: 0.3 }
}

/** Side-view standing curl of the left arm. `flex` is 180 minus the elbow angle. */
export function curlPose(flex: number, { lean = 0, drift = 0, right = null as number | null } = {}): Point[] {
  const p = blank()
  const hip: XY = [0.8, 0.55]
  const shoulder: XY = [hip[0] + TORSO * Math.sin(rad(lean)), hip[1] - TORSO * Math.cos(rad(lean))]
  const arm = (s: number, e: number, w: number, h: number, f: number, dx: number) => {
    const sh: XY = [shoulder[0] + dx, shoulder[1]]
    const elbow = hang(sh, UPPER, -drift)
    put(p, s, sh)
    put(p, h, [hip[0] + dx, hip[1]])
    put(p, e, elbow)
    put(p, w, hang(elbow, FORE, -drift - f))
  }
  arm(11, 13, 15, 23, flex, 0)
  if (right !== null) arm(12, 14, 16, 24, right, 0.02)
  else hideFarSide(p)
  return p
}

/** Side-view row, torso `lean` degrees from upright. `pull` runs 0 (arm hanging) to 1 (elbow past the back). */
export function rowPose(pull: number, lean = 70): Point[] {
  const p = blank()
  const hip: XY = [0.6, 0.5]
  const shoulder: XY = [hip[0] + TORSO * Math.sin(rad(lean)), hip[1] - TORSO * Math.cos(rad(lean))]
  const elbow = hang(shoulder, UPPER, pull * 115)
  put(p, 11, shoulder)
  put(p, 23, hip)
  put(p, 13, elbow)
  put(p, 15, hang(elbow, FORE, 0))
  hideFarSide(p)
  return p
}

/** Front-view pull-up. `pull` runs 0 (dead hang) to 1 (chin over the bar). */
export function pullupPose(pull: number, sway = 0): Point[] {
  const p = blank()
  const bar = 0.2
  const reach = (UPPER + FORE) * 0.99 * (1 - pull) + 0.04 * pull
  for (const [side, s, e, w, h] of [[-1, 12, 14, 16, 24], [1, 11, 13, 15, 23]] as const) {
    const wrist: XY = [0.8 + side * 0.1, bar]
    const shoulder: XY = [0.8 + side * 0.09, bar + reach]
    const d = Math.hypot(wrist[0] - shoulder[0], reach)
    const a = Math.acos(Math.min(1, (UPPER ** 2 + d ** 2 - FORE ** 2) / (2 * UPPER * d)))
    const base = Math.atan2(wrist[1] - shoulder[1], wrist[0] - shoulder[0])
    put(p, s, shoulder)
    put(p, w, wrist)
    put(p, e, [shoulder[0] + UPPER * Math.cos(base + side * a), shoulder[1] + UPPER * Math.sin(base + side * a)])
    put(p, h, [shoulder[0] + TORSO * Math.sin(rad(sway)), shoulder[1] + TORSO * Math.cos(rad(sway))])
  }
  const noseY = bar + reach - 0.11
  put(p, 0, [0.8, noseY])
  put(p, 9, [0.81, noseY + 0.025])
  put(p, 10, [0.79, noseY + 0.025])
  return p
}

export interface RepShape {
  lift?: number
  hold?: number
  lower?: number
  rest?: number
}

/** 0-to-1 effort over time for `count` reps, sampled at 25 fps with smooth starts and stops. */
export function effort(count: number, { lift = 0.8, hold = 0.4, lower = 2.2, rest = 0.6 }: RepShape = {}): Array<[number, number]> {
  const total = rest + count * (lift + hold + lower + rest)
  const ease = (x: number) => (1 - Math.cos(Math.PI * x)) / 2
  const out: Array<[number, number]> = []
  for (let i = 0; i / 25 <= total; i++) {
    const t = i / 25
    let u = t - rest
    if (u >= 0) u %= lift + hold + lower + rest
    out.push([t, u < 0 ? 0 : u < lift ? ease(u / lift) : u < lift + hold ? 1 : u < lift + hold + lower ? 1 - ease((u - lift - hold) / lower) : 0])
  }
  return out
}

export const film = (motion: Array<[number, number]>, pose: (e: number, t: number) => Point[] | null): PoseFrame[] =>
  motion.map(([t, e]) => ({ t, points: pose(e, t) }))

type Body = {
  /** Torso from upright, degrees, tipping towards the facing direction (+x). */
  lean?: number
  /** Upper arm from hanging straight down, degrees forward. */
  arm?: number
  elbow?: number
  /** Thigh from straight down, degrees forward. */
  thigh?: number
  knee?: number
  hip?: XY
}

/** Whole body from the side, both sides together. Angles place each limb from the hip outward. */
export function sideBody({ lean = 0, arm = 0, elbow = 170, thigh = 0, knee = 175, hip = [0.8, 0.5] }: Body): Point[] {
  const p = blank()
  const from = ([x, y]: XY, length: number, deg: number): XY => [x + length * Math.sin(rad(deg)), y + length * Math.cos(rad(deg))]
  const shoulder = from(hip, TORSO, 180 - lean)
  const elbowAt = from(shoulder, UPPER, arm)
  const wrist = from(elbowAt, FORE, arm + (180 - elbow))
  const kneeAt = from(hip, 0.24, thigh)
  const ankle = from(kneeAt, 0.24, thigh - (180 - knee))
  for (const side of [0, 1]) {
    const dx = side * 0.01
    const at = ([x, y]: XY): XY => [x + dx, y]
    put(p, 11 + side, at(shoulder))
    put(p, 13 + side, at(elbowAt))
    put(p, 15 + side, at(wrist))
    put(p, 23 + side, at(hip))
    put(p, 25 + side, at(kneeAt))
    put(p, 27 + side, at(ankle))
  }
  return p
}

/** Slides a pose so one joint sits at a fixed spot, like feet on the floor or hands on a bar. */
export function pin(points: Point[], joint: number, [x, y]: XY): Point[] {
  const dx = x - points[joint].x
  const dy = y - points[joint].y
  return points.map((q) => (q.visibility ? { ...q, x: q.x + dx, y: q.y + dy } : q))
}
