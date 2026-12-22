import {
  distance, jointAngle, JOINTS, leanFromVertical, LM, median, MIN_VISIBILITY, midpoint, signedAngle, SIDES, visible,
  type Joint, type Point, type PoseFrame, type Side,
} from '../vision/landmarks'

/**
 * Everything RepVision can measure on one side of the body in one frame. Angles are in degrees.
 * Lengths are in % of torso length. Null when a joint involved is hidden.
 */
export type Quantity =
  | 'elbow' | 'knee'
  /** Shoulder-hip-knee. 180 is fully open. */
  | 'hip'
  /** Upper arm away from the torso, 0 hanging down to 180 overhead. */
  | 'armRaise'
  /** Same angle with a direction, for measuring drift. */
  | 'upperArm'
  /** Torso away from vertical: signed for drift, and as a plain size. */
  | 'lean' | 'leanSize'
  /** Shoulder-hip-leg line. 180 is a straight plank. */
  | 'bodyLine'
  /** Shin away from vertical. */
  | 'shin'
  /** Elbow past the shoulder-hip line towards the back. */
  | 'elbowPastTorso'
  /** Hips below knee height. Positive is below parallel. */
  | 'hipBelowKnee'
  /** Hand above the shoulder. */
  | 'handAboveShoulder'
  /** Hand above the hip. */
  | 'handAboveHip'
  /** Sideways gap between hand and ankle. */
  | 'handFromFoot'
  /** Hand above the ankle. */
  | 'handAboveFoot'
  | 'hipAboveFoot'
  /** Gap between the two feet along the picture. From the side, a split stance. */
  | 'footSplit'
  /** Moving joint above its contact point: shoulders above the bar, hips above the feet. Set by the analyzer. */
  | 'aboveContact'
  /** How far the contact hand or foot really is from where it should be fixed. Set by the analyzer. */
  | 'contactGap'

export type Quantities = Record<Quantity, number | null>

export interface XY {
  x: number
  y: number
}

/** Middle of the grip: a little past the wrist, along the forearm. */
export const gripPoint = (elbow: XY, wrist: XY): XY => ({
  x: wrist.x + (wrist.x - elbow.x) * 0.25,
  y: wrist.y + (wrist.y - elbow.y) * 0.25,
})

export function torsoLength(points: Point[] | null): number | null {
  const lengths: number[] = SIDES.filter((s) => visible(points, JOINTS[s].shoulder, JOINTS[s].hip)).map((s) =>
    distance(points![JOINTS[s].shoulder], points![JOINTS[s].hip]),
  )
  if (lengths.length) return lengths.reduce((a, b) => a + b) / lengths.length
  // Hips out of shot, as in a chest-up clip: shoulder width is close to 3/4 of torso length face on.
  return visible(points, LM.leftShoulder, LM.rightShoulder)
    ? distance(points[LM.leftShoulder], points[LM.rightShoulder]) / 0.75
    : null
}

export function torsoLean(points: Point[], side: Side): number | null {
  if (visible(points, LM.leftShoulder, LM.rightShoulder, LM.leftHip, LM.rightHip)) {
    return leanFromVertical(
      midpoint(points[LM.leftShoulder], points[LM.rightShoulder]),
      midpoint(points[LM.leftHip], points[LM.rightHip]),
    )
  }
  const { shoulder, hip } = JOINTS[side]
  return visible(points, shoulder, hip) ? leanFromVertical(points[shoulder], points[hip]) : null
}

