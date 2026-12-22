import { useEffect, useRef, type RefObject } from 'react'
import type { Analysis } from '../hud/analyzer'
import { fitCanvas } from '../hud/hudRenderer'
import { momentAt } from '../hud/live'
import { renderPanel } from '../hud/telemetryPanel'
import type { PoseFrame } from '../vision/landmarks'

interface Props {
  tracking: boolean
  videoRef: RefObject<HTMLVideoElement | null>
  hudRef: RefObject<{ frames: PoseFrame[]; analysis: Analysis | null }>
}

/** Live telemetry beside the clip. The rep list below carries the same results as real text. */
export function PanelCanvas({ tracking, videoRef, hudRef }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let raf = 0
    const draw = () => {
      raf = requestAnimationFrame(draw)
      const canvas = ref.current
      const video = videoRef.current
      const { frames, analysis } = hudRef.current
      if (!canvas || !video || !analysis) return
      const [width, height] = [canvas.clientWidth, canvas.clientHeight]
      const ctx = fitCanvas(canvas, width, height)
      if (!ctx) return
      const t = tracking ? (frames.at(-1)?.t ?? 0) : video.currentTime
      renderPanel(ctx, { x: 0, y: 0, width, height }, analysis, momentAt(frames, analysis, t), 'column')
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [tracking, videoRef, hudRef])
  return <canvas ref={ref} className="block aspect-[22/71] w-full max-w-[24rem]" role="img" aria-label="Live telemetry. The same results are listed rep by rep on this page." />
}
