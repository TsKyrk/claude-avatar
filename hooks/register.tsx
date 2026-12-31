import { atom, read, update } from 'claude-code'
import type { Child, EngineInterface, Register } from 'claude-code'

import type { Face, Mood } from '../types'
import { movingSvgOf, SIZE } from './sprite'
import { NO_FRENCH_VOICE, READER, spokenTextOf, STARTED } from './voix'

const PANE = 'mage'
const TITLE = 'Mage'
const TAIL = 600
const WRITE_EVERY_MS = 100
// Une prise de parole dure au moins ce temps, même si le texte arrive d'un coup.
const TALK_AT_LEAST_MS = 5000
// Le réglage de la voix, gardé d'une session à l'autre ; muet au départ.
const VOICE_KEY = 'voix'

const face = atom(
  { plugin: 'mage', key: 'face' } as const,
  { mood: 'idle', count: 0, tail: '' } as Face,
  { shape: 'face-1' },
)

// VS Code n'a pas de place à côté de la saisie : le mage se tient au-dessus,
// à gauche, trois pixels d'écran pour un pixel du dessin.
const BAND_SIDE = SIZE * 3
const isHidden = atom(
  { plugin: 'mage', key: 'isHidden' } as const,
  false,
)

const CAPTION: Record<Mood, string> = {
  idle: 'Le mage vous écoute.',
  think: 'Le mage réfléchit…',
  talk: 'Le mage parle.',
}

// Le portrait est un décor : un échec d'écriture ne doit pas gêner la réponse.
const show = ($: EngineInterface, mood: Mood, text = '') =>
  update($, face, old => ({
    mood,
    count: old.count + text.length,
    tail: (old.tail + text).slice(-TAIL),
  })).then(
    () => undefined,
    () => undefined,
  )

let isTalking = false
let hold: { cancel: () => void } | undefined
// L'humeur qui attend la fin de la durée minimale.
let waiting: Mood | undefined
// La lecture en cours : son numéro, son programme, et si le son a commencé.
let reading = 0
let reader: Child | undefined
let isAloud = false

const settle = ($: EngineInterface, mood: Mood) => {
  hold?.cancel()
  hold = undefined
  waiting = undefined
  isTalking = false
  void show($, mood)
}

const speak = ($: EngineInterface, text: string) => {
  waiting = undefined
  if (!isTalking) {
    isTalking = true
    hold = $.clock.after(TALK_AT_LEAST_MS, () => {
      hold = undefined
      if (waiting !== undefined && !isAloud) settle($, waiting)
    })
  }
  void show($, 'talk', text)
}

const quiet = ($: EngineInterface, mood: Mood) => {
  if (hold || isAloud) waiting = mood
  else settle($, mood)
}

const hush = ($: EngineInterface) => {
  const token = reader
  reading++
  reader = undefined
  isAloud = false
  if (token) void $.process.close({ token }).catch(() => undefined)
}

