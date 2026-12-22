import { useState } from 'react'

const HEIGHT_RANGE = { min: 120, max: 230 }

interface Props {
  disabled: boolean
  /** Height in cm, or null while empty or out of range. */
  onChange: (cm: number | null) => void
}

const valid = (cm: number) => (cm >= HEIGHT_RANGE.min && cm <= HEIGHT_RANGE.max ? cm : null)

export function HeightInput({ disabled, onChange }: Props) {
  const [unit, setUnit] = useState<'cm' | 'ft'>('cm')
  const [cm, setCm] = useState('')
  const [feet, setFeet] = useState('')
  const [inches, setInches] = useState('')

  const total = unit === 'cm' ? Number(cm) : Number(feet) * 30.48 + Number(inches) * 2.54
  const filled = unit === 'cm' ? cm !== '' : feet !== ''
  const outOfRange = filled && valid(total) === null

  const switchUnit = (next: 'cm' | 'ft') => {
    if (next === unit) return
    if (filled) {
      if (next === 'ft') {
        const all = Math.round(total / 2.54)
        setFeet(String(Math.floor(all / 12)))
        setInches(String(all % 12))
      } else setCm(String(Math.round(total)))
    }
    setUnit(next)
  }

  return (
    <fieldset disabled={disabled}>
      <div className="mb-1.5 flex items-center justify-between">
        <legend className="float-left font-medium text-white">Your height</legend>
        <div className="flex">
          {(['cm', 'ft'] as const).map((u) => (
            <button
              key={u}
              type="button"
              aria-pressed={unit === u}
              onClick={() => switchUnit(u)}
              className="min-h-9 rounded-[3px] px-3 text-sm font-medium text-quiet aria-pressed:bg-tint aria-pressed:text-glow"
            >
              {u === 'cm' ? 'cm' : 'ft/in'}
            </button>
          ))}
        </div>
      </div>
      {unit === 'cm' ? (
        <input
          className="field"
          type="number"
          inputMode="numeric"
          aria-label="Height in centimetres"
          placeholder="e.g. 172"
          value={cm}
          onChange={(e) => {
            setCm(e.target.value)
            onChange(valid(Number(e.target.value)))
          }}
        />
      ) : (
        <div className="flex gap-2">
          <input
            className="field"
            type="number"
            inputMode="numeric"
            aria-label="Height, feet"
            placeholder="ft"
            value={feet}
            onChange={(e) => {
              setFeet(e.target.value)
              onChange(valid(Number(e.target.value) * 30.48 + Number(inches) * 2.54))
            }}
          />
          <input
            className="field"
            type="number"
            inputMode="numeric"
            aria-label="Height, inches"
            placeholder="in"
            value={inches}
            onChange={(e) => {
              setInches(e.target.value)
              onChange(valid(Number(feet) * 30.48 + Number(e.target.value) * 2.54))
            }}
          />
        </div>
      )}
      <p className={`mt-1.5 text-sm ${outOfRange ? 'text-fault' : 'text-quiet'}`}>
        {outOfRange
          ? `Enter a height between ${HEIGHT_RANGE.min} and ${HEIGHT_RANGE.max} cm.`
          : 'Turns pixels into cm and m/s.'}
      </p>
    </fieldset>
  )
}
