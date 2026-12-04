/**
 * The only JS file allowed to contain literal hexes (see docs/01-BRAND-RULES.md).
 * Mirrors app/globals.css. Read by the hero shader and by any canvas code.
 */
export const tokens = {
  maroon: '#7A0019',
  maroonDeep: '#5B0013',
  maroonLight: '#900021',
  gold: '#FFCC33',
  goldDark: '#FFB71E',
  goldSoft: '#FFDE7A',
  page: '#FFFFFF',
  surfaceWarm: '#FBF5EC',
  /** alias for surfaceWarm */
  cream: '#FBF5EC',
  paper: '#FFFFFF',
  ink: '#1F1A17',
  inkSoft: '#5C534E',
  line: '#E8DCCB',
  rose: '#C6887F',
  stackYellow: '#FCB432',
  teal: '#2E9E91',
  pink: '#F0426B',
  boardBg: '#141011',
} as const;

export type TokenName = keyof typeof tokens;

/**
 * Chapter Notes email palette: the pen.dev `em-*` variables, light and dark.
 * scripts/newsletter/build.mjs reads this object (it parses the literal, so
 * keep it plain: string values, no spreads or references) and fills the
 * `{{em.name}}` (light or fixed) and `{{em.dark.name}}` placeholders in
 * emails/**. Email clients need solid colors (Outlook has no rgba), so the
 * design's translucent values are pre-blended onto the surface under them.
 */
export const emailTokens = {
  light: {
    page: '#F7F5F1',
    surface: '#FFFFFF',
    surfaceWarm: '#FBF6EA',
    hero: '#141011',
    code: '#1D1919',
    text: '#1B1718',
    muted: '#5C5450',
    accent: '#7A0019',
    band: '#7A0019',
    onBand: '#FFFFFF',
    onBandSoft: '#F3D9DE',
    gold: '#FFCC33',
    onGold: '#141011',
    tagMaroon: '#7A0019',
    onTagMaroon: '#FFFFFF',
    tagTeal: '#1F7A70',
    onTagTeal: '#FFFFFF',
    tagInk: '#1B1718',
    onTagInk: '#FFFFFF',
    divider: '#E8E1D6',
  },
  dark: {
    page: '#0F0D0D',
    surface: '#1C1819',
    surfaceWarm: '#221C17',
    hero: '#141011',
    code: '#231F1F',
    text: '#F2EDE6',
    muted: '#B5ACA5',
    accent: '#FF8FA3',
    band: '#7A0019',
    onBand: '#FFFFFF',
    onBandSoft: '#F3D9DE',
    gold: '#FFCC33',
    onGold: '#141011',
    tagMaroon: '#FF8FA3',
    onTagMaroon: '#141011',
    tagTeal: '#5FD4C4',
    onTagTeal: '#141011',
    tagInk: '#F2EDE6',
    onTagInk: '#141011',
    divider: '#332C2C',
  },
  /** The same in both modes: the masthead and band never change color. */
  fixed: {
    heroText: '#F7F5F1',
    /** #F7F5F1 at 80% on the hero */
    heroSoft: '#CAC7C4',
    /** #F7F5F1 at 14% on the hero (brand row rule) */
    heroRule: '#343031',
    /** #F7F5F1 at 12% on the hero (terminal border) */
    terminalBorder: '#302C2C',
    dotPink: '#F0426B',
    teal: '#2E9E91',
    /** #FFCC33 at 20% on the band (deadline chip) */
    chipFill: '#95291E',
    chipStroke: '#FFCC33',
  },
} as const;

/** Hex → [r, g, b] in 0..1, for GLSL uniforms. */
export function hexToRgb01(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
