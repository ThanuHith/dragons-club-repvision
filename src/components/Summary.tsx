import type { Analysis } from '../hud/analyzer'
import { setInsights, splitCue } from '../hud/insights'
import { DragonCanvas } from './DragonCanvas'

interface Props {
  analysis: Analysis
  scaleNote: string
  notice: string | null
  busy: boolean
  /** 0 to 1 while the video is being made, otherwise null. */
  exporting: number | null
  onVideo: () => void
  onCancelVideo: () => void
  onPdf: () => void
  onCopyLog: () => void
}

export function Summary({ analysis, scaleNote, notice, busy, exporting, onVideo, onCancelVideo, onPdf, onCopyLog }: Props) {
  const [main, ...others] = setInsights(analysis)
  const none = analysis.reps.length === 0
  const count = `${analysis.reps.length} ${analysis.reps.length === 1 ? 'rep' : 'reps'}`
  const [headline, measured] = main && main.tone === 'fix' ? splitCue(main.title) : [main?.title, null]
  return (
    <section aria-label="Set summary" className="border-b border-line px-5 pt-2 pb-7 sm:px-8">
      <div className="grid items-center gap-x-10 gap-y-3 md:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
        {/* The share of the dragon that is lit is the score. */}
        <div className="relative mx-auto aspect-square w-full max-w-[25rem]">
          <DragonCanvas pose="ring" lit={(analysis.averageScore ?? 0) / 100} className="absolute inset-0 h-full w-full" />
          <div className="absolute inset-0 flex flex-col items-center justify-center pt-[12%] text-center">
            <p className={`gotisch ${analysis.averageScore === 100 ? 'text-[clamp(4.2rem,21vw,6rem)]' : 'text-[clamp(6rem,29vw,8.2rem)]'} leading-[0.75] text-glow`}>{analysis.averageScore ?? '–'}</p>
            <p className="mt-4 text-ivory">
              {analysis.averageScore === null ? 'Not scored' : 'Average'}, {count}
            </p>
          </div>
        </div>
        <div className="min-w-0">
          {main && (
            <div className="plaque m-1 px-5 py-4">
              <h2 className="gotisch text-5xl text-glow">{headline}</h2>
              {measured && <p className="mt-2 text-xl leading-snug text-ivory">{measured}</p>}
              <p className="mt-1">{main.detail}</p>
            </div>
          )}
          {others.length > 0 && (
            <ul className="mt-5 grid gap-x-8 gap-y-3 sm:grid-cols-2">
              {others.map(({ title, detail, tone }) => (
                <li key={title}>
                  <p className={`text-lg leading-tight font-bold ${tone === 'fix' ? 'text-fault' : 'text-ivory'}`}>{title}</p>
                  <p>{detail}</p>
                </li>
              ))}
            </ul>
          )}
          {analysis.warnings.map((w) => (
            <p key={w} className="mt-4 text-fault">{w}</p>
          ))}
          <div className="mt-6 flex flex-wrap gap-3">
            {exporting === null ? (
              <button type="button" className="btn btn-primary min-h-14 text-xl max-sm:w-full" disabled={busy || none} onClick={onVideo}>Save video with overlay</button>
            ) : (
              <button type="button" className="btn btn-quiet relative min-h-14 overflow-hidden max-sm:w-full" onClick={onCancelVideo}>
                <span className="absolute inset-y-0 left-0 bg-lacquer" style={{ width: `${exporting * 100}%` }} />
                <span className="relative">Making video, {Math.round(exporting * 100)}%. Cancel</span>
              </button>
            )}
            <button type="button" className="btn btn-quiet min-h-14 max-sm:flex-1 max-sm:px-2" disabled={busy || none} onClick={onPdf}>Download PDF report</button>
            <button type="button" className="btn btn-quiet min-h-14 max-sm:flex-1 max-sm:px-2" onClick={onCopyLog}>Copy angle log</button>
          </div>
          <p role="status" className="mt-3 text-glow empty:hidden">{notice}</p>
          <p className="mt-4 text-sm text-quiet">{scaleNote}</p>
        </div>
      </div>
    </section>
  )
}
