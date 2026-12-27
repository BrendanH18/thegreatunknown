import type { AtlasBrowse, AtlasQuery } from '../../core/contracts'
import { cellQuery, exactQuery, validAxis } from './query'

const choices = [
  ['local', 'Local stars', 'Around Sol and beyond'],
  ['nearby', 'Nearby', 'Within 100 ly of Sol'],
  ['regions', 'Regions', 'Across the spiral arms'],
  ['visits', 'Visits', 'Systems you’ve visited'],
  ['binaries', 'Binary stars', 'Explore a pair in Star details'],
  ['surveys', 'Survey targets', 'New planets in survey range on arrival'],
] as const

function address(query: AtlasQuery) {
  if (query.kind === 'cell') return 'Cell ' + query.centre.join(', ')
  if (query.kind === 'exact') return 'ID ' + query.id
  return choices.find(([kind]) => kind === query.kind)![1]
}

export function browseStars(atlas: HTMLDialogElement, request: (query: AtlasQuery) => void) {
  const open = document.createElement('button')
  open.className = 'sources'
  open.textContent = 'Browse stars'
  open.setAttribute('aria-haspopup', 'dialog')
  atlas.querySelector('header button')!.before(open)
  const bar = document.createElement('div')
  bar.className = 'sampleBar'
  bar.innerHTML = `<button aria-label="Previous sample page">‹</button>
    <div role="status"><b></b><span></span></div>
    <button aria-label="Next sample page">›</button>`
  const original = atlas.querySelector('section small')!
  original.replaceWith(bar)
  const title = bar.querySelector('b')!
  const note = bar.querySelector('span')!
  const prev = bar.querySelector('button')!
  const next = bar.querySelector('button:last-child') as HTMLButtonElement
  const modal = document.createElement('dialog')
  modal.className = 'starPicker'
  modal.setAttribute('aria-label', 'Browse stars')
  modal.innerHTML = `
    <div class="sourceHeading"><h3>Browse stars</h3><button>Cancel</button></div>
    <div class="sourcesList"></div>
    <form class="lookup">
      <label for="exact-star">Exact star ID</label>
      <p id="id-hint">Use sun, hyg/32263 or gen/1/-12,0,7/0</p>
      <div><input id="exact-star" aria-describedby="id-hint" autocapitalize="none" autocomplete="off" spellcheck="false" placeholder="hyg/32263"><button>Look up</button></div>
      <output role="alert"></output>
    </form>
    <form class="cell">
      <b>Cell coordinates</b>
      <p id="cell-hint">Sol ecliptic · 10 ly per cell · −32768 to 32767</p>
      <div>${['X', 'Y', 'Z'].map((axis) => `<label>${axis}<input aria-describedby="cell-hint" placeholder="0" autocomplete="off"></label>`).join('')}</div>
      <output role="alert"></output>
      <button>Open cell</button>
    </form>`
  atlas.append(modal)
  const exact = modal.querySelector('input')!
  const axes = Array.from(modal.querySelectorAll<HTMLInputElement>('.cell input'))
  let browse: AtlasBrowse
  function submit(query: AtlasQuery) {
    modal.close()
    request(query)
  }
  const buttons = choices.map(([kind, label, hint]) => {
    const button = document.createElement('button')
    button.setAttribute('aria-label', label)
    button.innerHTML = label + '<span>' + hint + '</span>'
    button.onclick = () => {
      if (modal.open) submit(kind === 'visits' || kind === 'nearby' ? { kind, page: 0 } : { kind })
    }
    modal.querySelector('.sourcesList')!.append(button)
    return button
  })
  for (const form of modal.querySelectorAll('form')) {
    const output = form.querySelector('output')!
    const lookup = form.className === 'lookup'
    form.oninput = () => {
      output.textContent = ''
    }
    form.onsubmit = (event) => {
      event.preventDefault()
      if (!modal.open) return
      const query = lookup ? exactQuery(exact.value) : cellQuery(axes.map((input) => input.value))
      if (query) return submit(query)
      output.textContent = lookup
        ? 'Enter a complete, case-sensitive star ID.'
        : 'Enter three whole numbers from −32768 to 32767.'
      const invalid = lookup ? exact : axes.find((input) => !validAxis(input.value))
      invalid?.focus()
    }
  }
  open.onclick = () => {
    if (modal.open || !modal.isConnected) return
    open.focus({ preventScroll: true })
    modal.showModal()
    buttons.find((b) => b.ariaPressed === 'true')?.focus()
  }
  modal.querySelector('button')!.onclick = () => modal.close()
  for (const [button, delta] of [
    [prev, -1],
    [next, 1],
  ] as const) {
    button.onclick = () => {
      const { query, pages } = browse
      if (!('page' in query) || button.disabled) return
      const page = query.page + delta
      if (page >= 0 && page < pages) request({ ...query, page })
    }
  }
  return {
    modal,
    open,
    display(value: AtlasBrowse, description: string, locked: boolean, waiting?: AtlasQuery) {
      browse = value
      const { query, pages } = value
      const paged = 'page' in query
      const busy = !!waiting || value.busy
      const page = paged ? query.page : 0
      const position = paged ? ' · Page ' + (page + 1) + ' of ' + pages : ''
      title.textContent = waiting ? 'Loading ' + address(waiting) : address(query) + position
      note.textContent = description
      prev.hidden = next.hidden = !paged
      prev.disabled = locked || busy || page <= 0
      next.disabled = locked || busy || page + 1 >= pages
      open.disabled = locked
      buttons.forEach((b, i) => (b.ariaPressed = String(choices[i]![0] === query.kind)))
    },
    dispose() {
      modal.close()
      modal.remove()
      bar.replaceWith(original)
      open.remove()
    },
  }
}
