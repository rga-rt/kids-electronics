// Every world in path order, and lookups across them (each world's last project leads on to the next world's first).
import type { Project } from './schema'
import type { ProjectProgress } from '../lib/storage'
import { WORLD_1 } from './world-1'
import { WORLD_2 } from './world-2'
import { WORLD_3 } from './world-3'
import { WORLD_4 } from './world-4'

/** A world as the map shows it: its header (i18n key), the colour it glows in and its projects in path order. */
export interface World {
  title: string
  /** Static class names, so Tailwind sees them. */
  tone: { wire: string; header: string }
  /** What the bench offers in this world's projects: the multimeter, and part values shown whatever the profile says. */
  tools: { meter: boolean; units: boolean }
  projects: Project[]
}

export const WORLDS: World[] = [
  { title: 'map.title', tone: { wire: 'var(--cyan)', header: 'border-cyan text-cyan' }, tools: { meter: false, units: false }, projects: WORLD_1 },
  { title: 'map.world2', tone: { wire: 'var(--magenta)', header: 'border-magenta text-magenta' }, tools: { meter: false, units: false }, projects: WORLD_2 },
  { title: 'map.world3', tone: { wire: 'var(--lime)', header: 'border-lime text-lime' }, tools: { meter: true, units: true }, projects: WORLD_3 },
  { title: 'map.world4', tone: { wire: 'var(--amber)', header: 'border-amber text-amber' }, tools: { meter: true, units: true }, projects: WORLD_4 },
]

/** Every project, world by world, in path order. */
export const ALL_PROJECTS: Project[] = WORLDS.flatMap((w) => w.projects)

export const findProject = (id: string): Project | undefined => ALL_PROJECTS.find((p) => p.id === id)

/** The world a project belongs to (`world` counts from 1). */
export const worldOf = (p: Project): World | undefined => WORLDS[p.world - 1]

/** The project after `id` in path order; undefined after the last one or for an unknown id. */
export function nextProject(id: string): Project | undefined {
  const i = ALL_PROJECTS.findIndex((p) => p.id === id)
  return i < 0 ? undefined : ALL_PROJECTS[i + 1]
}

/** The ids of World 1's projects. */
export const WORLD_1_IDS: ReadonlySet<string> = new Set(WORLDS[0]!.projects.map((p) => p.id))

/** The project the map points at: the first in path order under 2 stars; World 1 does not count when the kid skipped it. `null` when none is left. */
export function recommendedProject(progress: Record<string, ProjectProgress>, skipWorld1: boolean): string | null {
  return ALL_PROJECTS.find((p) => !(skipWorld1 && WORLD_1_IDS.has(p.id)) && (progress[p.id]?.stars ?? 0) < 2)?.id ?? null
}
