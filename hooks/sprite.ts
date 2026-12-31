// Le portrait : une moitié gauche en caractères, reflétée, puis des retouches.
export type Mouth = 'closed' | 'small' | 'wide' | 'round'
export type Eyes = 'open' | 'shut' | 'up'
export type Pose = { mouth: Mouth; eyes: Eyes; dots: number }
export type Run = { x: number; y: number; width: number; color: string }

export const SIZE = 36
export const BACKDROP = '#1b2350'
export const REST: Pose = { mouth: 'closed', eyes: 'open', dots: 0 }

const PALETTE: Record<string, string> = {
  F: '#e8c35a', f: '#8a6424',
  K: '#14122b', B: '#3f5bd0', b: '#2b3b95', L: '#7d9bf5',
  G: '#f4cf57', g: '#b9832f',
  S: '#f2bd92', s: '#cf8a68', R: '#e59a80',
  W: '#f4f3fb', w: '#b9bddb',
  P: '#1d2b6b', M: '#5a1626', T: '#d9606b',
}

const HALF = [
  '...............K',
  '..............KB',
  '.............KBL',
  '.............KBB',
  '............KBLB',
  '...........KbBBB',
  '...........KbBBB',
  '..........KbBBBB',
  '.........KbbBBBB',
  '.........KgGGGGG',
  '..KKKKKKKKggGGGG',
  '.KLLLBBBBBBBBBBB',
  'KbbBBBBBBBBBBBBB',
  '.KKKbbbbbbbbbbbb',
  '....KKWwssssssss',
  '.....KWwsSSSSSSS',
  '....KWWwSSSSSSSS',
  '....KWwSSSSSSSSS',
  '....KWwSSSSSSSSS',
  '....KWwSSSSSSSSS',
  '....KWwSSSSSSSSS',
  '....KWWSRRSSSSsS',
  '....KWWWRSSSSSss',
  '....KWWWWWWWWWWW',
  '....KWWWWWWwwwww',
  '....KWWWWWWWWWWW',
  '.....KWWWWWWWWWW',
  '...KKKWWWWWWWWWW',
  '..KBBBKwWWWWWWWW',
  '.KBLBBBKwWWWWWWW',
  'KBLBBBBBKwWWWWWW',
  'KBBBBBbBBKwWWWWW',
]

type Patch = readonly [x: number, y: number, rows: readonly string[]]

const STAR: Patch = [13, 4, ['..G...', '.GGG..', '..G...']]
const BROWS: Patch = [8, 16, ['.WWWW......WWWW.']]
const BROWS_UP: Patch = [8, 15, ['...........WWWW.', '.WWWW...........']]

const EYES: Record<Eyes, Patch> = {
  open: [8, 18, ['.WPPW......WPPW.', '.WPPW......WPPW.']],
  shut: [8, 18, ['................', '.KKKK......KKKK.']],
  up: [8, 18, ['.WWPP......WWPP.', '.WWWW......WWWW.']],
}

const MOUTHS: Record<Mouth, Patch> = {
  closed: [12, 25, ['.MMMMMM.']],
  small: [12, 25, ['.MMMMMM.', '..TTTT..']],
  wide: [12, 24, ['.MMMMMM.', 'MMMMMMMM', 'MMTTTTMM', '.MTTTTM.']],
  round: [12, 24, ['..MMMM..', '..MMMM..', '..MTTM..', '..MMMM..']],
}

const mirrored = HALF.map(half => half + [...half].reverse().join(''))

function gridOf(pose: Pose): string[][] {
  const art = mirrored.map(row => [...row])
  const lay = ([x, y, rows]: Patch) =>
    rows.forEach((row, dy) =>
      [...row].forEach((ink, dx) => {
        const line = art[y + dy]
        if (ink !== '.' && line) line[x + dx] = ink
      }),
    )

  lay(STAR)
  lay(pose.eyes === 'up' ? BROWS_UP : BROWS)
  lay(EYES[pose.eyes])
  lay(MOUTHS[pose.mouth])
  for (let dot = 0; dot < pose.dots; dot++) lay([22 + dot * 3, 4, ['WW', 'WW']])

  const edge = (ink: string) => Array.from({ length: SIZE }, () => ink)
  const inner = (line: string[]) => ['F', 'f', ...line, 'f', 'F']

  return [
    edge('F'),
    ['F', ...edge('f').slice(2), 'F'],
    ...art.map(inner),
    ['F', ...edge('f').slice(2), 'F'],
    edge('F'),
  ]
}

