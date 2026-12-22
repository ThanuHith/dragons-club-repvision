import { useEffect, useRef, useState, type DragEvent, type RefObject } from 'react'
import type { Analysis } from '../hud/analyzer'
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
  const [dragging, setDragging] = useState(false)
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
    onDragOver: (e: DragEvent) => {
      e.preventDefault()
      setDragging(true)
    },
    onDragLeave: () => setDragging(false),
    onDrop: (e: DragEvent) => {
      e.preventDefault()
      setDragging(false)
      const file = e.dataTransfer.files[0]
      if (file && status !== 'analyzing' && status !== 'loading-model') onFile(file)
    },
  }

  if (!clip) {
    return (
      <label
        {...drop}
        className={`relative flex aspect-[4/5] max-h-[66vh] w-full cursor-pointer flex-col items-center justify-center overflow-hidden px-6 text-center has-focus-visible:outline-2 has-focus-visible:outline-glow sm:aspect-video ${dragging ? 'bg-tint' : 'bg-panel'}`}
      >
        <input
          type="file"
          accept="video/*"
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) onFile(file)
            e.target.value = '' // lets the same clip be chosen again after clearing
          }}
        />
        <RepCurve />
        <span className="relative text-2xl font-bold text-white sm:text-4xl">Score your set, rep by rep</span>
        <span className="relative mt-2 max-w-[44ch] text-label">
          Choose a clip from your phone or drop one here. It stays on this device.
        </span>
        <span className="btn btn-primary relative mt-6 text-lg">Choose video</span>
      </label>
    )
  }

  const busy = status === 'loading-model' ? 'Loading pose model' : status === 'capturing' ? 'Capturing keyframes' : null

  return (
    <div className="flex justify-center bg-panel" {...drop}>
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
          <div className="absolute inset-0 flex items-center justify-center bg-obsidian/70">
            <div className="px-6 text-center">
              <p className="text-lg font-semibold text-white">{busy}…</p>
              {status === 'loading-model' && <p className="mt-1 text-label">The first time, this downloads about 15 MB. After that it’s quick.</p>}
            </div>
          </div>
        )}
        {tracking && lowVisibility && (
          <p className="absolute top-2 left-2 max-w-[58%] rounded-[3px] bg-fault px-3 py-1.5 text-sm font-semibold text-obsidian">
            Can’t see your working arm clearly
          </p>
        )}
        {tracking && (
          <div className="absolute inset-x-0 top-0 h-1 bg-obsidian/60">
            <div className="h-full bg-ice" style={{ width: `${progress * 100}%` }} />
          </div>
        )}
      </div>
    </div>
  )
}

/** Empty-stage backdrop: the three phases of one rep, drawn the way the HUD draws them. */
function RepCurve() {
  return (
    <svg viewBox="0 0 800 450" preserveAspectRatio="xMidYMax slice" className="absolute inset-0 h-full w-full" aria-hidden="true">
      <rect x="180" y="310" width="140" height="140" className="fill-tint" />
      <rect x="320" y="310" width="70" height="140" fill="rgba(248,250,252,0.13)" />
      <rect x="390" y="310" width="230" height="140" className="fill-tint" />
      <path d="M0 432H180C240 432 270 334 320 328S370 326 390 330C450 344 540 432 620 432H800" fill="none" className="stroke-ice" strokeWidth="3" />
      <g className="fill-label" fontSize="15" fontWeight="500" textAnchor="middle">
        <text x="236" y="332">Lift</text>
        <text x="355" y="352">Squeeze</text>
        <text x="540" y="332">Lowering</text>
      </g>
    </svg>
  )
}
