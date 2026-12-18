// Shared content types and their runtime schemas.
import { z } from 'zod'
import type { PlaceableKind, TrayItem } from '../lib/circuit/doc'
import { BATTERY_VOLTAGES, type PartParams } from '../engine/types'
import { OUTPUT_KINDS, type OutputKind } from '../engine/derive'
import { CAP_FARADS, KNOB_OHMS } from '../engine/models'

/**
 * Text in both languages. Spanish is written first, directly in neutral Latin American
 * Spanish; English is written separately (never a translation of the Spanish).
 *
 * Placeholder convention: `{name}` stands for the kid's name. It is used in praise and
 * hints only, and the project player (Task 15) interpolates it. No other placeholders exist.
 */
export type Localized = { es: string; en: string }

/**
 * A goal stated as circuit behavior or topology, never pixel placement. See lib/checks.ts.
 * `kind` in lit, popped, controls and knobControls is an output: a lamp or LED glows, a buzzer sounds, a motor
 * spins. Its level (0..1) is the "brightness"; 0.05 or more counts as on. The doc and the store are never touched.
 * - hasPart: at least `count` (default 1) parts of `kind` on the workbench, popped ones included.
 * - lit: at least `count` (default 1) unpopped parts of `kind` are on with a level in [min, max]
 *   (defaults 0.05 and 1).
 * - popped: some part of `kind` has popped.
 * - controls: with every `control` forced closed, at least `count` (default 1) of `kind` reach level `min`
 *   (default 0.05, "on"); with every `control` forced open, none are on.
 * - responds: a sensor drives `kind`: with the sensor forced "on" (`to`: light, dark, magnetAway or touch), at
 *   least `count` (default 1) of `kind` are on, and with it forced the other way none are.
 * - knobControls: with every knob at 0.05 and then at 0.95, at least `count` (default 1) parts of `kind` change
 *   level by `spread` (default 0.5) or more, and are on at one of the two.
 * - launched: some motor has enough volts (7 V or more, either way round) to launch its propeller.
 * - spins: at least `count` (default 1) motors turn in `direction`: V(+) − V(−) above 1 V (forward) or below −1 V.
 * - reversed: an unpopped LED is reverse-biased by more than 0.5 V inside a closed loop.
 * - measured: the kid has read `quantity` (volts or amps) with the multimeter, and the absolute value was in [min, max].
 * - blinks: judged only on what the circuit does by itself after the child's last change (any change restarts it).
 *   An unpopped output of `kind` completes at least 3 full on/off/on cycles (on above 0.15, off below 0.05) and the
 *   rate over the last three cycles, in Hz, lies in [min, max] (no bound when omitted). The first, shorter cycle of an astable is not counted.
 * - holds: the output of `kind` is on at the last change (or turns on within 50 ms) and then turns off by itself
 *   between `min` and `max` simulated seconds after it. Only the first on-episode counts.
 * - sequence: at least `min` unpopped outputs of `kind` each become the only lit one (all others off) at least twice, by themselves.
 * - allOf: every sub-check passes.
 */
export type Check =
  | { type: 'hasPart'; kind: PlaceableKind; count?: number }
  | { type: 'lit'; kind: OutputKind; count?: number; min?: number; max?: number }
  | { type: 'popped'; kind: OutputKind }
  | { type: 'controls'; control: 'switch' | 'button'; kind: OutputKind; count?: number; min?: number }
  | { type: 'responds'; to: 'light' | 'dark' | 'magnetAway' | 'touch'; kind: OutputKind; count?: number }
  | { type: 'knobControls'; kind: OutputKind; count?: number; spread?: number }
  | { type: 'launched' }
  | { type: 'spins'; direction: 'forward' | 'backward'; count?: number }
  | { type: 'reversed'; kind: 'led' }
  | { type: 'measured'; quantity: 'volts' | 'amps'; min: number; max: number }
  | { type: 'blinks'; kind: OutputKind; min?: number; max?: number }
  | { type: 'holds'; kind: OutputKind; min: number; max: number }
  | { type: 'sequence'; kind: OutputKind; min: number }
  | { type: 'allOf'; checks: Check[] }

/** The checks that need simulated time: lib/timeChecks.ts watches them. */
export type TimeCheck = Extract<Check, { type: 'blinks' | 'holds' | 'sequence' }>

export interface GuidedStep { text: Localized; check: Check; highlight?: PlaceableKind }

export interface Project {
  id: string
  world: number
  order: number
  title: Localized
  intro: Localized
  tray: TrayItem[]
  guided: GuidedStep[]
  challenge: { goal: Localized; tray: TrayItem[]; check: Check; hints: [Localized, Localized, Localized] }
  learned: Localized
}

const nonEmpty = z.string().refine((s) => s.trim().length > 0, 'must not be empty')
const LocalizedSchema: z.ZodType<Localized> = z.object({ es: nonEmpty, en: nonEmpty }).strict()

