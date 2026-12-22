import type { Analysis, Rep } from '../hud/analyzer'
import { EXERCISES, type ExerciseId } from '../hud/exerciseRules'
import type { Keyframe } from '../hud/keyframes'

interface Props {
  analysis: Analysis
  keyframes: Keyframe[]
  onPlayRep: (rep: Rep) => void
  /** Exercises that fit the clip when this one finds nothing. */
  suggestions: ExerciseId[]
  onSwitch: (id: ExerciseId) => void
}

const s = (v: number) => `${v.toFixed(1)}s`

export function RepTable({ analysis, keyframes, onPlayRep, suggestions, onSwitch }: Props) {
  const { reps, ignored, reliable } = analysis
  if (reps.length === 0) {
    const name = EXERCISES[analysis.exercise].name.toLowerCase()
    return (
      <div className="px-4 py-8">
        <h2 className="text-xl font-bold text-white">No full {name} reps found</h2>
        {suggestions.length > 0 ? (
          <>
            <p className="mt-1">This clip looks more like one of these. Pick one to rescore it straight away.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {suggestions.map((id, i) => (
                <button key={id} type="button" className={`btn ${i === 0 ? 'btn-primary' : 'btn-quiet'}`} onClick={() => onSwitch(id)}>
                  {EXERCISES[id].name}
                </button>
              ))}
            </div>
          </>
        ) : (
          <p className="mt-1 max-w-[60ch]">
            {ignored.length > 0
              ? `Closest movement, at ${ignored[0].t.toFixed(1)}s: ${ignored[0].reason.toLowerCase()}.`
              : 'Check the framing tips, then film the whole set from start to finish.'}
          </p>
        )}
      </div>
    )
  }
  const showTravel = reps.some((r) => r.metrics.travelCm !== null)
  const limb = EXERCISES[analysis.exercise].singleSided
  const hasShots = keyframes.length > 0
  return (
    <section aria-label="Rep by rep">
      <ul>
        {reps.map((rep) => {
          const shot = keyframes.find((k) => k.rep === rep.number && k.main)
          return (
            <li key={rep.number} className="border-b border-line">
              <button
                type="button"
                onClick={() => onPlayRep(rep)}
                aria-label={`Play rep ${rep.number}`}
                className="grid w-full grid-cols-[auto_1fr_auto] items-center gap-x-4 px-3 py-2.5 text-left hover:bg-tint sm:px-4"
              >
                {hasShots ? (
                  <span className="flex h-20 w-16 items-center justify-center overflow-hidden bg-panel sm:h-24 sm:w-20">
                    {shot && <img src={shot.dataUrl} alt="" className="h-full w-full object-cover object-top" />}
                  </span>
                ) : (
                  <span />
                )}
                <span className="min-w-0">
                  <span className={`block text-lg leading-tight font-semibold ${rep.fault ? 'text-fault' : 'text-white'}`}>
                    {rep.cue}
                  </span>
                  <span className="mt-0.5 flex flex-wrap gap-x-4 text-sm sm:text-base">
                    <span>Rep {rep.number}{limb && `, ${rep.side} ${limb}${rep.side === 'both' ? 's' : ''}`}</span>
                    <span>Lift <b className="font-semibold text-white">{s(rep.lift)}</b></span>
                    <span>Hold <b className="font-semibold text-white">{s(rep.hold)}</b></span>
                    <span>Lower <b className="font-semibold text-white">{s(rep.lower)}</b></span>
                    {showTravel && rep.metrics.travelCm !== null && (
                      <span>Travel <b className="font-semibold text-white">{Math.round(rep.metrics.travelCm)} cm</b></span>
                    )}
                  </span>
                </span>
                <span className="narrow min-w-12 text-right text-4xl font-bold text-white">
                  {reliable ? rep.score : '–'}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      {ignored.length > 0 && (
        <details className="px-4 py-3 text-sm">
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
