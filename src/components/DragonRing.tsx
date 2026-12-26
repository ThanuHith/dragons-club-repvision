import { useEffect, useRef, type RefObject } from 'react'
import { drawChase, prepareChase, type Chase } from '../art/chase'
import { fitCanvas } from '../hud/hudRenderer'

interface Props {
  /** The square the ring closes around. */
  boxRef: RefObject<HTMLElement | null>
  /** The dragon speeds up when someone is about to feed it. */
  eager: boolean
}

/** Radians a second: about 11 seconds a lap, and under 4 in pursuit. */
const CRUISE = 0.56
const PURSUIT = 1.75
const START = -2.6

/** Covers the page with the circling dragon, so it can fly in from outside without being cut off. Decorative: the page reads the same without it. */
export function DragonRing({ boxRef, eager }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)
  const wanted = useRef(eager)
  useEffect(() => {
    wanted.current = eager
  }, [eager])

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)')
    let chase: Chase | null = null
    let size = ''
    let raf = 0
    let last = 0
    let time = 0
    let head = START
    let urge = 0
    let visible = true
    // Slow phones drop to every second frame, evenly, instead of stuttering.
    let cost = 0
    let skip = false
    const draw = () => {
      const [w, h] = [canvas.clientWidth, canvas.clientHeight]
      const box = boxRef.current
      if (!w || !h || !box) return
      const [frame, ring] = [canvas.getBoundingClientRect(), box.getBoundingClientRect()]
      const [cx, cy] = [ring.left - frame.left + ring.width / 2, ring.top - frame.top + ring.height / 2]
      const key = [cx, cy, ring.width].map(Math.round).join()
      if (size !== key) {
        size = key
        chase = prepareChase(cx, cy, ring.width)
      }
      const ctx = fitCanvas(canvas, w, h)
      if (ctx && chase) drawChase(ctx, chase, { time, head, urge })
    }
    const tick = (now: number) => {
      raf = 0
      if (calm.matches) {
        time = 8
        head = -0.9
        draw()
        return
      }
      if (visible) raf = requestAnimationFrame(tick)
      skip = cost > 11 && !skip
      if (skip) return
      const step = last ? Math.min(0.05, (now - last) / 1000) : 0
      last = now
      time += step
      urge += ((wanted.current ? 1 : 0) - urge) * Math.min(1, step * 3.5)
      // Surges and glides rather than turning like a wheel.
      const surge = 1 + Math.sin(time * 1.5) * 0.28
      head += step * (CRUISE * surge + (PURSUIT - CRUISE) * urge + 2.6 * Math.max(0, 1 - time / 2.4))
      const began = performance.now()
      draw()
      cost += (performance.now() - began - cost) * 0.08
    }
    const run = () => {
      if (!raf) {
        last = 0
        raf = requestAnimationFrame(tick)
      }
    }
    const sizes = new ResizeObserver(run)
    sizes.observe(canvas)
    if (boxRef.current) sizes.observe(boxRef.current)
    const sight = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      if (visible) run()
    })
    sight.observe(canvas)
    calm.addEventListener('change', run)
    run()
    return () => {
      cancelAnimationFrame(raf)
      sizes.disconnect()
      sight.disconnect()
      calm.removeEventListener('change', run)
    }
  }, [boxRef])

  return <canvas ref={ref} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true" />
}