/** La couleur de chaque pixel, ligne par ligne. */
export function pixelsOf(pose: Pose): string[][] {
  return gridOf(pose).map(row => row.map(ink => PALETTE[ink] ?? BACKDROP))
}

/** Les suites horizontales d'une même couleur, le fond étant omis. */
export function runsOf(pose: Pose): Run[] {
  const runs: Run[] = []
  pixelsOf(pose).forEach((row, y) => {
    let x = 0
    while (x < row.length) {
      const color = row[x] ?? BACKDROP
      let end = x + 1
      while (row[end] === color) end++
      if (color !== BACKDROP) runs.push({ x, y, width: end - x, color })
      x = end
    }
  })

  return runs
}

/** Un tracé par couleur, pour les pixels que `wanted` retient. */
function pathsOf(pose: Pose, wanted: (x: number, y: number) => boolean): string {
  const paths = new Map<string, string>()
  pixelsOf(pose).forEach((row, y) => {
    let x = 0
    while (x < row.length) {
      const color = row[x] ?? BACKDROP
      if (!wanted(x, y)) {
        x++
        continue
      }
      let end = x + 1
      while (row[end] === color && wanted(end, y)) end++
      paths.set(
        color,
        `${paths.get(color) ?? ''}M${x} ${y}h${end - x}v1h${x - end}z`,
      )
      x = end
    }
  })

  return [...paths].map(([color, d]) => `<path fill="${color}" d="${d}"/>`).join('')
}

const FRAME_MS = 90
const BABBLE: readonly Mouth[] = [
  'closed', 'small', 'wide', 'closed', 'round', 'small',
  'closed', 'wide', 'small', 'closed', 'closed', 'round',
]

/**
 * Le portrait d'une humeur en une seule image animée, pour les surfaces sans
 * module `Client` (VS Code, mobile) : la bouche y suit une boucle, pas le texte.
 */
export function movingSvgOf(
  mood: 'idle' | 'think' | 'talk',
  side = SIZE * 8,
): string {
  const base: Pose = mood === 'think' ? { ...REST, eyes: 'up' } : REST
  const under = pixelsOf(base)
  const styles: string[] = []
  const layers: string[] = []

  // Une couche ne porte que ce qui change ; `shows` dit à quelles images.
  const layer = (name: string, pose: Pose, seconds: number, shows: [number, number][]) => {
    const over = pixelsOf(pose)
    const steps = shows
      .map(([from, to]) => `${from}%{opacity:1}${to}%{opacity:0}`)
      .join('')
    const start = shows[0]?.[0] === 0 ? '' : '0%{opacity:0}'
    styles.push(
      `@keyframes ${name}{${start}${steps}}.${name}{opacity:0;animation:${name} ${seconds}s step-end infinite}`,
    )
    layers.push(
      `<g class="${name}">${pathsOf(pose, (x, y) => over[y]?.[x] !== under[y]?.[x])}</g>`,
    )
  }

  if (mood === 'talk') {
    const part = 100 / BABBLE.length
    for (const mouth of ['small', 'wide', 'round'] as const) {
      layer(
        mouth,
        { ...base, mouth },
        (BABBLE.length * FRAME_MS) / 1000,
        BABBLE.flatMap((one, i): [number, number][] =>
          one === mouth
            ? [[+(i * part).toFixed(2), +((i + 1) * part).toFixed(2)]]
            : [],
        ),
      )
    }
  }
  if (mood === 'think') {
    for (const dots of [1, 2, 3])
      layer(`dots${dots}`, { ...base, dots }, 1.6, [[dots * 25, 100]])
  }
  layer('blink', { ...base, eyes: 'shut' }, 4.7, [[60, 63.5]])

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}" viewBox="0 0 ${SIZE} ${SIZE}" shape-rendering="crispEdges">` +
    `<style>${styles.join('')}@media (prefers-reduced-motion:reduce){g{animation:none!important}}</style>` +
    `${pathsOf(base, () => true)}${layers.join('')}</svg>`
  )
}
