import { useRef, useState, type DragEvent } from 'react'
import { DISCLAIMER } from '../export/pdfReport'
import { DragonRing } from './DragonRing'

interface Props {
  /** Set once the person has picked a lift before choosing a clip. */
  chosen: string | null
  error: string | null
  onFile: (file: File) => void
  onBrowse: () => void
}

export function Home({ chosen, error, onFile, onBrowse }: Props) {
  const [dragging, setDragging] = useState(false)
  const ring = useRef<HTMLDivElement>(null)
  /** Pointer or keyboard focus is on the main button. */
  const [near, setNear] = useState(false)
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
      if (file) onFile(file)
    },
  }
  return (
    // Tall screens: ring, then the button under it. Short wide ones: side by side. Large ones: everything inside the ring.
    <main
      {...drop}
      className="relative flex min-h-svh flex-col items-center justify-center overflow-hidden px-5 pt-14 pb-5 beside:flex-row beside:gap-[5vw] beside:py-0 hall:flex-col hall:gap-0 hall:pt-4"
    >
      <DragonRing boxRef={ring} eager={dragging || near} />
      <div ref={ring} className="relative grid aspect-square w-[min(100%,56svh)] shrink-0 place-items-center sm:w-[min(88vw,58svh)] beside:w-[min(88svh,50vw)] hall:w-[min(87svh,70vw)]">
        <h1 className="gotisch relative text-center text-[clamp(2.7rem,min(13.4vw,7.6svh),6rem)] leading-[0.8] text-glow [text-shadow:0_2px_1.4rem_var(--color-night)] beside:text-[min(12.8svh,7.2vw)] hall:-top-[13.5%] hall:text-[min(10.2svh,7.6vw)]">
          Feed the
          <br />
          dragon
        </h1>
      </div>
      <div className="relative z-10 mt-3 flex w-full max-w-[25rem] flex-col items-center text-center beside:w-[min(25rem,36vw)] beside:mt-0 beside:items-start beside:text-left hall:absolute hall:top-[calc(50%+0.9rem+1svh)] hall:w-[min(23rem,36svh)] hall:items-center hall:text-center">
        <p className="text-lg leading-snug text-ivory hall:text-[min(1.2rem,2.5svh)]">
          Give it a gym video. Every rep is scored, and you get the one thing to fix.
        </p>
        {error && <p role="alert" className="mt-3 bg-coral px-4 py-2 font-bold text-night">{error}</p>}
        <label
          className="mt-4 block w-full hall:mt-[2.2svh] hall:w-[88%]"
          onPointerEnter={() => setNear(true)}
          onPointerLeave={() => setNear(false)}
          onFocus={() => setNear(true)}
          onBlur={() => setNear(false)}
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
          <span className="btn btn-primary min-h-14 w-full cursor-pointer text-xl">{chosen ? `Choose ${chosen.toLowerCase()} video` : 'Choose video'}</span>
        </label>
        <button type="button" className="btn mt-1 min-h-11 text-glow underline decoration-gold/50 underline-offset-4 hover:decoration-gold beside:self-center" onClick={onBrowse}>
          {chosen ? 'Change exercise' : 'See all 18 exercises'}
        </button>
        <p className="mt-2 text-sm text-label hall:hidden">Your video never leaves this device. {DISCLAIMER}</p>
      </div>
      <p className="absolute inset-x-5 bottom-3 hidden text-center text-sm text-label hall:block">Your video never leaves this device. {DISCLAIMER}</p>
    </main>
  )
}
