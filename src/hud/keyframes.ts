import { seekTo } from '../vision/frameLoop'
import { MIN_VISIBILITY, type PoseFrame } from '../vision/landmarks'
import type { Rep } from './analyzer'
import { EXERCISES, type ExerciseId } from './exerciseRules'
import { drawJointArc, drawSkeleton, sidesOf, type View } from './hudRenderer'
import { poseAt } from './live'

export interface Keyframe {
  rep: number
  moment: string
  /** The picture that best sums up the rep. */
  main: boolean
  dataUrl: string
  width: number
  height: number
}

const MAX_SIDE = 420
/** Past this many reps only the turning point is kept, to limit memory and PDF size. */
const FULL_DETAIL_REPS = 12
const MAX_REPS = 40

export interface Crop {
  x: number
  y: number
  width: number
  height: number
}

/** One crop around the lifter for the whole set, in video pixels, so every snapshot lines up. */
export function cropToLifter(frames: PoseFrame[], reps: Rep[], videoWidth: number, videoHeight: number): Crop {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const { t, points } of frames) {
    if (!points || !reps.some((r) => t >= r.start && t <= r.end)) continue
    for (const p of points) {
      if (p.visibility < MIN_VISIBILITY) continue
      left = Math.min(left, p.x)
      right = Math.max(right, p.x)
      top = Math.min(top, p.y)
      bottom = Math.max(bottom, p.y)
    }
  }
  const pad = 0.1
  const x0 = Math.max(0, (left - pad) * videoHeight)
  const y0 = Math.max(0, (top - pad) * videoHeight)
  const x1 = Math.min(videoWidth, (right + pad) * videoHeight)
  const y1 = Math.min(videoHeight, (bottom + pad) * videoHeight)
  // Nobody visible, or no reps: keep the whole picture.
  if (!(x1 - x0 > 32 && y1 - y0 > 32)) return { x: 0, y: 0, width: videoWidth, height: videoHeight }
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }
}

/** Steps through the finished clip and snapshots each rep. Images stay in memory only. */
export async function captureKeyframes(
  video: HTMLVideoElement, frames: PoseFrame[], reps: Rep[], exercise: ExerciseId, signal: AbortSignal,
): Promise<Keyframe[]> {
  const crop = cropToLifter(frames, reps, video.videoWidth, video.videoHeight)
  const scale = Math.min(1, MAX_SIDE / Math.max(crop.width, crop.height))
  const box = { width: Math.round(crop.width * scale), height: Math.round(crop.height * scale) }
  const view: View = {
    x: 0, y: 0, ...box,
    scale: scale * video.videoHeight,
    originX: -crop.x * scale,
    originY: -crop.y * scale,
  }
  const canvas = document.createElement('canvas')
  canvas.width = box.width
  canvas.height = box.height
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) return []

  const rules = EXERCISES[exercise]
  const shots: Keyframe[] = []
  for (const rep of reps.slice(0, MAX_REPS)) {
    const moments = [
      ...(reps.length <= FULL_DETAIL_REPS ? [{ moment: rules.phaseNames[0], t: rep.start, main: false }] : []),
      { moment: rules.phaseNames[2], t: rep.turn, main: true },
    ]
    for (const { moment, t, main } of moments) {
      await seekTo(video, t)
      if (signal.aborted) throw new DOMException('Cancelled', 'AbortError')
      ctx.drawImage(video, crop.x, crop.y, crop.width, crop.height, 0, 0, box.width, box.height)
      const points = poseAt(frames, t)
      if (points) {
        drawSkeleton(ctx, view, points, rules, sidesOf(rep.side))
        for (const side of sidesOf(rep.side)) drawJointArc(ctx, view, points, rules, side, true)
      }
      shots.push({ rep: rep.number, moment, main, dataUrl: canvas.toDataURL('image/jpeg', 0.82), ...box })
    }
  }
  return shots
}
