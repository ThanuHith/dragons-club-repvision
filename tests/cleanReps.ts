import type { ExerciseId } from '../src/hud/exerciseRules'
import type { Point } from '../src/vision/landmarks'
import { pin, pullupPose, sideBody } from './helpers'

export const FLOOR: [number, number] = [0.8, 0.95]
export const mix = (from: number, to: number, e: number) => from + (to - from) * e

/** One clean rep of each exercise, as a pose for effort 0 (start) to 1 (turning point). */
export const CLEAN: Partial<Record<ExerciseId, (e: number) => Point[]>> = {
  squat: (e) => pin(sideBody({ lean: mix(3, 35, e), thigh: mix(0, 88, e), knee: mix(176, 75, e), arm: 60, elbow: 60 }), 27, FLOOR),
  deadlift: (e) => pin(sideBody({ lean: mix(60, 2, e), thigh: mix(45, 0, e), knee: mix(115, 176, e), arm: mix(-8, 0, e) }), 27, FLOOR),
  rdl: (e) => pin(sideBody({ lean: mix(2, 72, e), thigh: mix(0, 28, e), knee: mix(174, 158, e), arm: mix(0, -12, e) }), 27, FLOOR),
  legextension: (e) => sideBody({ lean: -8, thigh: 88, knee: mix(88, 168, e), arm: 10 }),
  dip: (e) => pin(sideBody({ lean: 12, arm: mix(0, -55, e), elbow: mix(172, 85, e), thigh: -20, knee: 90 }), 15, [0.8, 0.5]),
  pushup: (e) => {
    const p = pin(sideBody({ lean: 80, arm: mix(10, -50, e), elbow: mix(172, 85, e), thigh: -80, knee: 178 }), 15, [0.9, 0.9])
    return p
  },
  bench: (e) => sideBody({ lean: -88, arm: mix(178, 100, e), elbow: mix(172, 80, e), thigh: 80, knee: 90 }),
  press: (e) => sideBody({ lean: 0, arm: mix(50, 175, e), elbow: mix(50, 172, e) }),
  pulldown: (e) => sideBody({ lean: -8, arm: mix(170, 25, e), elbow: mix(168, 45, e), thigh: 88, knee: 90 }),
  cablerow: (e) => sideBody({ lean: 0, arm: mix(75, -20, e), elbow: mix(170, 75, e), thigh: 80, knee: 150 }),
  pushdown: (e) => sideBody({ lean: 8, arm: mix(8, 2, e), elbow: mix(75, 170, e) }),
  thrust: (e) => pin(sideBody({ lean: mix(-55, -88, e), thigh: mix(118, 92, e), knee: mix(68, 92, e), arm: 20 }), 27, FLOOR),
  pullup: (e) => pullupPose(e),
}
