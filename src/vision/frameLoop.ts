/** Skip frames closer together than this, so 60 and 120 fps clips do not double the work. */
const MIN_FRAME_GAP_S = 1 / 32
/** Samples wanted per second of clip. Playback slows down on devices that cannot keep up. */
const TARGET_SAMPLES_PER_S = 20
const MIN_RATE = 0.2
const STALL_MS = 1500

interface FrameLoopOptions {
  signal: AbortSignal
  onFrame: (clipSeconds: number) => void
}

/**
 * Plays the clip once from the start and calls `onFrame` for each new frame.
 * Uses requestVideoFrameCallback where available, otherwise polls currentTime.
 */
export function playThrough(video: HTMLVideoElement, { signal, onFrame }: FrameLoopOptions): Promise<void> {
  return new Promise((resolve, reject) => {
    const hasFrameCallback = typeof video.requestVideoFrameCallback === 'function'
    let handle = 0
    let lastTime = -Infinity
    let lastProgressAt = performance.now()
    let averageMs = 0
    let settled = false

    const finish = (error?: unknown) => {
      if (settled) return
      settled = true
      if (hasFrameCallback) video.cancelVideoFrameCallback(handle)
      else clearTimeout(handle)
      clearInterval(watchdog)
      video.removeEventListener('ended', onEnded)
      video.removeEventListener('error', onError)
      signal.removeEventListener('abort', onAbort)
      video.pause()
      video.playbackRate = 1
      if (error) reject(error)
      else resolve()
    }
    const onEnded = () => finish()
    const onError = () => finish(new Error('The video stopped decoding partway through.'))
    const onAbort = () => finish(new DOMException('Cancelled', 'AbortError'))

    const handleFrame = (time: number) => {
      if (time - lastTime < MIN_FRAME_GAP_S) return
      lastTime = time
      const started = performance.now()
      try {
        onFrame(time)
      } catch (error) {
        finish(error)
        return
      }
      lastProgressAt = performance.now()
      const cost = lastProgressAt - started
      averageMs = averageMs ? averageMs * 0.85 + cost * 0.15 : cost
      const affordable = 1000 / (averageMs * 1.3 * TARGET_SAMPLES_PER_S)
      const rate = Math.min(1, Math.max(MIN_RATE, affordable))
      if (Math.abs(rate - video.playbackRate) > 0.08) video.playbackRate = rate
    }

    const schedule = () => {
      if (settled) return
      if (hasFrameCallback) {
        handle = video.requestVideoFrameCallback((_now, meta) => {
          handleFrame(meta.mediaTime)
          schedule()
        })
      } else {
        handle = window.setTimeout(() => {
          if (!video.seeking && video.readyState >= 2) handleFrame(video.currentTime)
          schedule()
        }, 16)
      }
    }

    // Browsers pause muted video in hidden tabs. Pick up again when the tab returns.
    const watchdog = setInterval(() => {
      if (document.hidden || performance.now() - lastProgressAt < STALL_MS) return
      if (video.ended) finish()
      else if (video.paused) video.play().catch(finish)
    }, 500)

    video.addEventListener('ended', onEnded)
    video.addEventListener('error', onError)
    signal.addEventListener('abort', onAbort)
    if (signal.aborted) return onAbort()

    video.muted = true
    seekTo(video, 0)
      .then(() => {
        if (settled) return
        schedule()
        return video.play()
      })
      .catch(finish)
  })
}

/** Resolves once the frame at `seconds` is decoded, or after a short timeout. */
export function seekTo(video: HTMLVideoElement, seconds: number): Promise<void> {
  const target = Math.max(0, Math.min(seconds, (video.duration || seconds) - 0.01))
  if (Math.abs(video.currentTime - target) < 0.001 && video.readyState >= 2) return Promise.resolve()
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer)
      video.removeEventListener('seeked', done)
      resolve()
    }
    const timer = setTimeout(done, 2000)
    video.addEventListener('seeked', done)
    video.currentTime = target
  })
}
