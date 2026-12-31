import { expect, mock, test } from 'claude-code/testing'

const PANE = {
  plugin: 'portrait-retro',
  component: 'Pane',
  requestId: 'portrait-retro',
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
  plugin: 'portrait-retro',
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
  expect(opened).toEqual(['portrait-retro'])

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
