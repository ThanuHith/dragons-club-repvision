import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { analyze, type Analysis, type Rep } from '../hud/analyzer'
import type { ExerciseId } from '../hud/exerciseRules'
import { captureKeyframes, type Keyframe } from '../hud/keyframes'
import { calibrateFromHeight } from '../vision/calibration'
import { playThrough, seekTo } from '../vision/frameLoop'
import type { PoseFrame } from '../vision/landmarks'
import { PoseEngine, type ModelId } from '../vision/poseEngine'
import { LandmarkSmoother, smoothClip } from '../vision/smoothing'

export type Status = 'empty' | 'ready' | 'loading-model' | 'analyzing' | 'capturing' | 'done'

export interface Clip {
  url: string
  name: string
  file: File
}

/** How often the live HUD re-scores the clip while tracking runs. */
const LIVE_ANALYSIS_MS = 200

const isAbort = (error: unknown) => error instanceof DOMException && error.name === 'AbortError'

/** A big clip can still be opening when Analyze is pressed. */
function metadataLoaded(video: HTMLVideoElement, signal: AbortSignal): Promise<void> {
  if (video.readyState >= HTMLMediaElement.HAVE_METADATA) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const done = new AbortController()
    const settle = (finish: () => void) => () => {
      done.abort()
      finish()
    }
    const once = { signal: done.signal }
    video.addEventListener('loadedmetadata', settle(resolve), once)
    video.addEventListener('error', settle(() => reject(new Error('The video could not be opened.'))), once)
    signal.addEventListener('abort', settle(() => reject(new DOMException('Stopped', 'AbortError'))), once)
  })
}

