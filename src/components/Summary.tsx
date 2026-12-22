import type { Analysis } from '../hud/analyzer'
import { setInsights } from '../hud/insights'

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
  const insights = setInsights(analysis)
  const none = analysis.reps.length === 0
  return (
    <section aria-label="Set summary" className="border-b border-line px-4 py-6">
      <div className="flex flex-wrap items-start gap-x-10 gap-y-5">
        <div>
          <p className="narrow text-8xl leading-[0.85] font-bold text-white">{analysis.averageScore ?? '–'}</p>
          <p className="mt-3">
            {analysis.averageScore === null ? 'Not scored' : 'Average score'}, {analysis.reps.length}{' '}
            {analysis.reps.length === 1 ? 'rep' : 'reps'}
          </p>
        </div>
        <ul className="grid min-w-0 flex-1 basis-80 gap-x-8 gap-y-4 sm:grid-cols-2">
          {insights.map(({ title, detail, tone }) => (
            <li key={title} className={`border-l-2 pl-3 ${tone === 'fix' ? 'border-fault' : 'border-ice'}`}>
              <p className={`font-semibold ${tone === 'fix' ? 'text-fault' : 'text-white'}`}>{title}</p>
              <p className="text-sm">{detail}</p>
            </li>
          ))}
        </ul>
      </div>
      {analysis.warnings.map((w) => (
        <p key={w} className="mt-4 max-w-[80ch] text-sm text-fault">{w}</p>
      ))}
      <p className="mt-4 text-sm text-quiet">{scaleNote}</p>
      <div className="mt-5 flex flex-wrap gap-2">
        {exporting === null ? (
          <button type="button" className="btn btn-primary" disabled={busy || none} onClick={onVideo}>Save video with overlay</button>
        ) : (
          <button type="button" className="btn btn-quiet relative overflow-hidden" onClick={onCancelVideo}>
            <span className="absolute inset-y-0 left-0 bg-tint" style={{ width: `${exporting * 100}%` }} />
            <span className="relative">Making video, {Math.round(exporting * 100)}%. Cancel</span>
          </button>
        )}
        <button type="button" className="btn btn-quiet" disabled={busy || none} onClick={onPdf}>Download PDF report</button>
        <button type="button" className="btn btn-quiet" onClick={onCopyLog}>Copy angle log</button>
      </div>
      <p role="status" className="mt-2 text-sm text-glow empty:hidden">{notice}</p>
    </section>
  )
}
