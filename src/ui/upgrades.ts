import type { Upgrade } from '../core/contracts'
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

function effect(item: Upgrade, level: number) {
  switch (item) {
    case 'engine':
      return `${450 + 15 * level} s specific impulse`
    case 'scanner':
      return `${1000 * (level + 1)} km range · ${+(4 / (level + 1)).toFixed(2)} s per scan`
    case 'shield':
      return `${20 + level * 10} MJ/kg ablation in the thermal model · no refill`
    case 'jump':
      return level
        ? `${+(500 / level).toFixed(2)} kg per jump · ${60 / level} s cooldown`
        : 'Drive locked'
  }
}

export function upgrades(
  host: HTMLElement,
  records: Records,
  busy: boolean,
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
    card.querySelector('p')!.textContent = effect(item, level)
    const button = card.querySelector('button')!
    const price = card.querySelector('.price')!
    button.disabled = busy || !next?.affordable
    button.textContent = 'Maximum level'
    if (next) {
      const target = effect(item, next.level)
      card.querySelector('p:last-of-type')!.textContent = 'Next · ' + target
      price.textContent = 'Cost · ' + balance(next.cost)
      const title = `${name} · Level ${next.level}`
      if (next.affordable) {
        button.className = 'primary'
        button.textContent = 'Review ' + name.toLowerCase()
        button.onclick = () =>
          ask(
            button,
            item,
            title,
            `${target}\n\nSpend ${balance(next.cost)}\nRemaining · ${balance({ data: records.data - next.cost.data, resources: records.resources - next.cost.resources })}`,
          )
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
