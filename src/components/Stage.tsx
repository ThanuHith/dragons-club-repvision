import { useEffect, useRef, useState, type DragEvent, type RefObject } from 'react'
import type { Analysis } from '../hud/analyzer'
import { DragonCanvas } from './DragonCanvas'
import { fitCanvas, fullView, renderOverlay } from '../hud/hudRenderer'
import { momentAt } from '../hud/live'
import type { Clip, Status } from '../session/useRepSession'
import type { PoseFrame } from '../vision/landmarks'

/** Same breakpoint as Tailwind's `lg`, where the telemetry panel sits next to the picture. */
const PANEL_BESIDE = '(min-width: 64rem)'

interface Props {
  clip: Clip | null
  status: Status
  progress: number
  lowVisibility: boolean
  videoRef: RefObject<HTMLVideoElement | null>
  hudRef: RefObject<{ frames: PoseFrame[]; analysis: Analysis | null }>
  onFile: (file: File) => void
  onUnplayable: () => void
}

export function Stage({ clip, status, progress, lowVisibility, videoRef, hudRef, onFile, onUnplayable }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [aspect, setAspect] = useState(16 / 9)
    const tracking = status === 'analyzing'

  useEffect(() => {
    if (!clip) return
    let raf = 0
    const draw = () => {
      raf = requestAnimationFrame(draw)
      const canvas = canvasRef.current
      const video = videoRef.current
      if (!canvas || !video) return
      const [width, height] = [canvas.clientWidth, canvas.clientHeight]
      const ctx = fitCanvas(canvas, width, height)
      const { frames, analysis } = hudRef.current
      if (!ctx || !analysis) return
      // While tracking, follow the newest analysed frame; on replay, follow the playhead.
      const t = tracking ? (frames.at(-1)?.t ?? 0) : video.currentTime
      const compact = !window.matchMedia(PANEL_BESIDE).matches
      renderOverlay(ctx, fullView(width, height), frames, analysis, momentAt(frames, analysis, t), compact)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [clip, tracking, hudRef, videoRef])

  const drop = {
    onDragOver: (e: DragEvent) => e.preventDefault(),
    onDrop: (e: DragEvent) => {
      e.preventDefault()
      const file = e.dataTransfer.files[0]
      if (file && status !== 'analyzing' && status !== 'loading-model') onFile(file)
    },
  }

  if (!clip) return null

  const busy = status === 'loading-model' ? 'Loading pose model' : status === 'capturing' ? 'Capturing keyframes' : null

  return (
    <div {...drop}>
      <div className="flex justify-center bg-night">
      <div className="relative" style={{ aspectRatio: aspect, width: `min(100%, calc(70vh * ${aspect}))` }}>
        <video
          ref={videoRef}
          key={clip.url}
          src={clip.url}
          muted
          playsInline
          preload="auto"
          className="absolute inset-0 h-full w-full"
          onLoadedMetadata={(e) => {
            const v = e.currentTarget
            if (v.videoWidth) setAspect(v.videoWidth / v.videoHeight)
            else onUnplayable() // audio only, or a codec this browser cannot decode
          }}
          onError={onUnplayable}
        />
        <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true" />
        {busy && (
          <div className="absolute inset-0 flex items-center justify-center bg-night/70">
            <div className="px-6 text-center">
              <p className="gotisch text-4xl text-glow">{busy}…</p>
              {status === 'loading-model' && <p className="mt-1 text-label">The first time, this downloads about 15 MB. After that it’s quick.</p>}
            </div>
          </div>
        )}
        {tracking && lowVisibility && (
          <p className="absolute top-2 left-2 max-w-[58%] bg-fault px-3 py-1.5 text-sm font-semibold text-night">
            Can’t see your working arm clearly
          </p>
        )}
      </div>
      </div>
      {tracking && (
        <div
          role="progressbar" aria-label="Reading the clip" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}
          className="relative border-b border-line bg-night"
        >
          <DragonCanvas pose="strip" lit={progress} alive className="h-24 w-full sm:h-32" />
          <p className="gotisch absolute right-4 bottom-2 text-2xl text-glow">{Math.round(progress * 100)}% fed</p>
        </div>
      )}
    </div>
  )
}
