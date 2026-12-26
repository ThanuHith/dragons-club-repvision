import { EXERCISES, type ExerciseId } from '../hud/exerciseRules'

export interface Recognised {
  /** `other`: scored as `id` instead of the choice. `maybe`: the choice was kept, but it could be `id`. */
  kind: 'other' | 'maybe'
  id: ExerciseId
  also?: ExerciseId[]
  /** Null when nobody had chosen yet. */
  chosen: ExerciseId | null
}

interface Props {
  found: Recognised
  disabled: boolean
  onSwitch: (id: ExerciseId) => void
}

const name = (id: ExerciseId) => EXERCISES[id].name

/** Says that the clip is not the exercise that was picked, and lets the person overrule it. */
export function RecognitionNote({ found: { kind, id, also = [], chosen }, disabled, onSwitch }: Props) {
  const switched = kind === 'other'
  const title = !switched
    ? `This could be ${name(id)}`
    : chosen
      ? `This looks like ${name(id)}, not ${name(chosen)}`
      : `This looks like ${name(id)}`
  const detail = switched
    ? `${chosen ? 'Switched for you. ' : ''}Your reps are scored as ${name(id)}.`
    : chosen
      ? `You picked ${name(chosen)}, so your reps are scored as that.`
      : 'Pick the right one if this score looks wrong.'
  const options = switched ? [...also, ...(chosen ? [chosen] : [])] : [id]
  return (
    <section role="status" aria-label="Exercise check" className="border-b border-line bg-tint px-5 py-4 sm:px-8">
      <h2 className="gotisch text-4xl leading-[0.95] text-glow">{title}</h2>
      <p className="mt-1.5 text-lg text-ivory">{detail}</p>
      {options.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {options.map((o) => (
            <button key={o} type="button" className="btn btn-quiet" disabled={disabled} onClick={() => onSwitch(o)}>
              Score as {name(o)}
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
