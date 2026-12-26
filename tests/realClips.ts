import { readdirSync, readFileSync } from 'node:fs'
import type { ExerciseId } from '../src/hud/exerciseRules'
import type { PoseFrame } from '../src/vision/landmarks'
import { blank } from './helpers'

/** Joint positions from openly licensed clips, with rep counts checked by eye. */
const dir = new URL('./fixtures/', import.meta.url)
export const clips = readdirSync(dir).map((name) => {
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