/** Owns one clip from upload to report. Nothing here is written to disk or sent anywhere. */
export function useRepSession(
  exercise: ExerciseId, heightCm: number | null, model: ModelId,
  /** Called with the finished track just before it is scored, so the exercise can still be corrected. */
  onTracked: (frames: PoseFrame[]) => void,
) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const onTrackedRef = useRef(onTracked)
  useEffect(() => {
    onTrackedRef.current = onTracked
  })
  const engineRef = useRef<PoseEngine | null>(null)
  const urlRef = useRef<string | null>(null)
  const jobRef = useRef<AbortController | null>(null)
  /** Everything the canvas needs, readable from an animation frame without re-rendering React. */
  const hudRef = useRef<{ frames: PoseFrame[]; analysis: Analysis | null }>({ frames: [], analysis: null })

  const [clip, setClip] = useState<Clip | null>(null)
  const [status, setStatus] = useState<Status>('empty')
  const [error, setError] = useState<string | null>(null)
  const [videoHeight, setVideoHeight] = useState(1)
  const [progress, setProgress] = useState(0)
  const [lowVisibility, setLowVisibility] = useState(false)
  const [frames, setFrames] = useState<PoseFrame[]>([])
  const [keyframes, setKeyframes] = useState<Keyframe[]>([])

  const calibration = useMemo(() => calibrateFromHeight(frames, heightCm), [frames, heightCm])
  const analysis = useMemo(
    () => (frames.length ? analyze(frames, exercise, calibration) : null),
    [frames, exercise, calibration],
  )

  const discard = useCallback(() => {
    jobRef.current?.abort()
    jobRef.current = null
    if (urlRef.current) URL.revokeObjectURL(urlRef.current)
    urlRef.current = null
    hudRef.current = { frames: [], analysis: null }
  }, [])

  const resetState = useCallback((next: Clip | null) => {
    setClip(next)
    setStatus(next ? 'ready' : 'empty')
    setError(null)
    setProgress(0)
    setLowVisibility(false)
    setFrames([])
    setKeyframes([])
  }, [])

  const clear = useCallback(() => {
    discard()
    resetState(null)
  }, [discard, resetState])

  const load = useCallback(
    (file: File) => {
      discard()
      if (file.type && !file.type.startsWith('video/')) {
        resetState(null)
        setError('That file isn’t a video. Choose an MP4, MOV or WebM clip.')
        return
      }
      urlRef.current = URL.createObjectURL(file)
      resetState({ url: urlRef.current, name: file.name, file })
    },
    [discard, resetState],
  )

  const reportUnplayable = useCallback(() => {
    if (!urlRef.current) return
    clear()
    setError('This browser can’t play that clip. Export it as an MP4 (H.264) and try again.')
  }, [clear])

  const start = useCallback(async () => {
    const video = videoRef.current
    if (!video) return
    jobRef.current?.abort()
    const job = new AbortController()
    jobRef.current = job
    setError(null)
    setProgress(0)
    setFrames([])
    setKeyframes([])
    hudRef.current = { frames: [], analysis: null }

    try {
      if (engineRef.current?.model !== model) {
        setStatus('loading-model')
        engineRef.current?.close()
        engineRef.current = null
        const engine = await PoseEngine.create(model)
        if (job.signal.aborted) {
          engine.close()
          return
        }
        engineRef.current = engine
      }
      const engine = engineRef.current
      await metadataLoaded(video, job.signal)
      if (!video.videoWidth) throw new Error('The video has no picture to analyse.')
      setVideoHeight(video.videoHeight)
      setStatus('analyzing')
      engine.startClip(video.videoWidth, video.videoHeight)

      const smoother = new LandmarkSmoother()
      const collected: PoseFrame[] = []
      const unsmoothed: PoseFrame[] = []
      let analysedAt = 0
      await playThrough(video, {
        signal: job.signal,
        onFrame: (t) => {
          const raw = engine.detect(video, t)
          unsmoothed.push({ t, points: raw })
          collected.push({ t, points: raw && smoother.next(raw, t) })
          const now = performance.now()
          if (now - analysedAt < LIVE_ANALYSIS_MS) return
          analysedAt = now
          const live = analyze(collected, exercise, null, true)
          hudRef.current = { frames: collected, analysis: live }
          setProgress(video.duration ? t / video.duration : 0)
          const recent = collected.slice(-15)
          const track = live.tracks.find((k) => k.side === live.mainSide)
          const readable = track ? track.samples.slice(-recent.length).filter((s) => s.value !== null).length : 0
          setLowVisibility(collected.length > 15 && readable / recent.length < 0.5)
        },
      })
      setLowVisibility(false)
      if (!collected.some((f) => f.points)) {
        setStatus('ready')
        setError('No person was found in this clip. Check that your whole body is in shot and well lit.')
        return
      }
      const smooth = smoothClip(unsmoothed)
      onTrackedRef.current(smooth)
      setFrames(smooth) // the effect below captures keyframes, then marks the session done
      setStatus('capturing')
    } catch (cause) {
      if (isAbort(cause)) return
      console.error(cause)
      setStatus('ready')
      const hadEngine = engineRef.current !== null
      // A tracker that has thrown stays broken, so the next attempt starts with a new one.
      try {
        engineRef.current?.close()
      } catch {
        // Already unusable.
      }
      engineRef.current = null
      setError(
        hadEngine
          ? 'Analysis stopped early. Try again, or switch to the Lite model.'
          : 'The pose model didn’t load. Check that the app’s model files are in place, then try again.',
      )
    }
  }, [exercise, model])

  const cancel = useCallback(() => {
    jobRef.current?.abort()
    hudRef.current = { frames: [], analysis: null }
    setLowVisibility(false)
    setStatus('ready')
  }, [])

  // Keep the canvas in step with the scored result.
  useEffect(() => {
    if (analysis) hudRef.current = { frames, analysis }
  }, [frames, analysis])

  // Snapshot reps after tracking, and again if switching exercise finds different ones.
  // Keyed on rep timing, because a height change rebuilds the reps without moving them.
  const repsRef = useRef<Rep[]>([])
  const exerciseRef = useRef(exercise)
  const repKey = analysis ? analysis.exercise + analysis.reps.map((r) => `${r.side}${r.start}-${r.turn}`).join() : null
  useEffect(() => {
    repsRef.current = analysis?.reps ?? []
    if (analysis) exerciseRef.current = analysis.exercise
  }, [analysis])
  useEffect(() => {
    const video = videoRef.current
    if (!video || repKey === null || !frames.length) return
    const reps = repsRef.current
    const job = new AbortController()
    jobRef.current = job
    setStatus('capturing')
    video.pause()
    captureKeyframes(video, frames, reps, exerciseRef.current, job.signal)
      .then(async (shots) => {
        await seekTo(video, reps[0]?.start ?? 0)
        if (job.signal.aborted) return
        setKeyframes(shots)
        setStatus('done')
      })
      .catch((cause) => {
        if (isAbort(cause)) return
        console.error(cause)
        setKeyframes([])
        setStatus('done') // scores are still good without pictures
      })
    return () => job.abort()
  }, [frames, repKey])

  // Release the video and the model when the app goes away.
  useEffect(
    () => () => {
      discard()
      engineRef.current?.close()
      engineRef.current = null
    },
    [discard],
  )

  return {
    videoRef, hudRef, clip, status, error, progress, lowVisibility, analysis, calibration, keyframes, videoHeight, frames,
    load, start, cancel, clear, reportUnplayable,
  }
}