const PlaceableKindSchema = z.enum(['battery', 'resistor', 'led', 'lamp', 'switch', 'button', 'knob', 'buzzer', 'motor', 'transistor', 'ldr', 'touch', 'reed', 'magnet', 'capacitor', 'timer555', 'counter4017'])
const OutputKindSchema = z.enum(OUTPUT_KINDS)
const ControlKindSchema = z.enum(['switch', 'button'])
const count = z.number().int().positive().optional()
const level = z.number().min(0).max(1).optional()

const PartParamsSchema: z.ZodType<PartParams> = z
  .object({
    voltage: z.literal(BATTERY_VOLTAGES).optional(),
    ohms: z.number().positive().optional(),
    color: z.enum(['red', 'yellow', 'green', 'blue']).optional(),
    closed: z.boolean().optional(),
    position: z.number().min(0).max(1).optional(),
    light: z.number().min(0).max(1).optional(),
    farads: z.number().positive().optional(),
  })
  .strict()

// A knob without its total resistance is an open circuit: a tray knob always says which one it is.
const TrayItemSchema: z.ZodType<TrayItem> = z
  .object({ kind: PlaceableKindSchema, params: PartParamsSchema.optional() })
  .strict()
  .refine((it) => it.kind !== 'knob' || (KNOB_OHMS as readonly number[]).includes(it.params?.ohms ?? Number.NaN), {
    message: `a knob needs ohms: ${KNOB_OHMS.join(' or ')}`,
  })
  // A capacitor's size is one the part offers (a kid picks among them), never an arbitrary number.
  .refine((it) => it.kind !== 'capacitor' || it.params?.farads === undefined || (CAP_FARADS as readonly number[]).includes(it.params.farads), {
    message: `a capacitor's farads: ${CAP_FARADS.join(' or ')}`,
  })

export const CheckSchema: z.ZodType<Check> = z.lazy(() =>
  z.union([
    z.object({ type: z.literal('hasPart'), kind: PlaceableKindSchema, count }).strict(),
    z.object({ type: z.literal('lit'), kind: OutputKindSchema, count, min: level, max: level }).strict(),
    z.object({ type: z.literal('popped'), kind: OutputKindSchema }).strict(),
    z.object({ type: z.literal('controls'), control: ControlKindSchema, kind: OutputKindSchema, count, min: level }).strict(),
    z.object({ type: z.literal('responds'), to: z.enum(['light', 'dark', 'magnetAway', 'touch']), kind: OutputKindSchema, count }).strict(),
    z.object({ type: z.literal('knobControls'), kind: OutputKindSchema, count, spread: z.number().positive().max(1).optional() }).strict(),
    z.object({ type: z.literal('launched') }).strict(),
    z.object({ type: z.literal('spins'), direction: z.enum(['forward', 'backward']), count }).strict(),
    z.object({ type: z.literal('reversed'), kind: z.literal('led') }).strict(),
    z.object({ type: z.literal('measured'), quantity: z.enum(['volts', 'amps']), min: z.number().min(0), max: z.number().min(0) }).strict()
      .refine((c) => c.min <= c.max, 'min must not exceed max'),
    z.object({ type: z.literal('blinks'), kind: OutputKindSchema, min: z.number().positive().optional(), max: z.number().positive().optional() }).strict()
      .refine((c) => c.min === undefined || c.max === undefined || c.min <= c.max, 'min must not exceed max'),
    z.object({ type: z.literal('holds'), kind: OutputKindSchema, min: z.number().positive(), max: z.number().positive() }).strict()
      .refine((c) => c.min <= c.max, 'min must not exceed max'),
    z.object({ type: z.literal('sequence'), kind: OutputKindSchema, min: z.number().int().positive() }).strict(),
    z.object({ type: z.literal('allOf'), checks: z.array(CheckSchema).min(1) }).strict(),
  ]),
)

const GuidedStepSchema: z.ZodType<GuidedStep> = z
  .object({ text: LocalizedSchema, check: CheckSchema, highlight: PlaceableKindSchema.optional() })
  .strict()

export const ProjectSchema: z.ZodType<Project> = z
  .object({
    id: z.string().regex(/^w\d+-p\d+$/),
    world: z.number().int().positive(),
    order: z.number().int().positive(),
    title: LocalizedSchema,
    intro: LocalizedSchema,
    tray: z.array(TrayItemSchema).min(1),
    guided: z.array(GuidedStepSchema).min(1),
    challenge: z
      .object({
        goal: LocalizedSchema,
        tray: z.array(TrayItemSchema).min(1),
        check: CheckSchema,
        hints: z.tuple([LocalizedSchema, LocalizedSchema, LocalizedSchema]),
      })
      .strict(),
    learned: LocalizedSchema,
  })
  .strict()
