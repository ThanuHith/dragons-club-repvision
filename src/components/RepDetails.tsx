import { useState } from 'react'
import type { Analysis, CheckStatus, Rep } from '../hud/analyzer'
import { EXERCISES, type ExerciseId } from '../hud/exerciseRules'
import type { Keyframe } from '../hud/keyframes'
import { splitCue } from '../hud/insights'

interface Props {
  analysis: Analysis
  keyframes: Keyframe[]
  onPlayRep: (rep: Rep) => void
  /** Exercises that fit the clip when this one finds nothing. */
  suggestions: ExerciseId[]
  onSwitch: (id: ExerciseId) => void
}

const seconds = (v: number) => `${v.toFixed(1)} s`

const VALUE_TONE: Record<CheckStatus, string> = { pass: 'text-glow', warn: 'text-fault', fail: 'text-coral' }
const RESULT: Record<CheckStatus, string> = { pass: 'Good', warn: 'Nearly', fail: 'Fix this' }

/** One dragon scale: filled when the check passed, hollow when it did not. */
function Scale({ status }: { status: CheckStatus }) {
  return (
    <svg viewBox="0 0 22 20" className={`h-5 w-5.5 shrink-0 stroke-2 ${status === 'pass' ? 'fill-lacquer stroke-gold' : 'fill-none stroke-fault'}`} role="img" aria-label={RESULT[status]}>
      <path d="M2 2H9Q20 3 20 10Q20 17 9 18H2Z" />
    </svg>
  )
}

export function RepDetails({ analysis, keyframes, onPlayRep, suggestions, onSwitch }: Props) {
  const { reps, ignored, reliable } = analysis
  const [picked, setPicked] = useState<number | null>(null)
  if (reps.length === 0) {
    const name = EXERCISES[analysis.exercise].name.toLowerCase()
    return (
      <div className="px-5 py-8 sm:px-8">
        <h2 className="gotisch text-5xl text-glow">No full {name} reps found</h2>
        {suggestions.length > 0 ? (
          <>
            <p className="mt-3 text-lg">This clip looks more like one of these. Pick one to rescore it straight away.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {suggestions.map((id, i) => (
                <button key={id} type="button" className={`btn ${i === 0 ? 'btn-primary' : 'btn-quiet'}`} onClick={() => onSwitch(id)}>
                  {EXERCISES[id].name}
                </button>
              ))}
            </div>
          </>
        ) : (
          <p className="mt-3 max-w-[60ch] text-lg">
            {ignored.length > 0
              ? `Closest movement, at ${ignored[0].t.toFixed(1)}s: ${ignored[0].reason.toLowerCase()}.`
              : 'Check the framing tips, then film the whole set from start to finish.'}
          </p>
        )}
      </div>
    )
  }
  const best = reps.reduce((a, b) => (b.score > a.score ? b : a))
  // Falls back to the best rep if a rescore removed the one that was open.
  const rep = reps.find((r) => r.number === picked) ?? best
  const shot = keyframes.find((k) => k.rep === rep.number && k.main)
  const limb = EXERCISES[analysis.exercise].singleSided
  const [headline, measured] = splitCue(rep.cue)
  const numbers: Array<[string, string]> = [
    ['Lift', seconds(rep.lift)],
    ['Hold', seconds(rep.hold)],
    ['Lower', seconds(rep.lower)],
    ...(rep.metrics.travelCm === null ? [] : [['Travel', `${Math.round(rep.metrics.travelCm)} cm`] as [string, string]]),
  ]
  const move = (step: number) => {
    const i = reps.indexOf(rep) + step
    if (reps[i]) {
      setPicked(reps[i].number)
      document.getElementById(`rep-tab-${reps[i].number}`)?.focus()
    }
  }
  return (
    <section aria-label="Rep by rep" className="py-7">
      <h2 className="gotisch px-5 text-5xl text-glow sm:px-8">Rep by rep</h2>
      <div
        role="tablist" aria-label="Reps"
        className="mt-4 flex gap-2.5 overflow-x-auto px-5 pt-1 pb-2 sm:flex-wrap sm:px-8"
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') move(1)
          if (e.key === 'ArrowLeft') move(-1)
        }}
      >
        {reps.map((r) => (
          <button
            key={r.number}
            id={`rep-tab-${r.number}`}
            type="button"
            role="tab"
            aria-selected={r === rep}
            aria-controls="rep-panel"
            tabIndex={r === rep ? 0 : -1}
            onClick={() => setPicked(r.number)}
            className="min-w-24 shrink-0 border-2 border-gold px-3 pt-2.5 pb-1.5 text-center text-glow not-aria-selected:hover:bg-tint aria-selected:bg-linear-to-b aria-selected:from-shine aria-selected:to-brass aria-selected:text-night"
          >
            <span className="gotisch block text-5xl leading-[0.8]">{reliable ? r.score : '–'}</span>
            <span className="mt-1.5 block text-sm font-bold">Rep {r.number}{limb && r.side !== 'both' && `, ${r.side}`}</span>
          </button>
        ))}
      </div>
      <div
        id="rep-panel" role="tabpanel" aria-labelledby={`rep-tab-${rep.number}`}
        className="mt-5 grid items-start gap-x-10 gap-y-6 px-5 sm:px-8 md:grid-cols-[minmax(0,19rem)_minmax(0,1fr)]"
      >
        {shot && (
          <button type="button" onClick={() => onPlayRep(rep)} className="group relative mx-auto block w-full max-w-[19rem]">
            {/* A moon gate for tall pictures; wide ones keep square corners so nobody loses a hand. */}
            <span className={`block overflow-hidden border-3 border-gold shadow-[0_0_3.5rem_#e7702c55] ${shot.height > shot.width * 1.15 ? '[border-radius:42%_42%_0_0/14%_14%_0_0]' : ''}`}>
              <img src={shot.dataUrl} alt={`Rep ${rep.number}, ${shot.moment.toLowerCase()}`} width={shot.width} height={shot.height} className="block h-auto w-full" />
            </span>
            <span className="btn btn-primary mt-3 w-full group-hover:brightness-110">Play rep {rep.number}</span>
          </button>
        )}
        <div className={`min-w-0 ${shot ? 'max-md:mt-3' : 'md:col-span-2'}`}>
          <h3 className={`gotisch text-4xl ${rep.fault ? 'text-fault' : 'text-glow'}`}>{headline}</h3>
          {measured && <p className="mt-1.5 text-lg text-ivory">{measured}</p>}
          {!shot && <button type="button" className="btn btn-quiet mt-3" onClick={() => onPlayRep(rep)}>Play rep {rep.number}</button>}
          <ul className="mt-4">
            {rep.checks.map(({ key, label, value, status }) => (
              <li key={key} className="flex min-h-11 items-center gap-3 border-b border-gold/25 text-lg">
                <Scale status={status} />
                <span className="text-ivory">{label}</span>
                <b className={`ml-auto ${VALUE_TONE[status]}`}>{value}</b>
              </li>
            ))}
          </ul>
          <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-2">
            {numbers.map(([label, value]) => (
              <div key={label}>
                <dt className="text-sm">{label}</dt>
                <dd className="text-xl leading-tight font-bold text-ivory">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
      {ignored.length > 0 && (
        <details className="px-5 pt-6 text-sm sm:px-8">
          <summary className="cursor-pointer text-quiet">
            {ignored.length} other {ignored.length === 1 ? 'movement' : 'movements'} not counted
          </summary>
          <ul className="mt-2 space-y-1">
            {ignored.map((m, i) => (
              <li key={i}>At {m.t.toFixed(1)}s: {m.reason.toLowerCase()}</li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}
