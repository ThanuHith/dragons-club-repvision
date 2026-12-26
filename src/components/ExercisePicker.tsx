import type { RefObject } from 'react'
import { EXERCISE_IDS, EXERCISES, GROUPS, type ExerciseId } from '../hud/exerciseRules'
import { DragonCanvas } from './DragonCanvas'

interface Props {
  dialogRef: RefObject<HTMLDialogElement | null>
  /** Null until the person has chosen. */
  value: ExerciseId | null
  onChange: (id: ExerciseId) => void
}

/** Every exercise in three groups, with the dragon winding down the side. */
export function ExercisePicker({ dialogRef, value, onChange }: Props) {
  const close = () => dialogRef.current?.close()
  return (
    <dialog
      ref={dialogRef}
      aria-label="Choose an exercise"
      // A click on the backdrop lands on the dialog element itself.
      onClick={(e) => e.target === e.currentTarget && close()}
      className="m-auto h-dvh max-h-none w-screen max-w-none overflow-hidden border-gold bg-night p-0 text-label backdrop:bg-night/85 sm:h-[min(39rem,94dvh)] sm:w-[min(62rem,94vw)] sm:border-2"
    >
      <div className="relative h-full overflow-y-auto bg-linear-to-b from-wine to-night">
        <div className="relative min-h-full overflow-hidden">
          <DragonCanvas pose="edge" className="absolute inset-y-0 -right-8 h-full w-32 sm:-right-4 sm:w-48" />
          <div className="relative py-5 pr-24 pl-5 sm:py-8 sm:pr-52 sm:pl-10">
            {/* Takes the first focus, so no exercise looks chosen when the list opens. */}
            <h2 ref={(el) => el?.setAttribute('autofocus', '')} tabIndex={-1} className="gotisch text-[2.6rem] outline-none text-glow sm:text-7xl">Pick your trial</h2>
            <div className="mt-4 grid gap-x-10 gap-y-3 sm:mt-8 sm:grid-cols-3">
              {GROUPS.map((g) => (
                <section key={g}>
                  <h3 className="border-b border-gold/50 pb-1 font-bold text-gold">{g}</h3>
                  <ul className="mt-1">
                    {EXERCISE_IDS.filter((id) => EXERCISES[id].group === g).map((id) => (
                      <li key={id}>
                        <button
                          type="button"
                          aria-pressed={id === value}
                          onClick={() => {
                            onChange(id)
                            close()
                          }}
                          className="-mx-2 min-h-9 w-[calc(100%+1rem)] px-2 text-left text-xl text-ivory hover:bg-tint aria-pressed:bg-linear-to-r aria-pressed:from-glow aria-pressed:to-brass aria-pressed:font-bold aria-pressed:text-night sm:min-h-12"
                        >
                          {EXERCISES[id].name}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
            <button type="button" className="btn btn-quiet mt-6" onClick={close}>Close</button>
          </div>
        </div>
      </div>
    </dialog>
  )
}
