import { describe, it, expect } from 'vitest'
import { ALL_PROJECTS, WORLDS, recommendedProject } from '../../content/worlds'
import type { ProjectProgress } from '../../lib/storage'

const done = (stars: 0 | 1 | 2 | 3): ProjectProgress => ({ stars, completedAt: 1, hintsUsed: 0 })
const world1 = WORLDS[0]!.projects.map((p) => p.id)
const rest = WORLDS.slice(1).flatMap((w) => w.projects.map((p) => p.id))
const all = (ids: string[], stars: 0 | 1 | 2 | 3) => Object.fromEntries(ids.map((id) => [id, done(stars)]))

describe('recommendedProject', () => {
  it('starts at the first World 1 project', () => {
    expect(recommendedProject({}, false)).toBe(world1[0])
  })
  it('skipping goes to the first World 2 project', () => {
    expect(recommendedProject({}, true)).toBe(WORLDS[1]!.projects[0]!.id)
  })
  it('returns null when everything past World 1 has 2 stars and World 1 is skipped', () => {
    expect(recommendedProject(all(rest, 2), true)).toBeNull()
  })
  it('ignores World 1 stars when skipping', () => {
    expect(recommendedProject(all(world1.slice(0, 2), 3), true)).toBe(WORLDS[1]!.projects[0]!.id)
  })
  it('without skipping, is the first project with fewer than 2 stars', () => {
    const progress = { ...all(world1.slice(0, 2), 2), [world1[2]!]: done(1) }
    expect(recommendedProject(progress, false)).toBe(world1[2])
    expect(recommendedProject(all(ALL_PROJECTS.map((p) => p.id), 2), false)).toBeNull()
  })
})
