/**
 * Every exercise, described as data. To add one, add an entry here: the engine, live panel, body
 * overlay, video export and PDF all read from it. Change numbers only after looking at logged
 * angles from real clips (the "Copy angle log" button in the results).
 *
 * Every rep is read as start -> turn -> back to start. Lifts that begin by lowering (squat, bench,
 * push-up) set `lowersFirst`, so times and cues are still about lifting and lowering.
 */
import type { Joint } from '../vision/landmarks'
import type { Quantities, Quantity } from './quantities'

export type ExerciseId =
  | 'bench' | 'pushup' | 'press' | 'lateral' | 'pushdown' | 'dip'
  | 'pullup' | 'pulldown' | 'row' | 'barbellrow' | 'cablerow' | 'curl'
  | 'squat' | 'deadlift' | 'rdl' | 'lunge' | 'thrust' | 'legextension'

export type Group = 'Push' | 'Pull' | 'Legs'

/** Full marks at `good`, zero at `bad`, linear in between. Works in either direction. */
export interface Ramp {
  good: number
  bad: number
}

/** In the order a coach would tick them off during a rep. */
export const CRITERIA = ['extension', 'range', 'stability', 'swing', 'base', 'lift', 'squeeze', 'lowering'] as const
export type Criterion = (typeof CRITERIA)[number]

/** How a criterion gets its number from one rep. */
export type Measure =
  /** Most open or most closed the joint gets around the start position. */
  | { at: 'start'; of: Quantity; pick: 'open' | 'closed' }
  /** Same, where the rep finishes. */
  | { at: 'finish'; of: Quantity; pick: 'open' | 'closed' }
  /** At the turning point. `best` takes the highest value around it. */
  | { at: 'turn'; of: Quantity; best?: boolean }
  /** How much it wanders over the rep. */
  | { at: 'drift'; of: Quantity }
  | { at: 'lowest' | 'highest'; of: Quantity }
  /** How far the exercise's anchor joint moves, % of torso. */
  | { at: 'anchor' }
  | { at: 'time'; of: 'lift' | 'hold' | 'lower' }

export interface CriterionRule {
  /** Short name on the checklist. */
  label: string
  /** Points available. Each exercise adds up to 100. */
  weight: number
  ramp: Ramp
  measure: Measure
  /** Lengths are measured in % of torso and shown in cm when the scale is known. */
  unit: 'angle' | 'length' | 'seconds'
  /** Camera view this can only be judged from. From the opposite view it is left out of the score. */
  needs?: 'side' | 'front'
  /** The correction, given the measured value already formatted. */
  cue: (value: string) => string
}

/** One line of the live list. The first four also get a numbered badge on the body. */
export interface LiveRule {
  label: string
  show:
    | { now: Quantity }
    /** Change since the rep began. */
    | { change: Quantity }
    | { length: Quantity }
    | 'anchor'
    | 'travel'
  /** Colours the value by this criterion's limits. Without it the value is plain information. */
  judge?: Criterion
  at?: Joint | readonly [Joint, Joint] | 'mover'
}

export interface Gate {
  ok: (at: {
    start: Quantities
    turn: Quantities
    middle: Quantities
    /** How far the anchor joint moved, % of torso. */
    anchorShift: number | null
    view: 'front' | 'side' | 'angled' | null
  }) => boolean
  reason: string
}

/** Things measured across a whole rep, for telling exercises apart. % of torso, upward is positive. */
export type Motion = 'shoulderRise' | 'hipRise' | 'handRise' | 'footRise' | 'otherHandRise'

/**
 * One thing that is true of an exercise however well or badly it is done: a posture at the start or
 * turning point, or how far a body part travels between them. Used only to recognise the exercise.
 */
export type Trait =
  | { at: 'start' | 'turn'; of: Quantity; from: number; to: number; not?: 'front'; weight?: number }
  | { at: 'rep'; of: Motion; from: number; to: number; not?: 'front'; weight?: number }

export interface ExerciseRules {
  id: ExerciseId
  name: string
  group: Group
  /** `sides` follows left and right separately, `body` treats them as one. */
  follow: 'sides' | 'body'
  /** One arm or leg can work alone, so left and right are worth reporting. */
  singleSided?: 'arm' | 'leg'
  /** What rises towards the turning point: a joint angle, or a body part's height against a contact point. */
  signal:
    | { angle: Quantity; opens: boolean }
    | { height: 'shoulder' | 'hip'; from: 'wrist' | 'ankle'; rises: boolean }
  lowersFirst?: boolean
  /** Smallest signal swing that can be a rep. Degrees for angles, % of torso for heights. */
  minRom: number
  minRepSeconds: number
  maxRepSeconds: number
  /** The part whose path and speed are shown. `across` is for cables pulled sideways. */
  mover: { part: 'hand' | 'shoulder' | 'hip' | 'ankle'; name: string; across?: boolean }
  /** What should stay put. */
  anchor: { joint: Joint; along: 'any' | 'up' | 'sideways' }
  /** Joints the working limb and angle arc are drawn on. */
  limb: 'arm' | 'leg'
  arc: readonly [Joint, Joint, Joint]
  guide: { joint: Joint; line: 'level' | 'upright'; label: string }
  /** Start, first move, turn, second move, in this exercise's own words. */
  phaseNames: [string, string, string, string]
  criteria: Partial<Record<Criterion, CriterionRule>>
  live: LiveRule[]
  gates: Gate[]
  /** What tells this exercise apart. Wide ranges on purpose: bad form is still the same exercise. */
  looks: Trait[]
  views: Array<'side' | 'front' | 'angled'>
  viewHint: string
  checklist: string[]
  /** What one camera and a skeleton cannot judge here. Shown to the user. */
  blindSpot?: string
}

// ---------------------------------------------------------------- shared pieces

const lowering = (weight: number, good = 1.5, bad = 0.5): CriterionRule => ({
  label: 'Lowering time',
  weight,
  ramp: { good, bad },
  measure: { at: 'time', of: 'lower' },
  unit: 'seconds',
  cue: (v) => `Lower slower: ${v} down, aim for ${good === 1.5 ? '1.5 to 2 s' : `${good} s or more`}`,
})

const lifting = (weight: number, label: string): CriterionRule => ({
  label,
  weight,
  ramp: { good: 0.4, bad: 0.15 },
  measure: { at: 'time', of: 'lift' },
  unit: 'seconds',
  cue: (v) => `Lift smoothly: ${v} up is a jerk`,
})

const hold = (weight: number, label: string, good: number, cue: (v: string) => string): CriterionRule => ({
  label,
  weight,
  ramp: { good, bad: good / 6 },
  measure: { at: 'time', of: 'hold' },
  unit: 'seconds',
  cue,
})

const torsoStill = (weight: number, good: number, bad: number, label = 'No torso swing'): CriterionRule => ({
  label,
  weight,
  ramp: { good, bad },
  measure: { at: 'drift', of: 'lean' },
  unit: 'angle',
  needs: 'side',
  cue: (v) => `Stop the swing: torso moves ${v}`,
})

const anchored = (weight: number, good: number, bad: number, label: string, cue: (v: string) => string): CriterionRule => ({
  label,
  weight,
  ramp: { good, bad },
  measure: { at: 'anchor' },
  unit: 'length',
  cue,
})

const lockout = (weight: number, of: Quantity, good: number, bad: number, label: string, cue: (v: string) => string): CriterionRule => ({
  label,
  weight,
  ramp: { good, bad },
  measure: { at: 'finish', of, pick: 'open' },
  unit: 'angle',
  cue,
})

