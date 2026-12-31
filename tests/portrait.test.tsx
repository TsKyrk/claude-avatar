import { expect, mock, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'

import { spokenTextOf } from '../hooks/voix'

const PANE = {
  plugin: 'mage',
  component: 'Pane',
  requestId: 'mage',
  props: {
    title: 'Mage',
    isFocused: false,
    bodyColumns: 44,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 },
    view: {},
  },
} as const

const TONGUE = '#d9606b'

test('le mage parle, réfléchit, puis se tait', async ($, on) => {
  const clock = mock.clock(on)
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  on('turn.step', async function* (_, e) {
    yield { kind: 'text', index: 0, text: 'Bonjour, voici une longue phrase à dire. '.repeat(4) }

    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn' } as never
  })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const isOpen = async () =>
    JSON.stringify(await ui.drawn({ in: 'mage' })).includes(TONGUE)
  const watch = async () => {
    const seen = new Set<boolean>()
    for (let i = 0; i < 12; i++) {
      await ui.advance(80)
      seen.add(await isOpen())
    }

    return [...seen].sort()
  }

  expect(await watch()).toEqual([false])

  await $.turn.start({ text: 'salut', turnId: 't1' })
  await ui.advance(1000)
  expect(await ui.find({ type: 'Text', text: /réfléchit/ })).toBeDefined()

  const stream = $.turn.step({ turnId: 't1', index: 0, model: 'm', messageCount: 1 })
  const seen: string[] = []
  for await (const chunk of stream) if (chunk.kind === 'text') seen.push(chunk.text)
  expect(seen.length).toBe(1)
  expect(await ui.find({ type: 'Text', text: /parle/ })).toBeDefined()

  // La bouche s'ouvre et se ferme.
  expect(await watch()).toEqual([false, true])

  await $.turn.complete({ turnId: 't1', reason: 'answer', text: '' } as never)
  // Réponse finie, mais moins de 5 secondes de parole : la bouche continue.
  await clock.advance(4900)
  await ui.advance(3000)
  expect(await ui.find({ type: 'Text', text: /parle/ })).toBeDefined()
  expect(await watch()).toEqual([false, true])
  await clock.advance(200)
  await ui.advance(400)
  expect(await ui.find({ type: 'Text', text: /écoute/ })).toBeDefined()
  expect(await watch()).toEqual([false])
  await ui.unmount()
})

test('le portrait se dessine sur chaque surface', async $ => {
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await ui.find({ type: 'Text', text: /écoute/ })).toBeDefined()
    await ui.unmount()
  }
})

test('VS Code reçoit une image animée propre à chaque humeur', async ($, on) => {
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' })
  const source = async () => JSON.stringify(await ui.drawn())

  const idle = await source()
  expect(idle.includes('@keyframes blink')).toBe(true)
  expect(idle.includes('@keyframes wide')).toBe(false)
  await $.turn.start({ text: 'salut', turnId: 't1' })
  expect((await source()).includes('@keyframes dots3')).toBe(true)
  await ui.unmount()
})

const BAND = {
  plugin: 'mage',
  component: 'AbovePrompt',
  requestId: 'above-prompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 12,
    bodyColumns: 60,
    scroll: { offset: 0, bodyRows: 12 },
    view: {},
  },
} as const

test('dans VS Code le mage est au-dessus de la saisie, sans panneau', async ($, on) => {
  const opened: string[] = []
  on('ui.open', (_, e) => {
    opened.push(e.id)

    return { value: { isPlaced: true } }
  })
  on('session.attach', (_, e) => ({ clientId: e.clientId }))
  on('session.surfaces', () => ({ value: ['vscode'] }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))

  await $.session.attach({ surface: 'vscode', clientId: 'v' })
  expect(opened).toEqual([])
  await $.session.attach({ surface: 'desktop', clientId: 'd' })
  expect(opened).toEqual(['mage'])

  const ui = await $.ui.mount({ ...BAND, surface: 'vscode' })
  expect(await ui.find({ type: 'Svg' })).toBeDefined()
  await $.turn.start({ text: 'salut', turnId: 't1' })
  expect(await ui.find({ type: 'Text', text: /réfléchit/ })).toBeDefined()
  await $.command.run({ command: 'portrait', args: '' } as never)
  expect(await ui.find({ type: 'Svg' })).toBeUndefined()
  await ui.unmount()
})

