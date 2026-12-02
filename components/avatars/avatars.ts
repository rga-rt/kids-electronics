import type { AvatarId } from '../../lib/storage'
import { localized } from '../../lib/locale'

export type { AvatarId }
export type Reaction = 'idle' | 'cheer' | 'curious' | 'oops' | 'wave'

export const AVATAR_IDS: AvatarId[] = ['chispa', 'lumi', 'volti', 'robi', 'ajo', 'zum']

export interface AvatarInfo {
  id: AvatarId
  color: string
  name: { es: string; en: string }
  what: { es: string; en: string }
}

// Localized content (names and one-line descriptions), not UI strings.
export const AVATARS: Record<AvatarId, AvatarInfo> = {
  chispa: { id: 'chispa', color: '#FFE14D', name: { es: 'Chispa', en: 'Chispa' }, what: { es: 'una chispa de electricidad', en: 'a spark of electricity' } },
  lumi: { id: 'lumi', color: '#FF4FD8', name: { es: 'Lumi', en: 'Lumi' }, what: { es: 'un LED muy curioso', en: 'a very curious LED' } },
  volti: { id: 'volti', color: '#B6FF3B', name: { es: 'Volti', en: 'Volti' }, what: { es: 'una pila con mucha energía', en: 'a battery full of energy' } },
  robi: { id: 'robi', color: '#3EE6FF', name: { es: 'Robi', en: 'Robi' }, what: { es: 'un robot que todo lo prueba', en: 'a robot that tries everything' } },
  ajo: { id: 'ajo', color: '#B89CFF', name: { es: 'Ajo', en: 'Ajo' }, what: { es: 'un ajolote que brilla', en: 'a glowing axolotl' } },
  zum: { id: 'zum', color: '#5CFFC0', name: { es: 'Zum', en: 'Zum' }, what: { es: 'un colibrí rápido como la corriente', en: 'a hummingbird as quick as a current' } },
}

export const avatarName = (id: AvatarId, locale: string) => localized(AVATARS[id].name, locale)
export const avatarWhat = (id: AvatarId, locale: string) => localized(AVATARS[id].what, locale)

const NIGHT = '#17164A'

/** Shared glow filters; ids are made unique per instance with `u`. */
export const avatarDefs = (u: string) => `<defs>
  <filter id="ng-${u}" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  <filter id="halo-${u}" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="8"/></filter>
</defs>`

const eyes = (x1: number, x2: number, y: number, r = 6) => `<g class="eyes">
  <circle cx="${x1}" cy="${y}" r="${r}" fill="#fff"/><circle cx="${x2}" cy="${y}" r="${r}" fill="#fff"/>
  <circle cx="${x1 + 1.5}" cy="${y + 1}" r="${r * 0.55}" fill="${NIGHT}"/><circle cx="${x2 + 1.5}" cy="${y + 1}" r="${r * 0.55}" fill="${NIGHT}"/>
  <circle cx="${x1 + 3}" cy="${y - 1.5}" r="${r * 0.2}" fill="#fff"/><circle cx="${x2 + 3}" cy="${y - 1.5}" r="${r * 0.2}" fill="#fff"/></g>`
const smile = (x: number, y: number, w = 10) =>
  `<path class="mouth" d="M${x - w} ${y} Q${x} ${y + w * 0.9} ${x + w} ${y}" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/>`
const shine = (x: number, y: number, w: number, h: number) =>
  `<rect class="shine" x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="#fff" opacity=".4"/>`

type Art = (c: string, u: string) => string

