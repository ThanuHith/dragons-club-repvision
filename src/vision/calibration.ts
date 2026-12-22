import {
  distance, jointAngle, leanFromVertical, LM, median, visible, type Point, type PoseFrame,
} from './landmarks'

/**
 * Lengths as a share of standing height (Drillis & Contini segment ratios). Eye height is 0.936 of
 * stature and the heel landmark sits a little above the floor.
 */
const EYE_TO_HEEL_RATIO = 0.91
const SEGMENTS = [
  { ratio: 0.245, joints: [[LM.leftHip, LM.leftKnee], [LM.rightHip, LM.rightKnee]] },
  { ratio: 0.246, joints: [[LM.leftKnee, LM.leftAnkle], [LM.rightKnee, LM.rightAnkle]] },
  { ratio: 0.288, joints: [[LM.leftShoulder, LM.leftHip], [LM.rightShoulder, LM.rightHip]] },
  { ratio: 0.186, joints: [[LM.leftShoulder, LM.leftElbow], [LM.rightShoulder, LM.rightElbow]] },
] as const
const MIN_FRAMES = 5

export interface Calibration {
  /** Real-world centimetres per frame height. Divide by the video's pixel height for cmPerPixel. */
  cmPerFrameHeight: number
  /** `standing` measures head to heel. `limbs` is a rougher estimate for clips with no standing pose. */
  method: 'standing' | 'limbs'
}

const SIDES = [
  { eye: LM.leftEye, shoulder: LM.leftShoulder, hip: LM.leftHip, knee: LM.leftKnee, ankle: LM.leftAnkle, heel: LM.leftHeel },
  { eye: LM.rightEye, shoulder: LM.rightShoulder, hip: LM.rightHip, knee: LM.rightKnee, ankle: LM.rightAnkle, heel: LM.rightHeel },
]

/** Eye-to-heel length in frame heights when standing tall. One visible side is enough, for side views. */
function standingLength(points: Point[] | null): number | null {
  for (const s of SIDES) {
    if (!visible(points, s.eye, s.shoulder, s.hip, s.knee, s.ankle, s.heel)) continue
    if (Math.abs(leanFromVertical(points[s.shoulder], points[s.hip])) > 12) continue
    if (jointAngle(points[s.hip], points[s.knee], points[s.ankle]) < 160) continue
    const length = points[s.heel].y - points[s.eye].y
    if (length > 0.2) return length
  }
  return null
}

/** Frame heights per unit of stature, from limb lengths seen across the clip. */
function limbScale(frames: PoseFrame[]): number | null {
  const estimates = SEGMENTS.flatMap(({ ratio, joints }) => {
    const lengths = frames.flatMap(({ points }) =>
      joints.flatMap(([a, b]) => (visible(points, a, b) ? [distance(points[a], points[b])] : [])),
    )
    if (lengths.length < MIN_FRAMES * 2) return []
    // A limb only looks its full length when it is square to the camera, so use its longest showing.
    lengths.sort((x, y) => x - y)
    return [lengths[Math.floor(lengths.length * 0.9)] / ratio]
  }).sort((x, y) => y - x)
  if (estimates.length < 2) return null
  // Foreshortening only ever makes limbs look short, so lean on the two longest estimates.
  return (estimates[0] + estimates[1]) / 2
}

/** Estimates real-world scale from the user's height. Null when too little of the body is visible. */
export function calibrateFromHeight(frames: PoseFrame[], heightCm: number | null): Calibration | null {
  if (!heightCm) return null
  const lengths = frames.map((f) => standingLength(f.points)).filter((v) => v !== null)
  const standing = median(lengths)
  if (standing !== null && lengths.length >= MIN_FRAMES) {
    return { cmPerFrameHeight: (heightCm * EYE_TO_HEEL_RATIO) / standing, method: 'standing' }
  }
  const limbs = limbScale(frames)
  return limbs ? { cmPerFrameHeight: heightCm / limbs, method: 'limbs' } : null
}
