import { useRef } from 'react'
import { EXERCISE_IDS, EXERCISES, GROUPS, type ExerciseId } from '../hud/exerciseRules'

interface Props {
  value: ExerciseId
  disabled: boolean
  onChange: (id: ExerciseId) => void
}

/** Shows the chosen exercise; opens a grouped list of all of them. */
export function ExercisePicker({ value, disabled, onChange }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const { name, group } = EXERCISES[value]
  return (
    <>
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
        className="flex min-h-14 w-full items-center gap-3 border-b border-line px-4 text-left hover:bg-tint disabled:opacity-60"
      >
        <span className="narrow text-2xl font-bold text-white">{name}</span>
        <span className="text-quiet">{group}</span>
        <span className="ml-auto font-medium text-glow">Change exercise</span>
      </button>
      <dialog
        ref={dialog}
        aria-label="Choose an exercise"
        // A click on the backdrop lands on the dialog element itself.
        onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
        className="m-auto max-h-[88dvh] w-[min(56rem,calc(100vw-1.5rem))] overflow-y-auto rounded-md border border-line bg-panel p-0 text-label backdrop:bg-obsidian/80"
      >
        <div className="p-4 sm:p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-white">What are you training?</h2>
            <button type="button" className="btn btn-quiet" onClick={() => dialog.current?.close()}>Close</button>
          </div>
          <div className="mt-4 grid gap-x-6 gap-y-5 sm:grid-cols-3">
            {GROUPS.map((g) => (
              <section key={g}>
                <h3 className="border-b border-line pb-1.5 font-semibold text-glow">{g}</h3>
                <ul className="grid grid-cols-2 sm:grid-cols-1">
                  {EXERCISE_IDS.filter((id) => EXERCISES[id].group === g).map((id) => (
                    <li key={id}>
                      <button
                        type="button"
                        aria-pressed={id === value}
                        onClick={() => {
                          onChange(id)
                          dialog.current?.close()
                        }}
                        className="min-h-11 w-full rounded-[3px] px-2 text-left font-medium text-white hover:bg-tint aria-pressed:bg-ice aria-pressed:text-obsidian"
                      >
                        {EXERCISES[id].name}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
      </dialog>
    </>
  )
}
