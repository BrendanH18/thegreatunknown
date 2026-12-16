import { expect, type Locator, type Page } from '@playwright/test'

export const home = 'gen/1/10,-1,1/0'
export const away = 'gen/1/0,10,0/0'
export const earth = {
  id: 'earth',
  label: 'Earth',
  facts: {
    Type: 'ocean',
    Composition: 'Iron and nickel core, silicates, water oceans',
    'Mean radius': '6,371,000 m',
    'Gravity at radius': '9.8202 m/s²',
    'Escape at radius': '11,186 m/s',
    Atmosphere: 'N₂, O₂, Ar',
    'Mass estimate': '5.9722e+24 kg',
    'Temperature estimate': '288 K',
  },
}
export const ocean = {
  id: home + '/start/p0',
  label: 'World 1',
  facts: {
    Type: 'ocean',
    Composition: 'Silicate crust and surface water',
    'Mean radius': '6,090,700 m',
    'Gravity at radius': '9.1951 m/s²',
    'Escape at radius': '10,583 m/s',
    Atmosphere: 'Nitrogen and oxygen',
  },
}
export const rock = {
  id: away + '/disk/p0',
  label: 'World 1',
  facts: {
    Type: 'rocky',
    Composition: 'Iron core and silicate mantle',
    'Mean radius': '8,501,100 m',
    'Gravity at radius': '13.85 m/s²',
    'Escape at radius': '15,345 m/s',
    Atmosphere: 'None modelled',
  },
}
type World = typeof earth | typeof ocean | typeof rock
type Press = (target: Locator) => Promise<void>

export function journalChecks(page: Page, press: Press) {
  const journal = page.getByRole('dialog', { name: 'Flight journal' })
  const entry = journal.getByRole('article', { name: 'Record details' })
  const alias = entry.getByRole('heading', { level: 3 })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const balance = (expected: string) => expect(journal.locator('.funds')).toHaveText(expected)
  const offer = (name: string) =>
    journal
      .locator('.offers section')
      .filter({ has: page.getByRole('heading', { name, exact: true }) })

  async function select(world: World, count: number) {
    await press(button('Surveyed ' + count))
    await press(journal.getByRole('button', { name: new RegExp(world.id + '(?: |$)') }))
    await expect(entry.locator('code')).toHaveText('ID · ' + world.id)
  }

  async function rename(name: string, taken?: string) {
    await press(button('Rename'))
    const edit = page.getByRole('dialog', { name: 'Rename discovery' })
    const field = edit.getByRole('textbox', { name: 'New alias' })
    if (taken) {
      await field.fill(taken)
      await expect(field).toHaveAttribute('aria-invalid', 'true')
      await expect(button('Apply alias')).toBeDisabled()
    }
    await field.fill(name)
    await press(button('Apply alias'))
    await expect(alias).toHaveText(name)
  }

  async function read(world: World, name: string) {
    await expect(alias).toHaveText(name)
    await expect(entry.locator('code')).toHaveText('ID · ' + world.id)
    await expect(entry.getByRole('figure', { name: 'Earth comparison' })).toContainText(
      world === earth ? 'Earth reference' : 'Relative to Earth',
    )
    // Wait for both the asynchronous model lookup and verified event history.
    await expect(entry.locator('.log')).toContainText('Arrivals logged')
    const rows = await entry
      .locator('.facts dt, .log dt')
      .evaluateAll((terms) =>
        Object.fromEntries(
          terms.map((term) => [term.textContent, term.nextElementSibling?.textContent]),
        ),
      )
    expect(rows).toMatchObject({
      ...world.facts,
      'Model label': world.label,
      'First survey in journal': expect.stringMatching(/^[\d,.]+ s$/),
      'Survey award': '+4 data',
      'Orbital dust': 'Collected · +2 resources',
    })
    return { id: world.id, name, rows }
  }

  async function level(item: string, n: number) {
    await expect(offer(item).locator('strong')).toHaveText('Level ' + n + ' / 3')
  }

  async function buy(item: 'Main engine' | 'Jump drive') {
    const engine = item === 'Main engine'
    const cost = engine ? '3 data · 1 resource' : '2 data · 1 resource'
    const left = engine ? '1 data · 1 resource' : '2 data · 1 resource'
    const review = button('Review ' + item.toLowerCase())
    const dialog = page.getByRole('dialog', { name: item + ' · Level 1' })
    await press(button('Upgrades'))
    await level(item, 0)
    await press(review)
    await expect(dialog).toContainText('Spend ' + cost)
    await expect(dialog).toContainText('Remaining · ' + left)
    await press(button('Cancel'))
    await balance('4 data · 2 resources')
    await level(item, 0)
    await press(review)
    const terms = await dialog.innerText()
    await press(button('Buy upgrade'))
    await balance(left)
    await level(item, 1)
    return { terms, balance: await journal.locator('.funds').innerText(), item }
  }

  async function sandbox() {
    await balance('0 data · 0 resources')
    for (const item of ['Main engine', 'Heat shield', 'Scanner', 'Jump drive']) {
      await level(item, 3)
      await expect(offer(item).getByRole('button', { name: 'Maximum level' })).toBeDisabled()
    }
    return journal.getByRole('region', { name: 'Ship upgrades' }).innerText()
  }

  return { select, rename, read, balance, level, buy, sandbox }
}
