import { useState, type DragEvent } from 'react'
import { DISCLAIMER } from '../export/pdfReport'
import { DragonCanvas } from './DragonCanvas'

interface Props {
  /** Set once the person has picked a lift before choosing a clip. */
  chosen: string | null
  error: string | null
  onFile: (file: File) => void
  onBrowse: () => void
}

export function Home({ chosen, error, onFile, onBrowse }: Props) {
  const [dragging, setDragging] = useState(false)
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
    <main {...drop} className={`relative flex min-h-[max(34rem,100svh)] beside:min-h-svh beside:pt-16 flex-col justify-end overflow-hidden ${dragging ? 'bg-tint' : ''}`}>
      <DragonCanvas pose="hero" alive className="mt-10 min-h-60 w-full flex-1 beside:hidden" />
      <DragonCanvas pose="heroWide" alive className="absolute inset-0 h-full w-full not-beside:hidden" />
      <div className="relative mx-auto w-full max-w-[1360px] px-5 pb-5 beside:my-auto beside:px-8 beside:pb-0">
        <h1 className="gotisch text-[clamp(3.4rem,17.5vw,5.4rem)] leading-[0.78] text-glow beside:text-[clamp(4rem,min(9.5vw,20vh),9rem)]">
          Feed the
          <br />
          dragon
        </h1>
        <p className="mt-4 max-w-[30rem] beside:max-w-[min(30rem,43vw)] text-lg leading-snug text-ivory beside:mt-[min(1.75rem,3vh)] beside:text-[clamp(1.05rem,1.75vw,1.45rem)]">
          Give it a gym video. Every rep is scored, and you get the one thing to fix.
        </p>
        {error && <p role="alert" className="mt-4 max-w-[30rem] bg-coral px-4 py-2.5 font-bold text-night">{error}</p>}
        <div className="mt-5 flex flex-col gap-3 sm:flex-row beside:max-w-[43vw] beside:flex-wrap beside:mt-[min(2rem,4vh)]">
          <label className="contents">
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
            <span className="btn btn-primary min-h-14 cursor-pointer text-xl sm:min-w-64">{chosen ? `Choose ${chosen.toLowerCase()} video` : 'Choose video'}</span>
          </label>
          <button type="button" className="btn min-h-12 text-glow underline decoration-gold/50 underline-offset-4 hover:decoration-gold sm:min-h-14" onClick={onBrowse}>
            {chosen ? 'Change exercise' : 'See all 18 exercises'}
          </button>
        </div>
        <p className="mt-3 max-w-[34rem] beside:max-w-[min(34rem,40vw)] text-sm text-label beside:mt-[min(2rem,4vh)]">Your video never leaves this device. {DISCLAIMER}</p>
      </div>
    </main>
  )
}
