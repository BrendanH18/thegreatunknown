import { expect, it } from 'vitest'
import { glass, horizon, settingsIcon } from './glass'

it('keeps the shared Settings icon distinct from the horizon in every flight toolbar', () => {
  expect(settingsIcon).not.toBe(horizon)
  expect(settingsIcon).toContain('aria-hidden="true"')
  for (const hud of [glass(false), glass(true), glass(true, true)]) {
    const button = hud.match(/<button class="settings"[^>]*>([\s\S]*?)<\/button>/)
    expect(button?.[1]).toBe(settingsIcon)
  }
})
