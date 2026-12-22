/** BlazePose landmark indices used by RepVision. */
export const LM = {
  nose: 0,
  leftEye: 2,
  rightEye: 5,
  mouthLeft: 9,
  mouthRight: 10,
  leftShoulder: 11,
  rightShoulder: 12,
  leftElbow: 13,
  rightElbow: 14,
  leftWrist: 15,
  rightWrist: 16,
  leftHip: 23,
  rightHip: 24,
  leftKnee: 25,
  rightKnee: 26,
  leftAnkle: 27,
  rightAnkle: 28,
  leftHeel: 29,
  rightHeel: 30,
} as const

export const LANDMARK_COUNT = 33
export const MIN_VISIBILITY = 0.65

export type Side = 'left' | 'right'

export const ARM = {
  left: { shoulder: LM.leftShoulder, elbow: LM.leftElbow, wrist: LM.leftWrist, hip: LM.leftHip },
  right: { shoulder: LM.rightShoulder, elbow: LM.rightElbow, wrist: LM.rightWrist, hip: LM.rightHip },
} as const

export const JOINTS = {
  left: { ...ARM.left, knee: LM.leftKnee, ankle: LM.leftAnkle },
  right: { ...ARM.right, knee: LM.rightKnee, ankle: LM.rightAnkle },
} as const

export type Joint = keyof (typeof JOINTS)['left']
export const SIDES: readonly Side[] = ['left', 'right']

export const BONES: ReadonlyArray<readonly [number, number]> = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28],
  [27, 29], [28, 30], [29, 31], [30, 32], [27, 31], [28, 32],
]

export interface Point {
  /** Horizontal position in frame heights, so angles are not distorted by aspect ratio. */
  x: number
  /** Vertical position in frame heights, increasing downward. */
  y: number
  visibility: number
}

export interface PoseFrame {
  /** Position in the clip, in seconds. */
  t: number
  /** 33 smoothed points, or null when nobody was found. */
  points: Point[] | null
}

export function visible(points: Point[] | null, ...indices: number[]): points is Point[] {
  return points !== null && indices.every((i) => points[i].visibility >= MIN_VISIBILITY)
}

export const midpoint = (a: Point, b: Point): Point => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
  visibility: Math.min(a.visibility, b.visibility),
})

export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

const DEG = 180 / Math.PI

/** Signed angle at `vertex` from ray `a` to ray `b`, in degrees (-180 to 180). */
export function signedAngle(a: Point, vertex: Point, b: Point): number {
  const ax = a.x - vertex.x
  const ay = a.y - vertex.y
  const bx = b.x - vertex.x
  const by = b.y - vertex.y
  return Math.atan2(ax * by - ay * bx, ax * bx + ay * by) * DEG
}

/** Interior joint angle at `vertex`, in degrees (0 to 180). */
export const jointAngle = (a: Point, vertex: Point, b: Point) => Math.abs(signedAngle(a, vertex, b))

/** Lean of the hip-to-shoulder line away from vertical, in signed degrees. 0 is upright. */
export const leanFromVertical = (shoulder: Point, hip: Point) =>
  Math.atan2(shoulder.x - hip.x, hip.y - shoulder.y) * DEG

export function median(values: number[]): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = sorted.length >> 1
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}
