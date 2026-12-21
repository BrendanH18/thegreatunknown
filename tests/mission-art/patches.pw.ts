import { expect, test } from '@playwright/test'
import { build } from 'vite'
import { missionKinds, missionPlans, ranks } from '../../src/core/missions'
import type * as Art from '../../src/ui/missionArt'

declare global {
  interface Window {
    Insignia: typeof Art
  }
}

let bundle: string
test.beforeAll(async () => {
  const output = await build({
    configFile: false,
    publicDir: false,
    logLevel: 'error',
    build: {
      write: false,
      lib: { entry: 'src/ui/missionArt.ts', name: 'Insignia', formats: ['iife'] },
    },
  })
  const result = Array.isArray(output) ? output[0]! : output
  if (!('output' in result)) throw Error('Expected an in-memory bundle')
  bundle = result.output[0].code
})

test('every mission and rank can coexist at board sizes without external or dangling references', async ({
  page,
}, info) => {
  const errors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (request) => errors.push(request.url()))
  await page.setContent(`<style>
    body {margin: 16px 10px; background:#081727; color:#d5e5ef; font: 14px system-ui}
    section { display:flex; justify-content:center; gap:8px; margin: 8px 0 }
    article { display:flex; flex-direction:column; align-items:center; gap:6px }
    main {display:grid; grid-template-columns: 3fr 2fr; margin:0 30px 24px}
    main section {display:grid; justify-items:center; row-gap:18px; grid-template-columns:repeat(3,1fr)}
    main section+section {grid-template-columns:repeat(2,1fr); border-left:1px solid #425672}
    svg {width:var(--size);height:var(--size)}
  </style><main><section></section><section></section></main>`)
  await page.addScriptTag({ content: bundle })
  const report = await page.evaluate(
    ({ missionKinds, missionPlans, ranks }) => {
      const { missionPatch, rankPatch } = window.Insignia
      for (const size of [160, 64, 32]) {
        const row = document.createElement('section')
        if (size !== 160) document.body.append(row)
        const append = (patch: SVGSVGElement, label: string, rank = false) => {
          const item = document.createElement('article')
          item.style.setProperty('--size', size + 'px')
          item.append(patch)
          if (size === 160) {
            item.append(label)
            document.querySelectorAll('main section')[rank ? 1 : 0]!.append(item)
          } else row.append(item)
        }
        for (const kind of missionKinds)
          append(missionPatch(kind, 'earth'), missionPlans[kind].title)
        for (const rank of ranks) append(rankPatch(rank.merit), rank.name, true)
      }
      const ids = [...document.querySelectorAll('[id]')].map((node) => node.id)
      const patches = [...document.querySelectorAll('svg')]
      const valid = patches.every((patch) => {
        const { width, height } = patch.getBoundingClientRect()
        return (
          width === height &&
          [32, 64, 160].includes(width) &&
          patch.hasAttribute('viewBox') &&
          patch.hasAttribute('preserveAspectRatio') &&
          patch.getAttribute('aria-hidden') === 'true' &&
          patch.textContent === '' &&
          [...patch.querySelectorAll('*')].every((node) =>
            [...node.attributes].every(
              ({ value }) =>
                !value.startsWith('url(') ||
                (value.startsWith('url(#') &&
                  patch.contains(document.getElementById(value.slice(5, -1)))),
            ),
          )
        )
      })
      return { valid, unique: ids.length === new Set(ids).size, total: patches.length }
    },
    { missionKinds, missionPlans, ranks },
  )
  expect(report).toEqual({ valid: true, unique: true, total: 45 })
  await page.screenshot({
    path: 'artifacts/expansion/missions/art/' + info.project.name + '.png',
    fullPage: true,
  })
  expect(errors).toEqual([])
})

test('anchor identity is inert and repeatable, badges advance only at the shared thresholds', async ({
  page,
}) => {
  await page.addScriptTag({ content: bundle })
  const result = await page.evaluate(
    ({ missionKinds, ranks }) => {
      const { missionPatch, rankPatch } = window.Insignia
      const signature = (patch: SVGSVGElement) => patch.outerHTML.replace(/tgu-insignia-\d+/g, '#')
      const hostile = '"><image href="https://example.invalid/"/>'
      const list = missionKinds.map((kind) => signature(missionPatch(kind, hostile)))
      const badges = ranks.map((rank) => signature(rankPatch(rank.merit)))
      return {
        distinct: new Set([...list, ...badges]).size,
        inert: list.every(
          (markup) => !markup.includes('example.invalid') && !markup.includes('<image'),
        ),
        stable: missionKinds.every(
          (kind, i) =>
            signature(missionPatch(kind, hostile)) === list[i] &&
            signature(missionPatch(kind, 'moon')) !== list[i],
        ),
        retained: ranks.every(
          (_, i) => signature(rankPatch((ranks[i + 1]?.merit ?? 1024) - 1)) === badges[i],
        ),
      }
    },
    { missionKinds, ranks },
  )
  expect(result).toEqual({ distinct: 15, inert: true, stable: true, retained: true })
})
