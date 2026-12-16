// The 16-color PICO-8 palette. Every flat color in the scene comes from here.
export const PICO = {
  black: '#000000',
  darkBlue: '#1D2B53',
  darkPurple: '#7E2553',
  darkGreen: '#008751',
  brown: '#AB5236',
  darkGrey: '#5F574F',
  lightGrey: '#C2C3C7',
  white: '#FFF1E8',
  red: '#FF004D',
  orange: '#FFA300',
  yellow: '#FFEC27',
  green: '#00E436',
  blue: '#29ADFF',
  indigo: '#83769C',
  pink: '#FF77A8',
  peach: '#FFCCAA',
} as const;

export type PicoColor = (typeof PICO)[keyof typeof PICO];
