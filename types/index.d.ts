export type Mood = 'idle' | 'think' | 'talk'
/** `count` : lettres reçues en tout ; `tail` : les dernières d'entre elles. */
export type Face = { mood: Mood; count: number; tail: string }

declare module 'claude-code' {
  interface PluginState {
    'portrait-retro': { face: Shaped<Face>; isHidden: boolean }
  }
}
