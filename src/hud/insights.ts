import type { Analysis, Rep } from './analyzer'
import { EXERCISES } from './exerciseRules'

export interface Insight {
  title: string
  detail: string
  tone: 'good' | 'fix'
}

const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length

/** What the whole set says that single reps do not: repeated faults, fatigue, side balance. */
export function setInsights({ reps, exercise, reliable }: Analysis): Insight[] {
  if (!reliable || reps.length === 0) return []
  const insights: Insight[] = []

  const counts = new Map<NonNullable<Rep['fault']>, Rep[]>()
  for (const rep of reps) if (rep.fault) counts.set(rep.fault, [...(counts.get(rep.fault) ?? []), rep])
  const [worst] = [...counts.entries()].sort((a, b) => b[1].length - a[1].length)
  if (worst) {
    const [key, faulty] = worst
    // Quote the rep closest to typical, so the number in the cue is representative.
    const typical = [...faulty].sort((a, b) => (a.lost[key] ?? 0) - (b.lost[key] ?? 0))[faulty.length >> 1]
    insights.push({
      title: typical.cue,
      detail: faulty.length === 1 ? `On rep ${typical.number} of ${reps.length}` : `Same fix on ${faulty.length} of ${reps.length} reps`,
      tone: 'fix',
    })
  } else {
    insights.push({ title: 'No form faults in this set', detail: `${reps.length} clean ${reps.length === 1 ? 'rep' : 'reps'}`, tone: 'good' })
  }

  if (reps.length >= 4) {
    const early = Math.max(...reps.slice(0, 2).map((r) => r.peakSpeed))
    const late = mean(reps.slice(-2).map((r) => r.peakSpeed))
    if (early > 0) {
      const loss = Math.round((1 - late / early) * 100)
      insights.push(
        loss >= 10
          ? { title: `Lifting speed fell ${loss}%`, detail: loss >= 30 ? 'You were close to your limit by the end' : 'Fatigue starting to show in the last reps', tone: loss >= 30 ? 'fix' : 'good' }
          : { title: 'Speed held to the last rep', detail: 'You likely had more reps left', tone: 'good' },
      )
    }
  }

  const limb = EXERCISES[exercise].singleSided
  const left = reps.filter((r) => r.side === 'left')
  const right = reps.filter((r) => r.side === 'right')
  if (limb && left.length >= 2 && right.length >= 2) {
    const [l, r] = [mean(left.map((x) => x.score)), mean(right.map((x) => x.score))]
    const gap = Math.round(Math.abs(l - r))
    insights.push(
      gap >= 5
        ? { title: `${l < r ? 'Left' : 'Right'} ${limb} scores ${gap} points lower`, detail: `Left ${Math.round(l)}, right ${Math.round(r)}`, tone: 'fix' }
        : { title: `Both ${limb}s match`, detail: `Left ${Math.round(l)}, right ${Math.round(r)}`, tone: 'good' },
    )
  }

  if (reps.length >= 2) {
    const best = reps.reduce((a, b) => (b.score > a.score ? b : a))
    const lowest = Math.min(...reps.map((r) => r.score))
    if (best.score - lowest >= 3) insights.push({ title: `Best rep: ${best.number}`, detail: `Scored ${best.score}, lowest was ${lowest}`, tone: 'good' })
  }
  return insights
}

/** "Lower slower: 0.9 s down" becomes a headline and its measurement. */
export const splitCue = (cue: string): [string, string | null] => {
  const at = cue.indexOf(': ')
  if (at < 0) return [cue, null]
  const rest = cue.slice(at + 2)
  return [cue.slice(0, at), rest[0].toUpperCase() + rest.slice(1)]
}