export function measureSide(points: Point[], side: Side, torso: number): Quantities {
  const j = JOINTS[side]
  const has = (...names: Joint[]) => visible(points, ...names.map((n) => j[n]))
  const at = (name: Joint) => points[j[name]]
  const percent = (units: number) => (units / torso) * 100
  const lean = torsoLean(points, side)

  let elbowPastTorso: number | null = null
  if (has('shoulder', 'elbow', 'hip')) {
    const [shoulder, elbow, hip] = [at('shoulder'), at('elbow'), at('hip')]
    // Normal to the torso line, turned to point upward: the back side of someone bent over.
    const nx = hip.y - shoulder.y
    const ny = shoulder.x - hip.x
    const length = Math.hypot(nx, ny) || 1
    const up = ny <= 0 ? 1 : -1
    elbowPastTorso = percent((((elbow.x - shoulder.x) * nx + (elbow.y - shoulder.y) * ny) / length) * up)
  }
  const upperArm = has('hip', 'shoulder', 'elbow') ? signedAngle(at('hip'), at('shoulder'), at('elbow')) : null
  const leg: Joint = has('ankle') ? 'ankle' : 'knee'
  return {
    elbow: has('shoulder', 'elbow', 'wrist') ? jointAngle(at('shoulder'), at('elbow'), at('wrist')) : null,
    knee: has('hip', 'knee', 'ankle') ? jointAngle(at('hip'), at('knee'), at('ankle')) : null,
    hip: has('shoulder', 'hip', 'knee') ? jointAngle(at('shoulder'), at('hip'), at('knee')) : null,
    armRaise: upperArm === null ? null : Math.abs(upperArm),
    upperArm,
    lean,
    leanSize: lean === null ? null : Math.abs(lean),
    bodyLine: has('shoulder', 'hip', leg) ? jointAngle(at('shoulder'), at('hip'), at(leg)) : null,
    shin: has('knee', 'ankle') ? Math.abs(leanFromVertical(at('knee'), at('ankle'))) : null,
    elbowPastTorso,
    hipBelowKnee: has('hip', 'knee') ? percent(at('hip').y - at('knee').y) : null,
    handAboveShoulder: has('shoulder', 'wrist') ? percent(at('shoulder').y - at('wrist').y) : null,
    handAboveHip: has('hip', 'wrist') ? percent(at('hip').y - at('wrist').y) : null,
    handFromFoot: has('wrist', 'ankle') ? percent(Math.abs(at('wrist').x - at('ankle').x)) : null,
    handAboveFoot: has('wrist', 'ankle') ? percent(at('ankle').y - at('wrist').y) : null,
    hipAboveFoot: has('hip', 'ankle') ? percent(at('ankle').y - at('hip').y) : null,
    footSplit: visible(points, LM.leftAnkle, LM.rightAnkle)
      ? percent(Math.abs(points[LM.leftAnkle].x - points[LM.rightAnkle].x))
      : null,
    aboveContact: null,
    contactGap: null,
  }
}

/** Averages whichever sides can be seen, for lifts where both sides work as one. */
export function measureBoth(points: Point[], torso: number): Quantities {
  const [a, b] = SIDES.map((s) => measureSide(points, s, torso))
  const out = { ...a }
  for (const key of Object.keys(a) as Quantity[]) {
    const [x, y] = [a[key], b[key]]
    out[key] = x === null ? y : y === null ? x : (x + y) / 2
  }
  return out
}

/** Average position of a joint over the sides that can be seen. */
export function jointCentre(points: Point[], joint: Joint): XY | null {
  const seen = SIDES.map((s) => points[JOINTS[s][joint]]).filter((p) => p.visibility >= MIN_VISIBILITY)
  if (!seen.length) return null
  return { x: seen.reduce((a, p) => a + p.x, 0) / seen.length, y: seen.reduce((a, p) => a + p.y, 0) / seen.length }
}

/** Time either side used to find a fixed contact point. */
const CONTACT_WINDOW_S = 1.5

/**
 * Height of whatever does not move: hands on a bar or floor, or feet on the ground. Wrists and ankles
 * are often hidden or misread, so each is taken over a few seconds, never trusted frame by frame.
 */
export function contactHeights(frames: PoseFrame[], joint: 'wrist' | 'ankle'): Array<number | null> {
  let from = 0
  let to = 0
  return frames.map(({ t }) => {
    while (frames[from].t < t - CONTACT_WINDOW_S) from++
    while (to < frames.length && frames[to].t <= t + CONTACT_WINDOW_S) to++
    const near = frames.slice(from, to)
    const heights = SIDES.flatMap((side) => {
      const index = JOINTS[side][joint]
      const ys = near.flatMap(({ points }) => (visible(points, index) ? [points[index].y] : []))
      return ys.length >= Math.min(5, near.length) ? [median(ys)!] : []
    })
    if (!heights.length) return null
    // Feet can be at different depths or one can lift, so the ground is the lower one. Hands are averaged.
    return joint === 'ankle' ? Math.max(...heights) : heights.reduce((a, b) => a + b) / heights.length
  })
}
