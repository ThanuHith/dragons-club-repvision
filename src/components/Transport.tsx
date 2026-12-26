import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import type { Analysis } from '../hud/analyzer'
import { EXERCISES } from '../hud/exerciseRules'

interface Props {
  videoRef: RefObject<HTMLVideoElement | null>
  analysis: Analysis
  disabled: boolean
}

const SCALE_COUNT = 56
const SPEEDS = [1, 0.5, 0.25]
const clock = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`

/** Play controls and a scrubber drawn from the clip's own movement. */
export function Transport({ videoRef, analysis, disabled }: Props) {
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const rafRef = useRef(0)

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    const sync = () => {
      setPlaying(!video.paused)
      setTime(video.currentTime)
      setDuration(video.duration || 0)
    }
    const tick = () => {
      setTime(video.currentTime)
      rafRef.current = requestAnimationFrame(tick)
    }
    const onPlay = () => {
      sync()
      cancelAnimationFrame(rafRef.current)
      tick()
    }
    const onPause = () => {
      cancelAnimationFrame(rafRef.current)
      sync()
    }
    sync()
    video.addEventListener('play', onPlay)
    video.addEventListener('pause', onPause)
    video.addEventListener('seeked', sync)
    return () => {
      cancelAnimationFrame(rafRef.current)
      video.removeEventListener('play', onPlay)
      video.removeEventListener('pause', onPause)
      video.removeEventListener('seeked', sync)
    }
  }, [videoRef])

  const limb = EXERCISES[analysis.exercise].limb
  const paths = useMemo(() => {
    const all = analysis.tracks.flatMap((k) => k.samples.flatMap((s) => (s.value === null ? [] : [s.value])))
    const lo = all.reduce((a, b) => Math.min(a, b), Infinity)
    const span = all.reduce((a, b) => Math.max(a, b), -Infinity) - lo || 1
    return analysis.tracks.map((track) => {
      let d = ''
      let pen = false
      for (const s of track.samples) {
        if (s.value === null) {
          pen = false
          continue
        }
        d += `${pen ? 'L' : 'M'}${s.t.toFixed(2)} ${(92 - ((s.value - lo) / span) * 84).toFixed(1)}`
        pen = true
      }
      return { side: track.side, d }
    })
  }, [analysis])

  // One working side reads best as a row of scales; two sides stay as lines so they can be compared.
  const scales = useMemo(() => {
    if (analysis.tracks.length !== 1) return null
    const samples = analysis.tracks[0].samples
    const end = samples.at(-1)?.t ?? 0
    const values = samples.flatMap((s) => (s.value === null ? [] : [s.value]))
    const lo = values.reduce((a, b) => Math.min(a, b), Infinity)
    const span = values.reduce((a, b) => Math.max(a, b), -Infinity) - lo || 1
    const width = end / SCALE_COUNT
    let d = ''
    for (let i = 0; i < SCALE_COUNT; i++) {
      const inside = samples.filter((s) => s.value !== null && s.t >= i * width && s.t < (i + 1) * width)
      if (!inside.length) continue
      const top = 82 - (((inside.reduce((a, s) => a + (s.value ?? 0), 0) / inside.length - lo) / span) * 72)
      const [l, r] = [i * width + width * 0.08, (i + 1) * width - width * 0.08]
      d += `M${l} 100V${top + 12}Q${l} ${top} ${(l + r) / 2} ${top}Q${r} ${top} ${r} ${top + 12}V100Z`
    }
    return d
  }, [analysis])

  const toggle = () => {
    const video = videoRef.current
    if (!video) return
    video.playbackRate = speed
    if (video.paused) void video.play().catch(() => {})
    else video.pause()
  }

  return (
    <div className="border-b border-line bg-night/60">
      <div className="relative mx-3 h-20 sm:mx-4">
        <svg viewBox={`0 0 ${duration || 1} 100`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden="true">
          {analysis.reps.map((r) => (
            <g key={r.number}>
              <rect x={r.start} width={r.end - r.start} y="0" height="100" className="fill-tint" />
              <rect x={r.turnStart} width={r.turnEnd - r.turnStart} y="0" height="100" fill="rgba(255, 240, 201,0.2)" />
              {r.fault && <rect x={r.start} width={r.end - r.start} y="96" height="4" className="fill-fault" />}
            </g>
          ))}
          {scales && (
            <>
              <path d={scales} vectorEffect="non-scaling-stroke" className="fill-panel stroke-line" />
              <clipPath id="played"><rect x="0" y="0" width={time} height="100" /></clipPath>
              <path d={scales} vectorEffect="non-scaling-stroke" clipPath="url(#played)" className="fill-lacquer stroke-gold" />
            </>
          )}
          {!scales && paths.map(({ side, d }) => (
            <path
              key={side}
              d={d}
              fill="none"
              vectorEffect="non-scaling-stroke"
              strokeWidth="1.5"
              className={side === 'right' ? 'stroke-label' : 'stroke-gold'}
            />
          ))}
          <line x1={time} x2={time} y1="0" y2="100" vectorEffect="non-scaling-stroke" strokeWidth="2" className="stroke-ivory" />
        </svg>
        <input
          type="range"
          aria-label="Clip position"
          aria-valuetext={clock(time)}
          min={0}
          max={duration || 1}
          step={0.01}
          value={time}
          disabled={disabled}
          onChange={(e) => {
            const video = videoRef.current
            if (!video) return
            video.currentTime = Number(e.target.value)
            setTime(Number(e.target.value))
          }}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5 sm:px-4">
        <button type="button" className="btn btn-quiet min-w-24" onClick={toggle} disabled={disabled}>
          {playing ? 'Pause' : 'Play'}
        </button>
        <span className="text-ivory">
          {clock(time)} <span className="text-quiet">of {clock(duration)}</span>
        </span>
        <div className="flex" role="group" aria-label="Playback speed">
          {SPEEDS.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={speed === s}
              onClick={() => {
                setSpeed(s)
                if (videoRef.current) videoRef.current.playbackRate = s
              }}
              className="min-h-9 px-3 text-sm font-medium text-quiet aria-pressed:bg-tint aria-pressed:text-glow"
            >
              {s}x
            </button>
          ))}
        </div>
        {paths.length > 1 && (
          <p className="ml-auto flex gap-4 text-sm">
            <span className="flex items-center gap-1.5"><i className="h-0.5 w-4 bg-gold" />Left {limb}</span>
            <span className="flex items-center gap-1.5"><i className="h-0.5 w-4 bg-label" />Right {limb}</span>
          </p>
        )}
      </div>
    </div>
  )
}
