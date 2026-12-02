# Chispa ⚡

[![CI](https://github.com/rga-rt/kids-electronics/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/rga-rt/kids-electronics/actions/workflows/ci.yml)
![Nuxt 3](https://img.shields.io/badge/Nuxt-3-00DC82?logo=nuxtdotjs&logoColor=white)
![Vue 3](https://img.shields.io/badge/Vue-3-4FC08D?logo=vuedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS v4](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?logo=tailwindcss&logoColor=white)
![PWA: offline](https://img.shields.io/badge/PWA-works_offline-5A0FC8?logo=pwa&logoColor=white)
![Languages: es · en](https://img.shields.io/badge/idiomas-español_·_English-FFE14D)
![Ages 8–14](https://img.shields.io/badge/ages-8–14-FF4FD8)
![Privacy: profiles stay on the device](https://img.shields.io/badge/privacy-profiles_stay_on_the_device-B6FF3B)

**Chispa** is a free web app where kids aged 8–14 learn electronics by building circuits on a virtual workbench. They drag parts onto the canvas, wire them up, and the circuit **behaves like a real one**: lamps and LEDs glow with the current, switches and buttons control them, and parts "pop" (safely!) when misused.

It is Spanish-first (neutral Latin American Spanish) with English, touch-first, and works fully offline after the first visit — made for the family phones, cheap tablets and school Chromebooks kids actually have.

## Release 0 — what's in it

- **Real circuit simulation** — a pure-TypeScript engine (nodal analysis, Norton-model batteries, Newton-Raphson LEDs) running in a Web Worker, validated against [ngspice](https://ngspice.sourceforge.io/) for every World 1 circuit.
- **Touch-first workbench** — drag from the tray, wire terminal to terminal, pinch/pan, undo/redo, keyboard support, component cards in kid language.
- **Safe breaking** — overloaded parts flicker, pop with a puff, and can be repaired; a shorted battery gets "hot" instead of crashing anything.
- **World 1: El circuito** — five short projects (guided build → challenge → stars), with hints, celebrations and a world map. Nothing is locked.
- **Local profiles** — "¿Quién va a jugar?": name, age and one of six avatars, stored only in the browser (IndexedDB, with an in-memory fallback).
- **Offline PWA** — installable; every asset is precached.
- **Accessible motion** — `prefers-reduced-motion` swaps movement for fades; synthesized sounds with a per-profile mute.

## Getting started

Requires **Node 24**.

```bash
npm ci
npm run dev        # http://localhost:3000
```

A dev-only playground lives at `/dev/workbench` (never shipped in production builds).

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Dev server |
| `npm run generate` | Static production build to `.output/public` |
| `npm test` | Unit + component tests (Vitest) |
| `npm run test:e2e` | End-to-end tests (Playwright): `dev`, `offline` and `perf` projects |
| `npx vue-tsc --noEmit` | Type check |
| `npm run ref:ngspice` | Regenerate engine reference values with ngspice (dev tool only) |
| `npm run check:precache` | Verify the service worker precaches fonts, the worker, icons and every route |
| `npm run icons` | Regenerate PWA icons from the Chispa avatar |

First e2e run: `npx playwright install chromium`.

## Project structure

```
engine/        Pure-TS circuit engine (no Vue/Nuxt): solve, LED model, health/pop, worker
lib/           Circuit document & geometry, goal checks, storage, sound, analytics
stores/        Pinia stores: workbench (circuit + undo) and profiles
composables/   Simulation bridge, gestures, project player, motion, updates
components/    Workbench, avatars, map, player, celebrations
content/       Component cards and World 1 projects (es/en), zod schemas
pages/         Picker (/), onboarding, map, project player
locales/       UI strings (es, en)
tests/         engine · unit · components · e2e (+ ngspice reference JSON)
```

## Conventions

- **Spanish first.** All user-facing text lives in `locales/` or `content/` — never hard-coded in components. Spanish is written directly (not translated); English is written separately.
- **No Nuxt auto-imports.** Every file imports what it uses (Vue from `vue`, Nuxt helpers from `#imports`, components by path). A test enforces it.
- **Tailwind CSS v4** with the palette as theme tokens in `assets/css/main.css`.
- **Motion** animates only `transform` and `opacity`; touch targets are at least 44 × 44 px.
- **The engine never touches the reference values** — if an ngspice comparison fails, fix the engine.

## Deploying

Any static host works. On **Netlify**:

- Build command: `npm run generate`
- Publish directory: `.output/public`
- Environment: `NODE_VERSION=24`

`public/_redirects` handles deep links; project routes are prerendered.

## Privacy & analytics

Profiles, progress and circuits stay on the device. There are no accounts and no backend.

Optional visit counting uses **Google Analytics 4, page views only**: GA's first-party analytics cookie (`_ga`) is allowed so visits show up in reports, while every advertising signal (ad storage, ad user data, ad personalization, Google signals) is denied. Only the route path and a fixed title are sent — never names, ages, avatars or progress. It is **off by default**; enable it by setting `NUXT_PUBLIC_GA_ID=G-XXXXXXXXXX` at build time. It never loads in dev or while offline.

## Roadmap

Release 0 is the first slice, headed for a play-test with real kids. Next up: backup codes, a free sandbox, more components (potentiometer, buzzer, motor, light sensor, transistor), Worlds 2–3, then timers (555), logic gates and block coding.