const seenAnd = (value: number | null, test: (v: number) => boolean) => value === null || test(value)
const upright = (max = 40): Gate => ({
  ok: ({ middle }) => seenAnd(middle.leanSize, (v) => v <= max),
  reason: 'Bent over, not in position for this exercise',
})
const lyingOrPlank: Gate = {
  ok: ({ middle }) => seenAnd(middle.leanSize, (v) => v >= 50),
  reason: 'Body upright, not in position for this exercise',
}
const handsOverhead: Gate = {
  ok: ({ start }) => seenAnd(start.handAboveShoulder, (v) => v > 25),
  reason: 'Hands not overhead at the start',
}

/** For seated or hanging lookalikes: the hips must stay where they are. */
const hipsStay: Gate = {
  ok: ({ anchorShift }) => seenAnd(anchorShift, (v) => v < 35),
  reason: 'Whole body moved, so not this exercise',
}
/** For standing arm work: the legs are not doing a squat or lunge underneath. Unaffected by a moving camera. */
const legsStill: Gate = {
  ok: ({ start, turn }) =>
    start.hipAboveFoot === null || turn.hipAboveFoot === null || Math.abs(start.hipAboveFoot - turn.hipAboveFoot) < 22,
  reason: 'Legs were bending, so not this exercise',
}

const start = (of: Quantity, from: number, to: number, more: { not?: 'front'; weight?: number } = {}): Trait => ({ at: 'start', of, from, to, ...more })
const turn = (of: Quantity, from: number, to: number, more: { not?: 'front'; weight?: number } = {}): Trait => ({ at: 'turn', of, from, to, ...more })
const moves = (of: Motion, from: number, to: number, more: { not?: 'front'; weight?: number } = {}): Trait => ({ at: 'rep', of, from, to, ...more })
/** From the front a plank or hinge can read as upright, so lean only counts from other views. */
const sideOnly = { not: 'front' } as const
const bodyStill = [moves('shoulderRise', -15, 18), moves('hipRise', -15, 15)]

const ELBOW: LiveRule = { label: 'Elbow', show: { now: 'elbow' }, at: 'elbow' }
const KNEE: LiveRule = { label: 'Knee', show: { now: 'knee' }, at: 'knee' }
const HIP: LiveRule = { label: 'Hip', show: { now: 'hip' }, at: 'hip' }
const TORSO = ['shoulder', 'hip'] as const
const UPPER_ARM = ['shoulder', 'elbow'] as const

const TIMING = { minRepSeconds: 0.7, maxRepSeconds: 12 }
const SCALE_TIP = 'Head to feet in shot if you can, to set the scale'

const ARM_LIFT = { limb: 'arm', arc: ['shoulder', 'elbow', 'wrist'] } as const
const KNEE_LIFT = { limb: 'leg', arc: ['hip', 'knee', 'ankle'] } as const
const HIP_LIFT = { limb: 'leg', arc: ['shoulder', 'hip', 'knee'] } as const
const HAND = { part: 'hand', name: 'Hand' } as const

// ---------------------------------------------------------------- the exercises

const rowLooks: Trait[] = [
  start('leanSize', 35, 100), start('elbow', 125, 180), turn('elbow', 40, 130), start('handAboveShoulder', -160, -85),
  turn('handAboveShoulder', -100, -20), moves('handRise', 25, 135), moves('shoulderRise', -12, 45), moves('hipRise', -15, 15),
]

const bentOverRow = {
  group: 'Pull',
  follow: 'sides',
  signal: { angle: 'elbow', opens: false },
  minRom: 35,
  ...TIMING,
  ...ARM_LIFT,
  mover: HAND,
  anchor: { joint: 'hip', along: 'any' },
  guide: { joint: 'hip', line: 'level', label: 'Hip line' },
  phaseNames: ['Stretch', 'Pull', 'Squeeze', 'Lower'],
  criteria: {
    extension: {
      label: 'Full stretch at the bottom', weight: 10, ramp: { good: 145, bad: 110 }, unit: 'angle',
      measure: { at: 'start', of: 'elbow', pick: 'open' },
      cue: (v) => `Let your arms straighten: only ${v} at the bottom`,
    },
    range: {
      label: 'Elbow past the torso', weight: 25, ramp: { good: 0, bad: -25 }, unit: 'length',
      measure: { at: 'turn', of: 'elbowPastTorso', best: true },
      cue: () => 'Pull higher: your elbow stops short of your torso',
    },
    stability: {
      label: 'Torso still', weight: 25, ramp: { good: 8, bad: 25 }, unit: 'angle',
      measure: { at: 'drift', of: 'lean' },
      cue: (v) => `Keep your chest down: torso moves ${v} on the pull`,
    },
    base: anchored(10, 12, 35, 'Hips still', (v) => `Brace your base: hips shift ${v}`),
    lift: lifting(5, 'Pull time'),
    squeeze: hold(10, 'Squeeze at the top', 0.25, (v) => `Pause at the top: only ${v} of squeeze`),
    lowering: lowering(15),
  },
  live: [
    ELBOW,
    { label: 'Torso vs start', show: { change: 'lean' }, judge: 'stability', at: TORSO },
    { label: 'Hips moved', show: 'anchor', judge: 'base', at: 'hip' },
    { label: 'Hand vs hip', show: { length: 'handAboveHip' }, at: 'mover' },
    { label: 'Hand lift', show: 'travel' },
  ],
  gates: [{ ok: ({ middle }) => seenAnd(middle.leanSize, (v) => v >= 15), reason: 'Standing upright, not in a row position' }],
  views: ['side'],
  viewHint: 'Film rows from the side.',
} satisfies Partial<ExerciseRules>

