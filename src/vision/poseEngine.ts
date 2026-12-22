import type { PoseLandmarker } from '@mediapipe/tasks-vision'
import { distance, leanFromVertical, LM, median, midpoint, type Point } from './landmarks'

export type ModelId = 'lite' | 'full' | 'heavy'

const asset = (path: string) => new URL(`${import.meta.env.BASE_URL}${path}`, document.baseURI).href
const modelUrl = (model: ModelId) => asset(`models/pose_landmarker_${model}.task`)

/** The Heavy model is an optional download, so check before offering it. */
export async function isModelInstalled(model: ModelId): Promise<boolean> {
  try {
    const res = await fetch(modelUrl(model), { method: 'HEAD' })
    // Static hosts often answer unknown paths with index.html and a 200.
    return res.ok && !(res.headers.get('content-type') ?? '').includes('text/html')
  } catch {
    return false
  }
}

/**
 * MediaPipe throws if a timestamp repeats or goes backwards, which happens on seek, replay and
 * a second clip. This maps clip time onto a clock that only ever moves forward.
 */
export class MonotonicClock {
  private last = -1
  private offset = 0

  /** Call when clip time is about to jump (new clip, replay). */
  rebase() {
    this.offset = this.last + 1
  }

  next(clipMs: number): number {
    this.last = Math.max(this.last + 1, Math.round(this.offset + clipMs))
    return this.last
  }
}

/**
 * Longest side handed to the model. It crops to the person before scaling to 256 px, so a small
 * lifter in a tall clip needs some detail here, but 4K frames only cost time.
 */
const MAX_ANALYSIS_SIDE = 1024

/**
 * The tracker can slide off a person onto the background and shrink there without reporting it.
 * Bodies do not change size that fast, so a sudden jump in body size means tracking is lost.
 */
export class BodyGuard {
  private readonly recent: number[] = []

  /** True when this pose is upright enough and a believable size next to the last couple of seconds. */
  accepts(pose: Point[]): boolean {
    if (upsideDown(pose)) return false
    const size = bodySize(pose)
    const typical = median(this.recent)
    if (typical !== null && this.recent.length >= 5 && (size < typical * 0.6 || size > typical * 1.8)) return false
    this.recent.push(size)
    if (this.recent.length > 45) this.recent.shift()
    return true
  }
}

/**
 * The model sometimes reads raised arms as legs and stands the whole body on its head. Shoulders below
 * hips is not enough to tell: that is also a push-up seen from the front. Feet up in the air is.
 */
function upsideDown(p: Point[]): boolean {
  const shoulders = midpoint(p[LM.leftShoulder], p[LM.rightShoulder])
  const hips = midpoint(p[LM.leftHip], p[LM.rightHip])
  const feet = midpoint(p[LM.leftAnkle], p[LM.rightAnkle])
  if (Math.abs(leanFromVertical(shoulders, hips)) < 125) return false
  return hips.y - feet.y > bodySize(p) * 0.5
}

/**
 * Longest of several body lengths. Bending over shortens the torso on camera and turning shortens the
 * shoulders, but something always shows close to its full length unless the skeleton has collapsed.
 */
function bodySize(p: Point[]): number {
  const side = (shoulder: number, hip: number, knee: number, ankle: number) =>
    [distance(p[shoulder], p[hip]), distance(p[hip], p[knee]), distance(p[knee], p[ankle])]
  return Math.max(
    distance(p[LM.leftShoulder], p[LM.rightShoulder]) * 1.3,
    ...side(LM.leftShoulder, LM.leftHip, LM.leftKnee, LM.leftAnkle),
    ...side(LM.rightShoulder, LM.rightHip, LM.rightKnee, LM.rightAnkle),
  )
}

/** Browsers without a real GPU emulate WebGL in software, which is far slower than the CPU model. */
function hasHardwareGpu(): boolean {
  const gl = document.createElement('canvas').getContext('webgl2')
  if (!gl) return false
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  const renderer = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
  gl.getExtension('WEBGL_lose_context')?.loseContext()
  return !/swiftshader|llvmpipe|software|basic render/i.test(renderer)
}

export class PoseEngine {
  readonly model: ModelId
  private readonly landmarker: PoseLandmarker
  private readonly clock = new MonotonicClock()
  private guard = new BodyGuard()
  private rejected = 0
  private readonly canvas = document.createElement('canvas')
  private readonly ctx: CanvasRenderingContext2D

  private constructor(model: ModelId, landmarker: PoseLandmarker) {
    this.model = model
    this.landmarker = landmarker
    const ctx = this.canvas.getContext('2d', { alpha: false })
    if (!ctx) throw new Error('Canvas is not available in this browser.')
    this.ctx = ctx
  }

  static async create(model: ModelId): Promise<PoseEngine> {
    const { FilesetResolver, PoseLandmarker } = await import('@mediapipe/tasks-vision')
    const fileset = await FilesetResolver.forVisionTasks(asset('mediapipe').replace(/\/$/, ''))
    const load = (delegate: 'GPU' | 'CPU') =>
      PoseLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: modelUrl(model), delegate },
        runningMode: 'VIDEO',
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      })
    if (!hasHardwareGpu()) return new PoseEngine(model, await load('CPU'))
    try {
      return new PoseEngine(model, await load('GPU'))
    } catch (gpuError) {
      console.warn('GPU pose tracking unavailable, using CPU.', gpuError)
      return new PoseEngine(model, await load('CPU'))
    }
  }

  /** Forget the previous clip: size the analysis frame and drop any tracked person. */
  startClip(videoWidth: number, videoHeight: number) {
    const scale = Math.min(1, MAX_ANALYSIS_SIDE / Math.max(videoWidth, videoHeight))
    this.canvas.width = Math.max(1, Math.round(videoWidth * scale))
    this.canvas.height = Math.max(1, Math.round(videoHeight * scale))
    this.guard = new BodyGuard()
    this.rejected = 0
    this.clock.rebase()
    this.forgetPerson()
  }

  /**
   * Makes the tracker drop whoever it was following and search the next frame afresh. Setting any
   * option rebuilds the tracking graph, which takes about 20 ms.
   */
  private forgetPerson() {
    void this.landmarker.setOptions({ numPoses: 1 })
  }

  /** Raw pose for the video's current frame, in frame-height units. Null when nobody is found. */
  detect(video: HTMLVideoElement, clipSeconds: number): Point[] | null {
    const { width, height } = this.canvas
    const read = (): Point[] | null => {
      this.ctx.drawImage(video, 0, 0, width, height)
      const result = this.landmarker.detectForVideo(this.canvas, this.clock.next(clipSeconds * 1000))
      const aspect = width / height
      return result.landmarks[0]?.map((p) => ({ x: p.x * aspect, y: p.y, visibility: p.visibility ?? 0 })) ?? null
    }
    let pose = read()
    if (pose && !this.guard.accepts(pose)) {
      this.forgetPerson()
      pose = read()
      if (pose && !this.guard.accepts(pose)) pose = null
    }
    // A lasting change in size is real, such as a cut to a closer shot, so start judging afresh.
    this.rejected = pose ? 0 : this.rejected + 1
    if (this.rejected > 12) this.guard = new BodyGuard()
    return pose
  }

  close() {
    this.landmarker.close()
  }
}
