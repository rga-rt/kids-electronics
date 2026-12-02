// Shared content types and their runtime schemas.
import { z } from 'zod'
import type { PlaceableKind, TrayItem } from '../lib/circuit/doc'
import { BATTERY_VOLTAGES, type PartParams } from '../engine/types'
import { LIGHT_KINDS, type LightKind } from '../engine/derive'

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
 * - hasPart: at least `count` (default 1) parts of `kind` on the workbench, popped ones included.
 * - lit: at least `count` (default 1) unpopped parts of `kind` glow with brightness in [min, max]
 *   (defaults 0.05 and 1).
 * - popped: some part of `kind` has popped.
 * - controls: with every `control` forced closed, at least `count` (default 1) of `kind` are lit;
 *   with every `control` forced open, none are. The doc and the store are never touched.
 * - reversed: an unpopped LED is reverse-biased by more than 0.5 V inside a closed loop.
 * - allOf: every sub-check passes.
 */
export type Check =
  | { type: 'hasPart'; kind: PlaceableKind; count?: number }
  | { type: 'lit'; kind: LightKind; count?: number; min?: number; max?: number }
  | { type: 'popped'; kind: LightKind }
  | { type: 'controls'; control: 'switch' | 'button'; kind: LightKind; count?: number }
  | { type: 'reversed'; kind: 'led' }
  | { type: 'allOf'; checks: Check[] }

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
export const LocalizedSchema: z.ZodType<Localized> = z.object({ es: nonEmpty, en: nonEmpty }).strict()

const PlaceableKindSchema = z.enum(['battery', 'resistor', 'led', 'lamp', 'switch', 'button'])
const LightKindSchema = z.enum(LIGHT_KINDS)
const ControlKindSchema = z.enum(['switch', 'button'])
const count = z.number().int().positive().optional()
const level = z.number().min(0).max(1).optional()

const PartParamsSchema: z.ZodType<PartParams> = z
  .object({
    voltage: z.literal(BATTERY_VOLTAGES).optional(),
    ohms: z.number().positive().optional(),
    color: z.enum(['red', 'yellow', 'green', 'blue']).optional(),
    closed: z.boolean().optional(),
  })
  .strict()

const TrayItemSchema: z.ZodType<TrayItem> = z.object({ kind: PlaceableKindSchema, params: PartParamsSchema.optional() }).strict()

export const CheckSchema: z.ZodType<Check> = z.lazy(() =>
  z.union([
    z.object({ type: z.literal('hasPart'), kind: PlaceableKindSchema, count }).strict(),
    z.object({ type: z.literal('lit'), kind: LightKindSchema, count, min: level, max: level }).strict(),
    z.object({ type: z.literal('popped'), kind: LightKindSchema }).strict(),
    z.object({ type: z.literal('controls'), control: ControlKindSchema, kind: LightKindSchema, count }).strict(),
    z.object({ type: z.literal('reversed'), kind: z.literal('led') }).strict(),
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
