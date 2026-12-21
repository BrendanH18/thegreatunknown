import type { Outfit, Upgrade } from '../core/contracts'
import { fuelLabel } from '../game/jump'
import { baseScanSeconds, jumpCost, scanRange, scannerScale } from '../game/payload'
import type { JournalSample } from './codex'

type Records = JournalSample['records']
const labels = {
  scanner: 'Scanner',
  engine: 'Main engine',
  shield: 'Heat shield',
  jump: 'Jump drive',
}
const balance = (v: { data: number; resources: number }) =>
  `${v.data} data · ${v.resources} resource${v.resources === 1 ? '' : 's'}`

function effect(item: Upgrade, level: number, outfit?: Outfit, merit?: number) {
  switch (item) {
    case 'engine':
      return `${450 + 15 * level} s specific impulse`
    case 'scanner': {
      const range = scanRange(level, outfit, merit) / 1000
      const seconds = baseScanSeconds / scannerScale(level, outfit, merit)
      return `${range} km range · ${+seconds.toFixed(2)} s per scan`
    }
    case 'shield':
      return `${20 + level * 10} MJ/kg ablation in the thermal model · no refill`
    case 'jump': {
      const { fuelKg, afterJumpSeconds } = jumpCost(level, outfit, merit)
      return fuelKg
        ? `${fuelLabel(fuelKg)} per jump · ${afterJumpSeconds} s cooldown`
        : 'Drive locked'
    }
  }
}

function purchase(records: Records, item: Upgrade, cost: { data: number; resources: number }) {
  const remaining = {
    data: records.data - cost.data,
    resources: records.resources - cost.resources,
  }
  const lines = [
    'Spend ' + balance(cost),
    'Remaining · ' + balance(remaining),
    {
      engine: 'Delta-v updates now. From the next tick, the same thrust uses less fuel.',
      shield: 'From the next flight tick, each kg absorbs more heat. No refill or repair.',
      scanner: 'Scan faster and farther. Collect dust within 500 km as before.',
      jump: 'Applies to the next jump. Any current cooldown continues.',
    }[item],
  ]
  if (item === 'engine' && records.mode === 'sol')
    lines.push('The guided Moon course assumes the stock engine. Manual burns still work.')
  const drive = records.upgrades.find((row) => row.item === 'jump')
  if (item !== 'jump' && drive?.level === 0 && drive.next) {
    const data = drive.next.cost.data - remaining.data
    const resources = drive.next.cost.resources - remaining.resources
    const missing = []
    if (data > 0) missing.push(data + ' data')
    if (resources > 0) missing.push(resources + (resources === 1 ? ' resource' : ' resources'))
    if (missing.length)
      lines.push('Short of Jump drive 1 by ' + missing.join(' and ') + '. Each body pays once.')
  }
  return lines.join('\n')
}

export function upgrades(
  host: HTMLElement,
  { records, busy, outfit, merit }: Pick<JournalSample, 'records' | 'busy' | 'outfit' | 'merit'>,
  ask: (button: HTMLButtonElement, item: Upgrade, title: string, detail: string) => void,
) {
  host.replaceChildren()
  for (const { item, level, next } of records.upgrades) {
    const card = document.createElement('section')
    card.innerHTML =
      '<div class="line"><h3></h3><strong></strong></div><p></p><p></p><div class="price"></div><button></button>'
    const name = labels[item]
    card.querySelector('h3')!.textContent = name
    card.querySelector('strong')!.textContent = 'Level ' + level + ' / 3'
    card.querySelector('p')!.textContent = effect(item, level, outfit, merit)
    const button = card.querySelector('button')!
    const price = card.querySelector('.price')!
    button.disabled = !!busy || !next?.affordable
    button.textContent = 'Maximum level'
    if (next) {
      const target = effect(item, next.level, outfit, merit)
      card.querySelector('p:last-of-type')!.textContent = 'Next · ' + target
      price.textContent = 'Cost · ' + balance(next.cost)
      const title = `${name} · Level ${next.level}`
      if (next.affordable) {
        button.className = 'primary'
        button.textContent = 'Review ' + name.toLowerCase()
        button.onclick = () =>
          ask(button, item, title, target + '\n\n' + purchase(records, item, next.cost))
      } else {
        const { data, resources } = next.missing
        button.textContent =
          'Need ' +
          [
            data && data + ' data',
            resources && resources + (resources === 1 ? ' resource' : ' resources'),
          ]
            .filter(Boolean)
            .join(' and ')
      }
    }
    host.append(card)
  }
}