export const EXERCISES: Record<ExerciseId, ExerciseRules> = {
  // ------------------------------------------------------------ push
  bench: {
    id: 'bench',
    name: 'Bench Press',
    group: 'Push',
    follow: 'sides',
    signal: { angle: 'elbow', opens: false },
    lowersFirst: true,
    minRom: 40,
    ...TIMING,
    ...ARM_LIFT,
    mover: HAND,
    anchor: { joint: 'hip', along: 'any' },
    guide: { joint: 'wrist', line: 'upright', label: 'Bar path' },
    phaseNames: ['Top', 'Lower', 'Chest', 'Press'],
    criteria: {
      range: {
        label: 'Bar down to the chest', weight: 30, ramp: { good: 90, bad: 120 }, unit: 'angle',
        measure: { at: 'turn', of: 'elbow' },
        cue: (v) => `Go lower: elbows only bend to ${v}`,
      },
      extension: lockout(20, 'elbow', 155, 125, 'Arms straight at the top', (v) => `Finish the press: arms stop at ${v}`),
      base: anchored(15, 10, 30, 'Hips on the bench', (v) => `Keep your hips down: they shift ${v}`),
      lift: lifting(10, 'Press time'),
      squeeze: hold(5, 'Pause on the chest', 0.15, () => 'Don’t bounce the bar off your chest'),
      lowering: lowering(20),
    },
    live: [
      ELBOW,
      { label: 'Upper arm from torso', show: { now: 'armRaise' }, at: UPPER_ARM },
      { label: 'Hips moved', show: 'anchor', judge: 'base', at: 'hip' },
      { label: 'Hand above shoulder', show: { length: 'handAboveShoulder' }, at: 'mover' },
      { label: 'Bar height', show: 'travel' },
    ],
    gates: [lyingOrPlank, { ok: ({ start }) => seenAnd(start.handAboveShoulder, (v) => v > 30), reason: 'Arms not pressed up at the start' }],
    looks: [
      start('leanSize', 55, 100, sideOnly), start('elbow', 125, 180), start('handAboveShoulder', 45, 135),
      turn('handAboveShoulder', -20, 65), moves('handRise', -115, -25), ...bodyStill,
    ],
    views: ['side', 'angled'],
    viewHint: 'Film the bench from the side, level with the bar.',
    checklist: ['Side view, level with the bench', 'Plates must not hide your elbow, so a slight angle helps', 'Phone still, whole body in shot'],
    blindSpot: 'Plates often hide the near arm. If reps are missing, film from slightly behind the head.',
  },
  pushup: {
    id: 'pushup',
    name: 'Push-Up',
    group: 'Push',
    follow: 'body',
    signal: { height: 'shoulder', from: 'wrist', rises: false },
    lowersFirst: true,
    minRom: 25,
    ...TIMING,
    minRepSeconds: 0.5,
    ...ARM_LIFT,
    mover: { part: 'shoulder', name: 'Chest' },
    anchor: { joint: 'wrist', along: 'any' },
    guide: { joint: 'wrist', line: 'upright', label: 'Hand line' },
    phaseNames: ['Top', 'Lower', 'Bottom', 'Push'],
    criteria: {
      range: {
        label: 'Elbows bent to 90°', weight: 30, ramp: { good: 95, bad: 130 }, unit: 'angle',
        measure: { at: 'turn', of: 'elbow' },
        cue: (v) => `Go lower: elbows only bend to ${v}`,
      },
      extension: lockout(10, 'elbow', 155, 125, 'Arms straight at the top', (v) => `Push all the way up: arms stop at ${v}`),
      stability: {
        label: 'Body in one line', weight: 30, needs: 'side', ramp: { good: 162, bad: 138 }, unit: 'angle',
        measure: { at: 'lowest', of: 'bodyLine' },
        cue: (v) => `Keep your body straight: hips bend to ${v}`,
      },
      lift: lifting(5, 'Push time'),
      squeeze: hold(5, 'Controlled bottom', 0.12, () => 'Don’t bounce at the bottom'),
      lowering: lowering(20, 1, 0.35),
    },
    live: [
      ELBOW,
      { label: 'Body line', show: { now: 'bodyLine' }, judge: 'stability', at: 'hip' },
      { label: 'Upper arm from torso', show: { now: 'armRaise' }, at: UPPER_ARM },
      { label: 'Chest height', show: 'travel', at: 'mover' },
    ],
    // From the front a plank looks upright, but hands and feet are still at floor level.
    gates: [
      { ok: ({ middle, view }) => seenAnd(middle.leanSize, (v) => v >= 50) || (view !== 'side' && (middle.handAboveFoot ?? 0) < 35), reason: lyingOrPlank.reason },
      { ok: ({ turn }) => seenAnd(turn.elbow, (v) => v < 145), reason: 'Arms stayed straight' },
    ],
    looks: [
      start('leanSize', 55, 100, sideOnly), start('elbow', 125, 180), start('handAboveShoulder', -350, -50),
      start('handAboveFoot', -70, 30), moves('handRise', -12, 12), moves('shoulderRise', -270, -20), turn('elbow', 20, 130),
    ],
    views: ['side', 'angled'],
    viewHint: 'Film push-ups from the side, near floor level.',
    checklist: ['Side view, phone low near the floor', 'Head to feet in shot', 'Hands visible for the whole set'],
  },
  press: {
    id: 'press',
    name: 'Shoulder Press',
    group: 'Push',
    follow: 'sides',
    singleSided: 'arm',
    signal: { angle: 'elbow', opens: true },
    minRom: 45,
    ...TIMING,
    ...ARM_LIFT,
    mover: HAND,
    anchor: { joint: 'hip', along: 'any' },
    guide: { joint: 'shoulder', line: 'level', label: 'Shoulder line' },
    phaseNames: ['Rack', 'Press', 'Lockout', 'Lower'],
    criteria: {
      extension: {
        label: 'Hands down to the shoulders', weight: 15, ramp: { good: 95, bad: 130 }, unit: 'angle',
        measure: { at: 'start', of: 'elbow', pick: 'closed' },
        cue: (v) => `Start lower: elbows only bend to ${v}`,
      },
      range: {
        label: 'Arms straight overhead', weight: 30, ramp: { good: 158, bad: 130 }, unit: 'angle',
        measure: { at: 'turn', of: 'elbow', best: true },
        cue: (v) => `Press all the way up: arms stop at ${v}`,
      },
      swing: { ...torsoStill(20, 8, 22, 'No lean back'), cue: (v) => `Brace your core: torso leans ${v}` },
      base: anchored(10, 8, 25, 'No leg drive', (v) => `Keep your legs still: hips move ${v}`),
      lift: lifting(5, 'Press time'),
      squeeze: hold(5, 'Hold the lockout', 0.15, () => 'Pause for a moment at the top'),
      lowering: lowering(15),
    },
    live: [
      ELBOW,
      { label: 'Torso vs start', show: { change: 'lean' }, judge: 'swing', at: TORSO },
      { label: 'Hips moved', show: 'anchor', judge: 'base', at: 'hip' },
      { label: 'Hand above shoulder', show: { length: 'handAboveShoulder' }, at: 'mover' },
      { label: 'Hand lift', show: 'travel' },
    ],
    gates: [upright(35), hipsStay, legsStill, { ok: ({ turn }) => seenAnd(turn.handAboveShoulder, (v) => v > 45), reason: 'Hands never went overhead' }],
    looks: [
      start('leanSize', 0, 35, sideOnly), start('elbow', 30, 115), start('handAboveShoulder', -25, 60),
      turn('handAboveShoulder', 65, 135), moves('handRise', 35, 130), ...bodyStill,
    ],
    views: ['front', 'side', 'angled'],
    viewHint: 'Front or side both work for shoulder press.',
    checklist: ['Front view shows both arms, side view shows leaning back', 'Leave space above your head for your hands', 'Phone still, at about chest height', SCALE_TIP],
  },
  lateral: {
    id: 'lateral',
    name: 'Lateral Raise',
    group: 'Push',
    follow: 'sides',
    singleSided: 'arm',
    signal: { angle: 'armRaise', opens: true },
    minRom: 35,
    ...TIMING,
    limb: 'arm',
    arc: ['hip', 'shoulder', 'elbow'],
    mover: HAND,
    anchor: { joint: 'shoulder', along: 'up' },
    guide: { joint: 'shoulder', line: 'level', label: 'Shoulder line' },
    phaseNames: ['Bottom', 'Raise', 'Top', 'Lower'],
    criteria: {
      range: {
        label: 'Arms up to shoulder height', weight: 30, ramp: { good: 78, bad: 50 }, unit: 'angle',
        measure: { at: 'turn', of: 'armRaise', best: true },
        cue: (v) => `Raise higher: arms stop at ${v}, aim for shoulder height`,
      },
      stability: {
        label: 'Arms nearly straight', weight: 15, ramp: { good: 135, bad: 100 }, unit: 'angle',
        measure: { at: 'turn', of: 'elbow' },
        cue: (v) => `Straighten your arms more: elbows bent to ${v}`,
      },
      swing: { ...torsoStill(15, 6, 20), needs: undefined },
      base: anchored(10, 8, 22, 'No shrugging', (v) => `Keep your shoulders down: they rise ${v}`),
      lift: lifting(5, 'Raise time'),
      squeeze: hold(5, 'Pause at the top', 0.15, () => 'Pause for a moment at the top'),
      lowering: lowering(20),
    },
    live: [
      { label: 'Arm raise', show: { now: 'armRaise' }, at: UPPER_ARM },
      { ...ELBOW, judge: 'stability' },
      { label: 'Torso vs start', show: { change: 'lean' }, judge: 'swing', at: TORSO },
      { label: 'Shoulder rise', show: 'anchor', judge: 'base', at: 'shoulder' },
      { label: 'Hand lift', show: 'travel' },
    ],
    gates: [
      upright(35),
      legsStill,
      { ok: ({ start }) => seenAnd(start.handAboveShoulder, (v) => v < 0), reason: 'Hands not down at the start' },
      { ok: ({ turn }) => seenAnd(turn.elbow, (v) => v > 95) && seenAnd(turn.handAboveShoulder, (v) => v < 60), reason: 'More like a press than a raise' },
    ],
    looks: [
      start('elbow', 120, 180), start('armRaise', 0, 45), turn('armRaise', 60, 125), turn('elbow', 110, 180), start('handAboveShoulder', -130, -70),
      turn('handAboveShoulder', -40, 55), moves('handRise', 50, 175), ...bodyStill,
    ],
    views: ['front', 'angled'],
    viewHint: 'Film lateral raises from the front.',
    checklist: ['Front view, both arms in shot when raised', 'Hips in shot too', 'Phone still, at about chest height', SCALE_TIP],
  },
  pushdown: {
    id: 'pushdown',
    name: 'Tricep Pushdown',
    group: 'Push',
    follow: 'sides',
    signal: { angle: 'elbow', opens: true },
    minRom: 40,
    ...TIMING,
    ...ARM_LIFT,
    mover: HAND,
    anchor: { joint: 'elbow', along: 'any' },
    guide: { joint: 'elbow', line: 'upright', label: 'Elbow line' },
    // The hands go down against the cable, so the working half comes first even though it moves down.
    phaseNames: ['Top', 'Push', 'Squeeze', 'Return'],
    criteria: {
      extension: {
        label: 'Elbows bent at the top', weight: 10, ramp: { good: 100, bad: 130 }, unit: 'angle',
        measure: { at: 'start', of: 'elbow', pick: 'closed' },
        cue: (v) => `Let the bar rise more: elbows only bend to ${v}`,
      },
      range: {
        label: 'Arms straight at the bottom', weight: 30, ramp: { good: 158, bad: 130 }, unit: 'angle',
        measure: { at: 'turn', of: 'elbow', best: true },
        cue: (v) => `Push all the way down: arms stop at ${v}`,
      },
      stability: {
        label: 'Elbows pinned', weight: 25, ramp: { good: 12, bad: 35 }, unit: 'angle',
        measure: { at: 'drift', of: 'upperArm' },
        cue: (v) => `Pin your elbows: upper arms drift ${v}`,
      },
      swing: { ...torsoStill(10, 6, 20), cue: (v) => `Don’t lean into it: torso moves ${v}` },
      lift: { ...lifting(5, 'Push time'), cue: (v) => `Push smoothly: ${v} down is a jerk` },
      squeeze: hold(5, 'Squeeze at the bottom', 0.2, (v) => `Squeeze at the bottom: only ${v}`),
      lowering: { ...lowering(15), label: 'Return time', cue: (v) => `Control the way up: ${v}, aim for 1.5 to 2 s` },
    },
    live: [
      ELBOW,
      { label: 'Upper arm vs start', show: { change: 'upperArm' }, judge: 'stability', at: UPPER_ARM },
      { label: 'Torso vs start', show: { change: 'lean' }, judge: 'swing', at: TORSO },
      { label: 'Hand vs shoulder', show: { length: 'handAboveShoulder' }, at: 'mover' },
    ],
    gates: [
      upright(45),
      legsStill,
      { ok: ({ start, turn }) => seenAnd(start.handAboveShoulder, (v) => v < 15) && seenAnd(turn.handAboveShoulder, (v) => v < -40), reason: 'Hands too high for a pushdown' },
    ],
    looks: [
      start('leanSize', 0, 40, sideOnly), start('elbow', 55, 115), turn('elbow', 140, 180), start('armRaise', 0, 50),
      start('handAboveShoulder', -85, -20), turn('handAboveShoulder', -130, -75), moves('handRise', -110, -25), ...bodyStill,
    ],
    views: ['side', 'angled'],
    viewHint: 'Film pushdowns from the side.',
    checklist: ['Side view, near arm facing the camera', 'Shoulder, elbow, wrist and hip in shot', 'Phone still, at about elbow height'],
  },
  dip: {
    id: 'dip',
    name: 'Dips',
    group: 'Push',
    follow: 'body',
    signal: { height: 'shoulder', from: 'wrist', rises: false },
    lowersFirst: true,
    minRom: 25,
    ...TIMING,
    ...ARM_LIFT,
    mover: { part: 'shoulder', name: 'Body' },
    anchor: { joint: 'hip', along: 'sideways' },
    guide: { joint: 'wrist', line: 'upright', label: 'Hand line' },
    phaseNames: ['Top', 'Lower', 'Bottom', 'Push'],
    criteria: {
      range: {
        label: 'Elbows bent to 90°', weight: 35, ramp: { good: 95, bad: 125 }, unit: 'angle',
        measure: { at: 'turn', of: 'elbow' },
        cue: (v) => `Go lower: elbows only bend to ${v}`,
      },
      extension: lockout(15, 'elbow', 155, 125, 'Arms straight at the top', (v) => `Push all the way up: arms stop at ${v}`),
      swing: torsoStill(15, 15, 40, 'No swinging'),
      lift: lifting(10, 'Push time'),
      squeeze: hold(5, 'Controlled bottom', 0.12, () => 'Don’t bounce at the bottom'),
      lowering: lowering(20),
    },
    live: [
      ELBOW,
      { label: 'Torso vs start', show: { change: 'lean' }, judge: 'swing', at: TORSO },
      { label: 'Hips sway', show: 'anchor', at: 'hip' },
      { label: 'Body height', show: 'travel', at: 'mover' },
    ],
    gates: [upright(50), { ok: ({ start }) => seenAnd(start.handAboveShoulder, (v) => v < -60) && seenAnd(start.elbow, (v) => v > 130), reason: 'Not supported on straight arms at the start' }, { ok: ({ middle }) => seenAnd(middle.handAboveFoot, (v) => v > 35), reason: 'Hands at floor level, more like a push-up' }, { ok: ({ turn }) => seenAnd(turn.elbow, (v) => v < 140), reason: 'Arms stayed straight' }],
    looks: [
      start('leanSize', 0, 45, sideOnly), start('elbow', 130, 180), start('handAboveShoulder', -125, -70), turn('elbow', 30, 125),
      moves('handRise', -12, 12), moves('shoulderRise', -95, -20), moves('hipRise', -95, -15), start('handAboveFoot', 50, 200), turn('footSplit', 0, 70),
    ],
    views: ['side', 'angled'],
    viewHint: 'Film dips from the side.',
    checklist: ['Side view, hands and shoulders always in shot', 'Phone still, at about hip height', SCALE_TIP],
  },

  // ------------------------------------------------------------ pull
  pullup: {
    id: 'pullup',
    name: 'Pull-Up',
    group: 'Pull',
    follow: 'body',
    signal: { height: 'shoulder', from: 'wrist', rises: true },
    minRom: 32,
    ...TIMING,
    minRepSeconds: 0.9,
    ...ARM_LIFT,
    mover: { part: 'shoulder', name: 'Body' },
    anchor: { joint: 'hip', along: 'sideways' },
    guide: { joint: 'hip', line: 'upright', label: 'Centre line' },
    phaseNames: ['Hang', 'Pull', 'Top', 'Lower'],
    criteria: {
      extension: {
        label: 'Full hang at the bottom', weight: 15, ramp: { good: 150, bad: 115 }, unit: 'angle',
        measure: { at: 'start', of: 'elbow', pick: 'open' },
        cue: (v) => `Start from a full hang: arms only reach ${v}`,
      },
      range: {
        // With shoulders this close under the hands, the chin is at or over the bar in any view.
        label: 'Chin up to the bar', weight: 30, ramp: { good: -39, bad: -62 }, unit: 'length',
        measure: { at: 'turn', of: 'aboveContact', best: true },
        cue: () => 'Pull higher: your chin stays under the bar',
      },
      swing: { ...torsoStill(15, 12, 35, 'No swing'), needs: undefined, cue: (v) => `Brace your core: body swings ${v}` },
      base: anchored(10, 18, 50, 'Hips centred', (v) => `Stay under the bar: hips sway ${v}`),
      lift: lifting(5, 'Pull time'),
      squeeze: hold(5, 'Pause at the top', 0.2, (v) => `Hold the top: only ${v} of pause`),
      lowering: lowering(20),
    },
    live: [
      ELBOW,
      { label: 'Hip sway', show: 'anchor', judge: 'base', at: 'hip' },
      { label: 'Body angle vs hang', show: { change: 'lean' }, judge: 'swing', at: TORSO },
      { label: 'Hand above shoulder', show: { length: 'handAboveShoulder' }, at: 'shoulder' },
      { label: 'Body above hang', show: 'travel' },
    ],
    gates: [handsOverhead],
    looks: [
      start('handAboveShoulder', 50, 135), turn('handAboveShoulder', 5, 68), turn('elbow', 20, 120),
      moves('shoulderRise', 28, 115), moves('hipRise', 25, 115), moves('handRise', -12, 12),
    ],
    views: ['front', 'angled'],
    viewHint: 'Film pull-ups straight on, from the front or behind.',
    checklist: ['Straight-on view, front or back', 'Hands and hips in shot for the whole rep', 'Phone still, at about chest height', SCALE_TIP],
  },
  pulldown: {
    id: 'pulldown',
    name: 'Lat Pulldown',
    group: 'Pull',
    follow: 'sides',
    signal: { angle: 'elbow', opens: false },
    minRom: 40,
    ...TIMING,
    ...ARM_LIFT,
    mover: HAND,
    anchor: { joint: 'hip', along: 'any' },
    guide: { joint: 'shoulder', line: 'level', label: 'Shoulder line' },
    phaseNames: ['Stretch', 'Pull', 'Squeeze', 'Return'],
    criteria: {
      extension: {
        label: 'Full stretch at the top', weight: 15, ramp: { good: 148, bad: 115 }, unit: 'angle',
        measure: { at: 'start', of: 'elbow', pick: 'open' },
        cue: (v) => `Let your arms reach up: only ${v} at the top`,
      },
      range: {
        label: 'Hands down to the shoulders', weight: 30, ramp: { good: 22, bad: 60 }, unit: 'length',
        measure: { at: 'turn', of: 'handAboveShoulder' },
        cue: (v) => `Pull lower: hands stop ${v} above your shoulders`,
      },
      swing: { ...torsoStill(20, 12, 35, 'Torso steady'), cue: (v) => `Don’t rock back: torso moves ${v}` },
      base: anchored(5, 10, 30, 'Stay seated', (v) => `Stay in the seat: hips move ${v}`),
      lift: { ...lifting(5, 'Pull time'), cue: (v) => `Pull smoothly: ${v} down is a jerk` },
      squeeze: hold(10, 'Squeeze at the bottom', 0.25, (v) => `Squeeze at the bottom: only ${v}`),
      lowering: { ...lowering(15), label: 'Return time', cue: (v) => `Control the way up: ${v}, aim for 1.5 to 2 s` },
    },
    live: [
      ELBOW,
      { label: 'Torso vs start', show: { change: 'lean' }, judge: 'swing', at: TORSO },
      { label: 'Hips moved', show: 'anchor', judge: 'base', at: 'hip' },
      { label: 'Hand above shoulder', show: { length: 'handAboveShoulder' }, at: 'mover' },
    ],
    gates: [upright(45), handsOverhead, hipsStay],
    looks: [
      start('leanSize', 0, 45, sideOnly), start('handAboveShoulder', 60, 135), start('elbow', 120, 180), turn('handAboveShoulder', -20, 65),
      turn('elbow', 25, 115), moves('handRise', -125, -35), moves('shoulderRise', -30, 12), moves('hipRise', -15, 15), start('hip', 60, 150, { weight: 0.5 }),
    ],
    views: ['front', 'side', 'angled'],
    viewHint: 'Film pulldowns from behind or from the side.',
    checklist: ['From behind or from the side', 'Hands in shot at the very top', 'Hips in shot too', 'Phone still, at about shoulder height'],
  },
  row: {
    ...bentOverRow,
    id: 'row',
    name: 'Dumbbell Row',
    singleSided: 'arm',
    looks: [...rowLooks, moves('otherHandRise', -20, 20, { weight: 0.6 })],
    checklist: ['Side view, working arm nearest the camera', 'Shoulder, elbow, wrist and hip always in shot', 'Phone still, at about hip height', 'Knees and ankles in shot too, to set the scale'],
  } as ExerciseRules,
  barbellrow: {
    ...bentOverRow,
    id: 'barbellrow',
    name: 'Barbell Row',
    looks: [...rowLooks, moves('otherHandRise', 25, 135, { weight: 0.6 })],
    checklist: ['Side view, just in front of the plates so they don’t hide your arm', 'Shoulder, elbow, wrist and hip always in shot', 'Phone still, at about hip height', SCALE_TIP],
    blindSpot: 'A skeleton has no spine, so a rounded back can’t be detected. Check that yourself on the replay.',
  } as ExerciseRules,
  cablerow: {
    id: 'cablerow',
    name: 'Seated Cable Row',
    group: 'Pull',
    follow: 'sides',
    signal: { angle: 'elbow', opens: false },
    minRom: 40,
    ...TIMING,
    ...ARM_LIFT,
    mover: { part: 'hand', name: 'Hand', across: true },
    anchor: { joint: 'hip', along: 'any' },
    guide: { joint: 'shoulder', line: 'upright', label: 'Shoulder line' },
    phaseNames: ['Stretch', 'Pull', 'Squeeze', 'Return'],
    criteria: {
      extension: {
        label: 'Full stretch forward', weight: 15, ramp: { good: 148, bad: 115 }, unit: 'angle',
        measure: { at: 'start', of: 'elbow', pick: 'open' },
        cue: (v) => `Reach further forward: arms only open to ${v}`,
      },
      range: {
        label: 'Handle to the waist', weight: 30, ramp: { good: 88, bad: 118 }, unit: 'angle',
        measure: { at: 'turn', of: 'elbow' },
        cue: (v) => `Pull further back: elbows only bend to ${v}`,
      },
      swing: { ...torsoStill(25, 12, 35, 'Torso steady'), cue: (v) => `Don’t rock: torso moves ${v}` },
      lift: { ...lifting(5, 'Pull time'), cue: (v) => `Pull smoothly: ${v} is a jerk` },
      squeeze: hold(10, 'Squeeze at the back', 0.25, (v) => `Squeeze your shoulder blades: only ${v}`),
      lowering: { ...lowering(15), label: 'Return time', cue: (v) => `Control the way out: ${v}, aim for 1.5 to 2 s` },
    },
    live: [
      ELBOW,
      { label: 'Torso vs start', show: { change: 'lean' }, judge: 'swing', at: TORSO },
      { label: 'Hips moved', show: 'anchor', at: 'hip' },
      { label: 'Handle pulled', show: 'travel', at: 'mover' },
    ],
    gates: [
      upright(45),
      legsStill,
      { ok: ({ start }) => seenAnd(start.handAboveShoulder, (v) => v < 10 && v > -85) && seenAnd(start.armRaise, (v) => v > 28), reason: 'Arms not reaching forward at the start' },
    ],
    looks: [
      start('leanSize', 0, 35), start('armRaise', 45, 115), start('elbow', 130, 180), turn('armRaise', 0, 50), turn('elbow', 35, 115),
      start('hip', 60, 130), moves('handRise', -50, 30), ...bodyStill,
    ],
    views: ['side'],
    viewHint: 'Film cable rows from the side.',
    checklist: ['Side view, whole upper body and hips in shot', 'Leave room in front for the full stretch', 'Phone still, at about chest height'],
  },
  curl: {
    id: 'curl',
    name: 'Bicep Curl',
    group: 'Pull',
    follow: 'sides',
    singleSided: 'arm',
    signal: { angle: 'elbow', opens: false },
    minRom: 50,
    ...TIMING,
    ...ARM_LIFT,
    mover: HAND,
    anchor: { joint: 'shoulder', along: 'up' },
    guide: { joint: 'elbow', line: 'upright', label: 'Elbow line' },
    phaseNames: ['Bottom', 'Curl', 'Squeeze', 'Lower'],
    criteria: {
      extension: {
        label: 'Full extension at the bottom', weight: 10, ramp: { good: 145, bad: 110 }, unit: 'angle',
        measure: { at: 'start', of: 'elbow', pick: 'open' },
        cue: (v) => `Straighten your arm: only ${v} at the bottom`,
      },
      range: {
        label: 'Full curl at the top', weight: 20, ramp: { good: 60, bad: 100 }, unit: 'angle',
        measure: { at: 'turn', of: 'elbow' },
        cue: (v) => `Curl higher: elbow stops at ${v}`,
      },
      stability: {
        label: 'Elbow pinned', weight: 20, ramp: { good: 18, bad: 45 }, unit: 'angle',
        measure: { at: 'drift', of: 'upperArm' },
        cue: (v) => `Pin your elbow: upper arm drifts ${v}`,
      },
      swing: torsoStill(15, 6, 20),
      base: anchored(5, 7, 20, 'Shoulder stays down', (v) => `Keep your shoulder down: it rises ${v}`),
      lift: lifting(5, 'Curl time'),
      squeeze: hold(5, 'Squeeze at the top', 0.2, (v) => `Pause at the top: only ${v} of squeeze`),
      lowering: lowering(20),
    },
    live: [
      ELBOW,
      { label: 'Upper arm vs start', show: { change: 'upperArm' }, judge: 'stability', at: UPPER_ARM },
      { label: 'Torso vs start', show: { change: 'lean' }, judge: 'swing', at: TORSO },
      { label: 'Shoulder rise', show: 'anchor', judge: 'base', at: 'shoulder' },
      { label: 'Hand vs shoulder', show: { length: 'handAboveShoulder' } },
    ],
    gates: [upright(), legsStill, { ok: ({ start }) => seenAnd(start.handAboveShoulder, (v) => v < -40), reason: 'Arms not hanging down at the start' }],
    looks: [
      start('leanSize', 0, 35, sideOnly), start('elbow', 125, 180), turn('elbow', 15, 80), start('handAboveShoulder', -135, -75),
      turn('handAboveShoulder', -65, 30), start('armRaise', 0, 40), turn('armRaise', 0, 60), moves('handRise', 28, 120), ...bodyStill,
    ],
    views: ['side', 'angled'],
    viewHint: 'Filmed from the front, forward elbow drift and torso swing are hard to see. A side view scores them better.',
    checklist: ['Side view is best, front view also works', 'Hammer curls and barbell curls work here too', 'Phone still, at about elbow height', 'Head to feet in shot, to set the scale'],
  },

  // ------------------------------------------------------------ legs
  squat: {
    id: 'squat',
    name: 'Squat',
    group: 'Legs',
    follow: 'body',
    signal: { height: 'hip', from: 'ankle', rises: false },
    lowersFirst: true,
    minRom: 28,
    ...TIMING,
    ...KNEE_LIFT,
    mover: { part: 'hip', name: 'Hips' },
    anchor: { joint: 'ankle', along: 'any' },
    guide: { joint: 'knee', line: 'level', label: 'Knee height' },
    phaseNames: ['Stand', 'Down', 'Bottom', 'Drive'],
    criteria: {
      range: {
        label: 'Hips down to knee height', weight: 30, ramp: { good: -12, bad: -50 }, unit: 'length',
        measure: { at: 'turn', of: 'hipBelowKnee', best: true },
        cue: (v) => `Go deeper: hips stop ${v.replace('−', '')} above your knees`,
      },
      extension: lockout(10, 'knee', 163, 140, 'Stand tall at the top', (v) => `Stand all the way up: knees stop at ${v}`),
      stability: {
        label: 'Chest up', weight: 20, needs: 'side', ramp: { good: 45, bad: 70 }, unit: 'angle',
        measure: { at: 'highest', of: 'leanSize' },
        cue: (v) => `Keep your chest up: torso tips to ${v}`,
      },
      base: anchored(10, 8, 28, 'Feet planted', (v) => `Keep your feet planted: they move ${v}`),
      lift: lifting(5, 'Drive time'),
      squeeze: hold(5, 'Controlled bottom', 0.12, () => 'Don’t bounce out of the bottom'),
      lowering: lowering(20),
    },
    live: [
      KNEE,
      { label: 'Hips vs knees', show: { length: 'hipBelowKnee' }, at: 'hip' },
      { label: 'Torso lean', show: { now: 'leanSize' }, judge: 'stability', at: TORSO },
      { label: 'Feet moved', show: 'anchor', judge: 'base', at: 'ankle' },
      { label: 'Hip height', show: 'travel' },
    ],
    gates: [{ ok: ({ middle }) => seenAnd(middle.leanSize, (v) => v <= 65), reason: 'Bent right over, not a squat' }, { ok: ({ turn, view }) => view !== 'side' || seenAnd(turn.footSplit, (v) => v < 65), reason: 'Feet split, more like a lunge' }],
    looks: [
      start('knee', 140, 180), turn('knee', 25, 130), moves('shoulderRise', -150, -30), moves('hipRise', -130, -50),
      start('handAboveShoulder', -100, 60), turn('leanSize', 0, 60), turn('footSplit', 0, 60, sideOnly),
    ],
    views: ['side', 'angled'],
    viewHint: 'Depth reads from any angle, but torso lean needs a side view.',
    checklist: ['Side view, whole body from head to feet', 'Goblet, front, back and bodyweight squats all work', 'Phone still, at about hip height'],
    blindSpot: 'Knees caving in needs a front view and isn’t scored yet. A rounded back can’t be detected.',
  },
  deadlift: {
    id: 'deadlift',
    name: 'Deadlift',
    group: 'Legs',
    follow: 'body',
    signal: { height: 'shoulder', from: 'ankle', rises: true },
    minRom: 40,
    ...TIMING,
    maxRepSeconds: 15,
    ...HIP_LIFT,
    mover: HAND,
    anchor: { joint: 'ankle', along: 'any' },
    guide: { joint: 'ankle', line: 'upright', label: 'Foot line' },
    phaseNames: ['Floor', 'Pull', 'Lockout', 'Lower'],
    criteria: {
      range: {
        label: 'Full lockout', weight: 30, needs: 'side', ramp: { good: 166, bad: 145 }, unit: 'angle',
        measure: { at: 'turn', of: 'hip', best: true },
        cue: (v) => `Finish tall: hips stop at ${v}`,
      },
      extension: {
        label: 'Knees straight at the top', weight: 10, ramp: { good: 163, bad: 140 }, unit: 'angle',
        measure: { at: 'turn', of: 'knee', best: true },
        cue: (v) => `Lock your knees at the top: they stop at ${v}`,
      },
      stability: {
        label: 'Bar close to the legs', weight: 20, needs: 'side', ramp: { good: 50, bad: 90 }, unit: 'length',
        measure: { at: 'highest', of: 'handFromFoot' },
        cue: (v) => `Keep the bar close: it drifts ${v} from your feet`,
      },
      base: anchored(10, 8, 28, 'Feet planted', (v) => `Keep your feet planted: they move ${v}`),
      lift: lifting(5, 'Pull time'),
      squeeze: hold(5, 'Hold the lockout', 0.2, () => 'Stand tall for a moment at the top'),
      lowering: lowering(20, 1, 0.35),
    },
    live: [
      HIP,
      KNEE,
      { label: 'Torso lean', show: { now: 'leanSize' }, at: TORSO },
      { label: 'Hand from foot line', show: { length: 'handFromFoot' }, judge: 'stability', at: 'mover' },
      { label: 'Bar height', show: 'travel' },
    ],
    gates: [
      { ok: ({ start }) => seenAnd(start.handAboveHip, (v) => v < -20), reason: 'Hands not down at the bar' },
    ],
    looks: [
      start('leanSize', 35, 95, { not: 'front', weight: 2 }), start('knee', 60, 138), start('elbow', 145, 180), start('handAboveShoulder', -190, -110, { weight: 2 }), turn('handAboveShoulder', -190, -95, { weight: 2 }),
      turn('hip', 148, 180), start('handAboveFoot', 5, 75), moves('shoulderRise', 40, 170), moves('handRise', 40, 170), moves('hipRise', 8, 80),
    ],
    views: ['side', 'angled'],
    viewHint: 'Film deadlifts from the side, just in front of the plates.',
    checklist: ['Side view, just in front of the plates', 'Head to feet in shot', 'Phone still, at about knee to hip height'],
    blindSpot: 'A skeleton has no spine, so a rounded back can’t be detected. Check that yourself on the replay.',
  },
  rdl: {
    id: 'rdl',
    name: 'Romanian Deadlift',
    group: 'Legs',
    follow: 'body',
    signal: { angle: 'hip', opens: false },
    lowersFirst: true,
    minRom: 35,
    ...TIMING,
    ...HIP_LIFT,
    mover: HAND,
    anchor: { joint: 'ankle', along: 'any' },
    guide: { joint: 'ankle', line: 'upright', label: 'Foot line' },
    phaseNames: ['Stand', 'Hinge', 'Stretch', 'Drive'],
    criteria: {
      range: {
        label: 'Deep hip hinge', weight: 30, needs: 'side', ramp: { good: 108, bad: 140 }, unit: 'angle',
        measure: { at: 'turn', of: 'hip' },
        cue: (v) => `Push your hips further back: hinge stops at ${v}`,
      },
      extension: lockout(10, 'hip', 163, 142, 'Stand tall at the top', (v) => `Finish tall: hips stop at ${v}`),
      stability: {
        label: 'Knees stay soft, not squatting', weight: 20, ramp: { good: 25, bad: 55 }, unit: 'angle',
        measure: { at: 'drift', of: 'knee' },
        cue: (v) => `Hinge, don’t squat: knees bend ${v}`,
      },
      swing: {
        label: 'Weight close to the legs', weight: 15, needs: 'side', ramp: { good: 50, bad: 90 }, unit: 'length',
        measure: { at: 'highest', of: 'handFromFoot' },
        cue: (v) => `Keep the weight close: it drifts ${v} from your feet`,
      },
      lift: lifting(5, 'Drive time'),
      lowering: lowering(20),
    },
    live: [
      HIP,
      { label: 'Knee vs start', show: { change: 'knee' }, judge: 'stability', at: 'knee' },
      { label: 'Torso lean', show: { now: 'leanSize' }, at: TORSO },
      { label: 'Hand from foot line', show: { length: 'handFromFoot' }, judge: 'swing', at: 'mover' },
      { label: 'Hand height', show: 'travel' },
    ],
    gates: [
      { ok: ({ turn }) => seenAnd(turn.leanSize, (v) => v > 35), reason: 'Torso stayed upright, not a hinge' },
      { ok: ({ turn }) => seenAnd(turn.knee, (v) => v > 105), reason: 'Knees bent like a squat or deadlift' },
    ],
    looks: [
      start('leanSize', 0, 30), turn('leanSize', 40, 100, sideOnly), start('knee', 145, 180), turn('knee', 130, 180, { weight: 1.5 }), start('elbow', 145, 180),
      start('handAboveShoulder', -190, -95), turn('handAboveShoulder', -190, -95), turn('handAboveFoot', 40, 140),
      moves('shoulderRise', -160, -30), moves('handRise', -140, -25), moves('hipRise', -30, 25),
    ],
    views: ['side'],
    viewHint: 'Film Romanian deadlifts from the side.',
    checklist: ['Side view, head to feet in shot', 'Barbell or dumbbells both work', 'Phone still, at about hip height'],
    blindSpot: 'A skeleton has no spine, so a rounded back can’t be detected. Check that yourself on the replay.',
  },
  lunge: {
    id: 'lunge',
    name: 'Lunge',
    group: 'Legs',
    follow: 'body',
    signal: { height: 'hip', from: 'ankle', rises: false },
    lowersFirst: true,
    minRom: 25,
    ...TIMING,
    ...KNEE_LIFT,
    mover: { part: 'hip', name: 'Hips' },
    anchor: { joint: 'hip', along: 'sideways' },
    guide: { joint: 'hip', line: 'upright', label: 'Hip line' },
    phaseNames: ['Stand', 'Down', 'Bottom', 'Drive'],
    criteria: {
      range: {
        label: 'Knees bent to about 90°', weight: 35, ramp: { good: 102, bad: 132 }, unit: 'angle',
        measure: { at: 'turn', of: 'knee' },
        cue: (v) => `Drop lower: knees only bend to ${v}`,
      },
      stability: {
        label: 'Torso upright', weight: 25, needs: 'side', ramp: { good: 20, bad: 45 }, unit: 'angle',
        measure: { at: 'highest', of: 'leanSize' },
        cue: (v) => `Stay upright: torso leans ${v}`,
      },
      lift: lifting(10, 'Drive time'),
      squeeze: hold(5, 'Balanced bottom', 0.12, () => 'Don’t bounce off the floor'),
      lowering: lowering(25, 1, 0.35),
    },
    live: [
      { ...KNEE, label: 'Knees, average' },
      { label: 'Torso lean', show: { now: 'leanSize' }, judge: 'stability', at: TORSO },
      { label: 'Hips forward', show: 'anchor', at: 'hip' },
      { label: 'Hip height', show: 'travel' },
    ],
    gates: [{ ok: ({ middle }) => seenAnd(middle.leanSize, (v) => v <= 50), reason: 'Bent over, not a lunge' }, { ok: ({ turn, view }) => view === 'front' || seenAnd(turn.footSplit, (v) => v > 50), reason: 'Feet together, more like a squat' }],
    looks: [
      turn('footSplit', 85, 230, { not: 'front', weight: 2 }), start('knee', 130, 180), turn('knee', 45, 122), moves('hipRise', -110, -22), moves('shoulderRise', -120, -22),
      turn('leanSize', 0, 40), start('handAboveShoulder', -130, 40),
    ],
    views: ['side'],
    viewHint: 'Film lunges from the side.',
    checklist: ['Side view, both feet always in shot', 'Forward, reverse and split squats all work', 'Phone still, at about hip height'],
  },
  thrust: {
    id: 'thrust',
    name: 'Hip Thrust',
    group: 'Legs',
    follow: 'body',
    signal: { angle: 'hip', opens: true },
    minRom: 25,
    ...TIMING,
    ...HIP_LIFT,
    mover: { part: 'hip', name: 'Hips' },
    anchor: { joint: 'ankle', along: 'any' },
    guide: { joint: 'knee', line: 'level', label: 'Knee height' },
    phaseNames: ['Bottom', 'Thrust', 'Squeeze', 'Lower'],
    criteria: {
      extension: {
        label: 'Hips drop at the bottom', weight: 10, ramp: { good: 130, bad: 155 }, unit: 'angle',
        measure: { at: 'start', of: 'hip', pick: 'closed' },
        cue: (v) => `Lower further: hips only bend to ${v}`,
      },
      range: {
        label: 'Hips fully open at the top', weight: 35, ramp: { good: 166, bad: 142 }, unit: 'angle',
        measure: { at: 'turn', of: 'hip', best: true },
        cue: (v) => `Drive your hips higher: they stop at ${v}`,
      },
      stability: {
        label: 'Shins vertical at the top', weight: 15, needs: 'side', ramp: { good: 15, bad: 38 }, unit: 'angle',
        measure: { at: 'turn', of: 'shin' },
        cue: (v) => `Move your feet so your shins are upright: they tilt ${v}`,
      },
      base: anchored(5, 8, 28, 'Feet planted', (v) => `Keep your feet planted: they move ${v}`),
      lift: lifting(5, 'Thrust time'),
      squeeze: hold(15, 'Squeeze at the top', 0.4, (v) => `Hold the top: only ${v} of squeeze`),
      lowering: lowering(15, 1, 0.35),
    },
    live: [
      HIP,
      KNEE,
      { label: 'Shin tilt', show: { now: 'shin' }, at: ['knee', 'ankle'] },
      { label: 'Feet moved', show: 'anchor', judge: 'base', at: 'ankle' },
      { label: 'Hip height', show: 'travel' },
    ],
    gates: [{ ok: ({ turn }) => seenAnd(turn.leanSize, (v) => v > 45), reason: 'Torso upright, not in a hip thrust' }],
    looks: [
      turn('leanSize', 48, 100), start('hip', 55, 135), turn('hip', 145, 180), turn('knee', 65, 125),
      moves('hipRise', 22, 90), moves('shoulderRise', -15, 25),
    ],
    views: ['side', 'angled'],
    viewHint: 'Film hip thrusts from the side.',
    checklist: ['Side view, shoulders to feet in shot', 'Glute bridges on the floor work too', 'Phone low, at about bench height'],
  },
  legextension: {
    id: 'legextension',
    name: 'Leg Extension',
    group: 'Legs',
    follow: 'sides',
    singleSided: 'leg',
    signal: { angle: 'knee', opens: true },
    minRom: 40,
    ...TIMING,
    ...KNEE_LIFT,
    mover: { part: 'ankle', name: 'Foot' },
    anchor: { joint: 'hip', along: 'any' },
    guide: { joint: 'knee', line: 'level', label: 'Knee height' },
    phaseNames: ['Bottom', 'Extend', 'Squeeze', 'Lower'],
    criteria: {
      extension: {
        label: 'Full bend at the bottom', weight: 10, ramp: { good: 105, bad: 130 }, unit: 'angle',
        measure: { at: 'start', of: 'knee', pick: 'closed' },
        cue: (v) => `Let the weight down further: knees only bend to ${v}`,
      },
      range: {
        label: 'Legs straight at the top', weight: 35, ramp: { good: 158, bad: 132 }, unit: 'angle',
        measure: { at: 'turn', of: 'knee', best: true },
        cue: (v) => `Extend fully: knees stop at ${v}`,
      },
      swing: torsoStill(15, 8, 25, 'Torso still'),
      base: anchored(10, 8, 25, 'Hips on the seat', (v) => `Stay in the seat: hips move ${v}`),
      lift: lifting(5, 'Extend time'),
      squeeze: hold(10, 'Squeeze at the top', 0.25, (v) => `Squeeze at the top: only ${v}`),
      lowering: lowering(15),
    },
    live: [
      KNEE,
      { label: 'Torso vs start', show: { change: 'lean' }, judge: 'swing', at: TORSO },
      { label: 'Hips moved', show: 'anchor', judge: 'base', at: 'hip' },
      { label: 'Foot lift', show: 'travel', at: 'mover' },
    ],
    gates: [
      { ok: ({ middle }) => seenAnd(middle.hip, (v) => v < 145), reason: 'Not seated' },
      { ok: ({ middle }) => seenAnd(middle.leanSize, (v) => v <= 50), reason: 'Not sitting upright' },
    ],
    looks: [
      start('leanSize', 0, 45, sideOnly), start('knee', 55, 118), turn('knee', 140, 180), start('hip', 60, 135),
      moves('footRise', 25, 140), moves('shoulderRise', -10, 10), moves('hipRise', -10, 10),
    ],
    views: ['side', 'angled'],
    viewHint: 'Film leg extensions from the side.',
    checklist: ['Side view, shoulder to foot in shot', 'The machine must not hide your knee', 'Phone still, at about knee height'],
  },
}

export const EXERCISE_IDS = Object.keys(EXERCISES) as ExerciseId[]
export const GROUPS: Group[] = ['Push', 'Pull', 'Legs']

/** Losing more than this share of a criterion's points is a fault. Losing PASS_SHARE or less is a pass. */
export const FAULT_SHARE = 0.4
export const PASS_SHARE = 0.15
/** Below this share of readable frames, scores are flagged. Below the second, withheld. */
export const TRACKING_WARN = 0.8
export const TRACKING_FAIL = 0.45
/** Sampling below this many frames per second makes phase timing unreliable. */
export const MIN_SAMPLE_RATE = 10
