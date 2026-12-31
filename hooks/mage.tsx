import type { ClientSurface } from 'claude-code'

import type { Face } from '../types'
import { BACKDROP, pixelsOf, REST, runsOf, SIZE } from './sprite'
import type { Eyes, Mouth, Pose } from './sprite'

type Props = Face & { isTerminal: boolean }
type State = { pose: Pose }

const TICK_MS = 80
// Chaque bande déborde un peu sous la suivante, pour ne laisser aucun filet.
const OVERLAP = 0.15

function mouthFor(letter: string): Mouth {
  const plain = letter.normalize('NFD').charAt(0).toLowerCase()
  if ('ae'.includes(plain)) return 'wide'
  if ('ouqw'.includes(plain)) return 'round'
  if ('bmp'.includes(plain) || !/[\p{L}\p{N}]/u.test(plain)) return 'closed'

  return 'small'
}

const blinkGap = () => 25 + Math.floor(Math.random() * 50)

function animate(surface: ClientSurface<State>, first: Props) {
  let props = first
  let said = first.count
  let tick = 0
  let blinkAt = blinkGap()
  let shown = JSON.stringify(REST)

  const mouth = (): Mouth => {
    const left = props.count - said
    if (left <= 0) {
      if (props.mood !== 'talk' || props.tail === '') return 'closed'
      // Tout est dit mais il parle encore : il repasse sur ses derniers mots.
      const again = props.tail.at((tick * 3) % props.tail.length) ?? ' '

      return tick % 3 === 0 ? 'closed' : mouthFor(again)
    }
    // Quelques lettres par image ; plus vite si la réponse a pris de l'avance.
    said += Math.min(left, Math.max(3, Math.ceil(left / 8)))
    const letter = props.tail.at(-1 - (props.count - said)) ?? ' '
    const shape = mouthFor(letter)

    // Deux images ouvertes de suite se ressemblent : on referme un temps.
    return tick % 3 === 0 ? 'closed' : shape
  }

  const eyes = (isThinking: boolean): Eyes => {
    if (tick >= blinkAt + 2) blinkAt = tick + blinkGap()
    if (tick >= blinkAt) return 'shut'

    return isThinking ? 'up' : 'open'
  }

  surface.every(TICK_MS, () => {
    tick++
    const lips = mouth()
    const isThinking = props.mood === 'think' && props.count === said
    const pose: Pose = surface.isMotionReduced
      ? { ...REST, eyes: isThinking ? 'up' : 'open', dots: isThinking ? 3 : 0 }
      : {
          mouth: lips,
          eyes: eyes(isThinking),
          dots: isThinking ? Math.floor(tick / 5) % 4 : 0,
        }
    const key = JSON.stringify(pose)
    if (key === shown) return
    shown = key
    surface.setState({ pose })
  })

  return (next: Props) => {
    props = next
    // Compteur reparti de zéro (rechargement) : on repart avec lui.
    if (said > next.count) said = next.count
  }
}

const listeners = new WeakMap<object, (next: Props) => void>()

export default function Mage(props: Props, surface: ClientSurface<State>) {
  const listener = listeners.get(surface)
  if (listener) listener(props)
  else listeners.set(surface, animate(surface, props))

  const { Box, Text } = surface.elements
  const pose = surface.state?.pose ?? REST

  if (props.isTerminal) {
    const pixels = pixelsOf(pose)

    return (
      <Box flexDirection="column">
        {pixels
          .filter((_, y) => y % 2 === 0)
          .map((row, half) => (
            <Text>
              {row.map((color, x) => (
                <Text color={color} backgroundColor={pixels[half * 2 + 1]?.[x]}>
                  ▀
                </Text>
              ))}
            </Text>
          ))}
      </Box>
    )
  }

  // Une case fait à peu près deux fois sa largeur en hauteur.
  const wide = Math.min(1.5, Math.max(0.5, (surface.columns || SIZE) / SIZE))
  const tall = wide / 2

  return (
    <Box
      width={SIZE * wide}
      height={SIZE * tall}
      backgroundColor={BACKDROP}
      overflow="hidden"
      flexShrink={0}
    >
      {runsOf(pose).map(run => (
        <Box
          position="absolute"
          left={run.x * wide}
          top={run.y * tall}
          width={run.width * wide}
          height={tall + (run.y < SIZE - 1 ? OVERLAP * tall : 0)}
          backgroundColor={run.color}
        />
      ))}
    </Box>
  )
}
