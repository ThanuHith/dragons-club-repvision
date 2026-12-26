import { useEffect, useRef } from 'react'
import { drawDragon, poses, prepareDragon, type Dragon } from '../art/dragon'
import { fitCanvas } from '../hud/hudRenderer'

interface Props {
  pose: keyof typeof poses
  /** Share of the body that is lit. Changes ease in from the last value. */
  lit?: number
  /** Slow ripple. Pauses off screen, and is skipped when the person prefers less motion. */
  alive?: boolean
  className?: string
}

const FRAME_MS = 1000 / 30

export function DragonCanvas({ pose, lit = 1, alive = false, className = '' }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)
  const target = useRef(lit)
  const shown = useRef(lit === 1 ? 1 : 0)
  const wake = useRef(() => {})

  useEffect(() => {
    target.current = lit
    wake.current()
  }, [lit])

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let dragon: Dragon | null = null
    let size = ''
    let raf = 0
    let last = 0
    let visible = true
    const tick = (now: number) => {
      raf = 0
      const gap = target.current - shown.current
      const settling = Math.abs(gap) > 0.002
      if (now - last >= FRAME_MS) {
        last = now
        shown.current = still || !settling ? target.current : shown.current + gap * 0.09
        const [w, h] = [canvas.clientWidth, canvas.clientHeight]
        if (w && h) {
          if (size !== `${w}x${h}`) {
            size = `${w}x${h}`
            dragon = prepareDragon(poses[pose](w, h))
          }
          const ctx = fitCanvas(canvas, w, h)
          if (ctx && dragon) drawDragon(ctx, dragon, { lit: shown.current, time: alive && !still ? now / 1000 : undefined })
        }
      } else {
        run()
        return
      }
      if (visible && ((alive && !still) || (settling && !still))) run()
    }
    const run = () => {
      if (!raf) raf = requestAnimationFrame(tick)
    }
    wake.current = run
    const sizes = new ResizeObserver(run)
    sizes.observe(canvas)
    const sight = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      if (visible) run()
    })
    sight.observe(canvas)
    run()
    return () => {
      cancelAnimationFrame(raf)
      sizes.disconnect()
      sight.disconnect()
      wake.current = () => {}
    }
  }, [pose, alive])

  return <canvas ref={ref} className={`pointer-events-none block ${className}`} aria-hidden="true" />
}