test('une nouvelle demande ou une interruption coupe la parole', async ($, on) => {
  mock.clock(on)
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  on('turn.step', async function* (_, e) {
    yield { kind: 'text', index: 0, text: 'Oui.' }

    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn' } as never
  })
  const ui = await $.ui.mount({ ...BAND, surface: 'vscode' })
  const says = (text: RegExp) => ui.find({ type: 'Text', text })
  const talk = async (turnId: string) => {
    await $.turn.start({ text: 'salut', turnId })
    expect(await says(/réfléchit/)).toBeDefined()
    for await (const _ of $.turn.step({ turnId, index: 0, model: 'm', messageCount: 1 }));
    expect(await says(/parle/)).toBeDefined()
  }

  await talk('t1')
  await $.turn.complete({ turnId: 't1', reason: 'answer', text: '' } as never)
  expect(await says(/parle/)).toBeDefined()
  await talk('t2')
  await $.turn.complete({ turnId: 't2', reason: 'aborted', text: '' } as never)
  expect(await says(/écoute/)).toBeDefined()
  await ui.unmount()
})

test('le mage réfléchit pendant un outil, après avoir fini de parler', async ($, on) => {
  const clock = mock.clock(on)
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.step', async function* (_, e) {
    yield { kind: 'text', index: 0, text: 'Je regarde.' }
    yield { kind: 'tool', index: 1, id: 'o1', name: 'Bash' } as never

    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'tool_use' } as never
  })
  const ui = await $.ui.mount({ ...BAND, surface: 'vscode' })
  const says = (text: RegExp) => ui.find({ type: 'Text', text })

  await $.turn.start({ text: 'salut', turnId: 't1' })
  for await (const _ of $.turn.step({ turnId: 't1', index: 0, model: 'm', messageCount: 1 }));
  expect(await says(/parle/)).toBeDefined()
  await clock.advance(5100)
  expect(await says(/réfléchit/)).toBeDefined()
  await ui.unmount()
})

// Un faux lecteur : il annonce le son, puis attend qu'on le laisse finir.
const fakeReader = (on: Parameters<TestBody>[1], code = 0) => {
  const seen = { texts: [] as string[], closed: 0, finish: () => {} }
  let step = 0
  on('process.open', () => {
    step = 0

    return { value: { pid: 1 } }
  })
  on('process.send', (_, e) => {
    seen.texts.push(e.text)

    return { value: undefined }
  })
  on('process.end', () => ({ value: undefined }))
  on('process.close', () => {
    seen.closed++

    return { value: undefined }
  })
  on('process.read', async () => {
    if (code === 0 && step++ === 0)
      return { value: { stream: 'stdout', text: 'son' } } as never
    if (code === 0) await new Promise<void>(done => (seen.finish = done))

    return { value: { exit: { code, signal: null } } } as never
  })

  return seen
}

const answers = async ($: Parameters<TestBody>[0], turnId: string, answer: string) => {
  await $.turn.start({ text: 'salut', turnId })
  await $.turn.complete({ turnId, reason: 'answer', answer } as never)
}

test('avec la voix, la bouche suit le son et une demande le coupe', async ($, on) => {
  const clock = mock.clock(on)
  mock.store(on, { voix: true })
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  const voice = fakeReader(on)
  const ui = await $.ui.mount({ ...BAND, surface: 'vscode' })
  const says = (text: RegExp) => ui.find({ type: 'Text', text })

  await answers($, 't1', '**Voilà** le `code` :\n```js\nrm()\n```')
  await clock.settle()
  expect(voice.texts).toEqual(['Voilà le code :'])
  // Bien après les 5 secondes, il parle tant que le son dure.
  await clock.advance(20000)
  expect(await says(/parle/)).toBeDefined()
  voice.finish()
  await clock.settle()
  expect(await says(/écoute/)).toBeDefined()

  await answers($, 't2', 'Encore.')
  await clock.settle()
  await $.turn.start({ text: 'stop', turnId: 't3' })
  await clock.settle()
  expect(voice.closed).toBe(1)
  expect(await says(/réfléchit/)).toBeDefined()
  await ui.unmount()
})

test('sans /voix, rien n’est lu ; une panne est dite et ne l’active pas', async ($, on) => {
  mock.clock(on)
  mock.store(on, {})
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  const voice = fakeReader(on, 3)

  await answers($, 't1', 'Bonjour.')
  expect(voice.texts).toEqual([])
  const said = await $.command.run({ command: 'voix', args: '' } as never)
  expect(said.text).toMatch(/Aucune voix française/)
  // Toujours muet : seule la phrase d'essai de /voix a été envoyée.
  await answers($, 't2', 'Encore.')
  expect(voice.texts).toHaveLength(1)
})

test('le texte lu est court, sans code, tableau ni lien', () => {
  expect(spokenTextOf('## Titre\n- [ici](https://a.b)\n\n| a |\n|---|\n| 1 |\nmon_nom 🎉')).toBe('Titre. ici. mon_nom.')
  expect(spokenTextOf('```\nseul\n```')).toBe('')
  const long = spokenTextOf('Une phrase de plus. '.repeat(60))
  expect(long.length <= 400 && long.endsWith('plus.')).toBe(true)
})