const ARTS: Record<AvatarId, Art> = {
  chispa: (c, u) => `<circle cx="60" cy="62" r="34" fill="${c}" opacity=".35" filter="url(#halo-${u})"/>
    <g class="body">
    <path d="M60 10 Q67 48 106 60 Q67 72 60 112 Q53 72 14 60 Q53 48 60 10Z" fill="${c}" fill-opacity=".45" stroke="${c}" stroke-width="4" stroke-linejoin="round" filter="url(#ng-${u})"/>
    <g class="acc sparks"><circle class="twinkle" cx="96" cy="26" r="4" fill="${c}"/><circle class="twinkle" cx="24" cy="96" r="3" fill="${c}" style="animation-delay:-.7s"/></g>
    ${eyes(51, 69, 58, 6)}${smile(60, 70, 7)}</g>`,
  lumi: (c, u) => `<circle cx="60" cy="56" r="40" fill="${c}" opacity=".35" filter="url(#halo-${u})"/>
    <g class="body">
    <g class="acc legs"><line x1="48" y1="90" x2="48" y2="110" stroke="#fff" stroke-width="5" stroke-linecap="round"/>
    <path d="M72 90 L72 104 L78 110" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></g>
    <path d="M32 66 A28 28 0 1 1 88 66 L88 90 Q88 94 84 94 L36 94 Q32 94 32 90 Z" fill="${c}" fill-opacity=".5" stroke="${c}" stroke-width="4" filter="url(#ng-${u})"/>
    ${shine(40, 36, 14, 8)}
    ${eyes(50, 70, 62, 6.5)}<g class="acc cheeks"><circle cx="42" cy="76" r="4" fill="#fff" opacity=".35"/><circle cx="78" cy="76" r="4" fill="#fff" opacity=".35"/></g>${smile(60, 76, 6)}</g>`,
  volti: (c, u) => `<circle cx="60" cy="62" r="38" fill="${c}" opacity=".3" filter="url(#halo-${u})"/>
    <g class="body">
    <rect class="acc cap" x="50" y="14" width="20" height="10" rx="4" fill="${c}" fill-opacity=".6" stroke="${c}" stroke-width="3"/>
    <rect x="34" y="22" width="52" height="86" rx="18" fill="${c}" fill-opacity=".42" stroke="${c}" stroke-width="4" filter="url(#ng-${u})"/>
    ${shine(42, 30, 36, 8)}
    ${eyes(50, 70, 52, 6)}${smile(60, 63, 7)}
    <path class="acc plus" d="M60 78 v16 M52 86 h16" stroke="#fff" stroke-width="4.5" stroke-linecap="round"/>
    <g class="acc arms"><path d="M34 70 Q20 64 22 52" fill="none" stroke="${c}" stroke-width="5" stroke-linecap="round"/>
    <path d="M86 70 Q100 64 98 52" fill="none" stroke="${c}" stroke-width="5" stroke-linecap="round"/></g></g>`,
  robi: (c, u) => `<circle cx="60" cy="64" r="38" fill="${c}" opacity=".3" filter="url(#halo-${u})"/>
    <g class="body">
    <g class="acc antenna"><line x1="60" y1="30" x2="60" y2="16" stroke="${c}" stroke-width="4" stroke-linecap="round"/>
    <circle class="twinkle" cx="60" cy="12" r="6" fill="#FFE14D" filter="url(#ng-${u})"/></g>
    <rect x="22" y="30" width="76" height="66" rx="22" fill="${c}" fill-opacity=".4" stroke="${c}" stroke-width="4" filter="url(#ng-${u})"/>
    <rect x="32" y="42" width="56" height="34" rx="14" fill="${NIGHT}" stroke="${c}" stroke-width="2"/>
    <g class="eyes"><rect x="42" y="50" width="11" height="14" rx="5" fill="${c}"/><rect x="67" y="50" width="11" height="14" rx="5" fill="${c}"/></g>
    <path class="mouth" d="M44 86 q4 -5 8 0 t8 0 t8 0 t8 0" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/>
    <g class="acc bolts"><circle cx="16" cy="62" r="6" fill="${c}" fill-opacity=".6" stroke="${c}" stroke-width="3"/><circle cx="104" cy="62" r="6" fill="${c}" fill-opacity=".6" stroke="${c}" stroke-width="3"/></g>
    ${shine(32, 34, 24, 6)}</g>`,
  ajo: (c, u) => {
    const gills = [-1, 1]
      .map((s) =>
        [-16, 0, 16]
          .map((dy, i) => {
            const x0 = 60 + s * 36, y0 = 58 + dy * 0.6, x1 = 60 + s * (52 + (i === 1 ? 6 : 0)), y1 = 58 + dy * 1.4
            return `<path d="M${x0} ${y0} Q${(x0 + x1) / 2} ${y1 - 6} ${x1} ${y1}" fill="none" stroke="#FF4FD8" stroke-width="5" stroke-linecap="round" filter="url(#ng-${u})"/>
              <circle class="twinkle" cx="${x1}" cy="${y1}" r="4" fill="#FF4FD8" style="animation-delay:-${i * 0.4}s"/>`
          })
          .join(''),
      )
      .join('')
    return `<circle cx="60" cy="64" r="38" fill="#FF4FD8" opacity=".25" filter="url(#halo-${u})"/>
    <g class="body">
    <g class="acc gills">${gills}</g>
    <ellipse cx="60" cy="66" rx="40" ry="32" fill="${c}" fill-opacity=".45" stroke="${c}" stroke-width="4" filter="url(#ng-${u})"/>
    ${shine(38, 40, 26, 7)}
    ${eyes(42, 78, 62, 5.5)}
    <path class="mouth" d="M48 76 Q60 86 72 76" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/>
    <g class="acc cheeks"><circle cx="34" cy="76" r="4" fill="#FF4FD8" opacity=".55"/><circle cx="86" cy="76" r="4" fill="#FF4FD8" opacity=".55"/></g></g>`
  },
  zum: (c, u) => `<circle cx="56" cy="64" r="36" fill="${c}" opacity=".3" filter="url(#halo-${u})"/>
    <g class="body">
    <path class="acc tail" d="M30 80 L12 96 L28 92 L22 106 L38 88" fill="${c}" fill-opacity=".45" stroke="${c}" stroke-width="3" stroke-linejoin="round"/>
    <circle cx="54" cy="66" r="30" fill="${c}" fill-opacity=".42" stroke="${c}" stroke-width="4" filter="url(#ng-${u})"/>
    <path class="acc wing" d="M48 56 Q36 22 70 28 Q66 48 54 60 Z" fill="${c}" fill-opacity=".5" stroke="${c}" stroke-width="3" stroke-linejoin="round" filter="url(#ng-${u})"/>
    <path class="acc beak" d="M80 58 L112 50 L82 66 Z" fill="#FFE14D" stroke="#FFE14D" stroke-width="2" stroke-linejoin="round"/>
    <path class="mouth" d="M40 80 Q54 92 70 82" fill="none" stroke="#FF4FD8" stroke-width="5" stroke-linecap="round" opacity=".8"/>
    <g class="eyes"><circle cx="68" cy="60" r="7" fill="#fff"/><circle cx="70" cy="61" r="4" fill="${NIGHT}"/><circle cx="72" cy="58.5" r="1.4" fill="#fff"/></g>
    ${shine(38, 46, 14, 6)}</g>`,
}

/** Inner SVG markup for an avatar (viewBox 0 0 120 120). `uid` keeps filter ids unique per instance. */
export function avatarMarkup(id: AvatarId, uid: string): string {
  return avatarDefs(uid) + ARTS[id](AVATARS[id].color, uid)
}