/** Lit `text` à voix haute ; répond ce qui l'en a empêché, s'il y a lieu. */
const recite = async (
  $: EngineInterface,
  text: string,
): Promise<'no-voice' | 'failed' | undefined> => {
  hush($)
  const mine = reading
  let code: number | null = null
  try {
    const { token } = await $.process.open({ argv: READER })
    // Une nouvelle demande est arrivée pendant le lancement.
    if (mine !== reading) {
      await $.process.close({ token })

      return undefined
    }
    reader = token
    await $.process.send({ token, text })
    await $.process.end({ token })
    for (;;) {
      const piece = await $.process.read({ token })
      if (mine !== reading) return undefined
      if ('exit' in piece) {
        code = piece.exit.code
        break
      }
      if ('text' in piece && piece.text.includes(STARTED)) {
        isAloud = true
        speak($, '')
        waiting = 'idle'
      }
    }
  } catch {
    // Sans PowerShell, donc hors de Windows, le mage reste muet.
  }
  if (mine !== reading) return undefined
  reader = undefined
  isAloud = false
  quiet($, waiting ?? 'idle')
  if (code === 0) return undefined

  return code === NO_FRENCH_VOICE ? 'no-voice' : 'failed'
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'portrait',
      description: 'Affiche le portrait du mage',
    })
    await $.command.register({
      name: 'voix',
      description: 'Active ou coupe la voix du mage',
    })
    await show($, 'idle')
    const surfaces = await $.session.surfaces()
    if (surfaces.some(one => one !== 'vscode'))
      void $.ui.open({ id: PANE, title: TITLE })

    return next(e)
  })

  // Une surface peut rejoindre la session après son début.
  on('session.attach', async ($, e, next) => {
    if (e.surface !== 'vscode') void $.ui.open({ id: PANE, title: TITLE })

    return next(e)
  })

  on('command.run', { command: 'voix' }, async $ => {
    const isOn = (await $.store.get(VOICE_KEY)) !== true
    if (!isOn) {
      hush($)
      settle($, 'idle')
      await $.store.set(VOICE_KEY, false)

      return { text: 'Le mage se tait.' }
    }
    const trouble = await recite($, 'Me voici. Je lirai le début de mes réponses.')
    if (trouble === 'no-voice')
      return { text: 'Aucune voix française n’est installée dans Windows.' }
    if (trouble === 'failed')
      return { text: 'La voix n’a pas pu démarrer : elle demande Windows.' }
    await $.store.set(VOICE_KEY, true)

    return { text: 'Le mage lit ses réponses. /voix pour le faire taire.' }
  })

  on('command.run', { command: 'portrait' }, async $ => {
    const surfaces = await $.session.surfaces()
    if (surfaces.length > 0 && surfaces.every(one => one === 'vscode')) {
      await update($, isHidden, old => !old)

      return {
        text: (await read($, isHidden)) ? 'Le mage se retire.' : 'Le mage est là.',
      }
    }
    await $.ui.open({ id: PANE, title: TITLE })

    return { text: 'Le mage est là.' }
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      hush($)
      settle($, 'think')
    }

    return next(e)
  })

  on('turn.step', async function* ($, e, next) {
    const stream = next(e)
    if (e.agentId !== undefined) return yield* stream

    let isSaying = false
    let heard = ''
    let wroteAt = 0
    for await (const chunk of stream) {
      // Le texte part d'abord : le portrait ne retarde jamais la réponse.
      yield chunk
      if (chunk.kind === 'text') {
        heard += chunk.text
        if (!isSaying || Date.now() - wroteAt >= WRITE_EVERY_MS) {
          isSaying = true
          speak($, heard)
          heard = ''
          wroteAt = Date.now()
        }
        // L'appel d'un outil se lit ici, sans écouter l'outil lui-même.
      } else if (
        isSaying &&
        (chunk.kind === 'thinking' || chunk.kind === 'tool')
      ) {
        isSaying = false
        if (heard !== '') speak($, heard)
        heard = ''
        quiet($, 'think')
      }
    }
    if (heard !== '') speak($, heard)

    return await stream.result
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) {
      // Interrompu, le mage se tait tout de suite.
      if (e.reason === 'aborted') settle($, 'idle')
      else quiet($, 'idle')
      if (e.reason === 'answer' && (await $.store.get(VOICE_KEY)) === true) {
        const text = spokenTextOf(e.answer)
        if (text !== '') void recite($, text)
      }
    }

    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.surface !== 'vscode' || e.props.hasSurvey || (await read($, isHidden)))
      return next(e)

    const { mood } = await read($, face)
    const { Box, Svg, Text } = $.ui.resolve(e)

    return (
      <Box flexDirection="row" alignItems="center" gap={1}>
        <Svg
          source={movingSvgOf(mood, BAND_SIDE)}
          alt={CAPTION[mood]}
          width={BAND_SIDE}
          height={BAND_SIDE}
        />
        <Text dimColor>{CAPTION[mood]}</Text>
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const now = await read($, face)

    if (e.surface === 'mobile' || e.surface === 'vscode') {
      const { Box, Svg, Text } = $.ui.resolve(e)

      return (
        <Box flexDirection="column" gap={1}>
          <Svg source={movingSvgOf(now.mood)} alt={CAPTION[now.mood]} />
          <Text dimColor>{CAPTION[now.mood]}</Text>
        </Box>
      )
    }

    const { Box, Client, Text } = $.ui.resolve(e)

    return (
      <Box flexDirection="column" gap={1}>
        <Box mono width="100%">
          <Client
            key="mage"
            module="./mage.tsx"
            props={{ ...now, isTerminal: e.surface === 'terminal' }}
            width="100%"
          />
        </Box>
        <Text dimColor>{CAPTION[now.mood]}</Text>
      </Box>
    )
  })
}
