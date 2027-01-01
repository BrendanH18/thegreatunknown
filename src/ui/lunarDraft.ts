import type { Burn, Session } from '../core/contracts'
import { bearingSteps } from '../core/missions'
import { surveyCourse } from '../game/missionBearing'
import { bearingPlan } from '../physics/bearingPlan'
import { lunarPlan } from '../physics/lunarPlan'
import { adaptAutopilotPath } from './readings'

// A disclosure inside the existing editor. The only output is an editable
// burn. The session and trajectory are borrowed for one HUD update only.
export function courseDraft(host: HTMLElement, refresh: () => void) {
  host.innerHTML = `
    <button class="course" aria-label="Moon course" aria-expanded="false" aria-controls="moon-course">Moon course<span></span></button>
    <div class="courseBody" id="moon-course" hidden>
      <p class="courseDetail"></p>
      <p class="courseEpoch"></p>
      <p class="courseNext"></p>
      <button class="fillDraft">Fill draft</button>
    </div>`
  const toggle = host.querySelector('button')!
  const title = toggle.querySelector('span')!
  const body = host.querySelector<HTMLElement>('.courseBody')!
  const detail = host.querySelector('.courseDetail')!
  const epoch = host.querySelector<HTMLElement>('.courseEpoch')!
  const next = host.querySelector('.courseNext')!
  const fill = host.querySelector<HTMLButtonElement>('.fillDraft')!
  let shown: Burn | undefined
  let pending = false
  let sampled = false
  let survey = false

  function expand(open: boolean) {
    toggle.ariaExpanded = String(open)
    body.hidden = !open
    pending = false
  }
  toggle.onclick = () => expand(!!body.hidden)
  fill.onclick = () => {
    if (!shown || body.hidden || fill.disabled) return
    // Ask for the next live publication rather than closing over a Session.
    pending = true
    fill.disabled = true
    refresh()
  }
  function invalidate() {
    if (sampled) expand(false)
    sampled = false
    shown = undefined
    host.hidden = true
  }

  return {
    invalidate,
    lock(dirty: boolean) {
      if (dirty) pending = false
      if (!shown) return
      if (fill.disabled !== (dirty || pending)) fill.disabled = dirty || pending
      const note = dirty
        ? 'Finish your edit or choose Reset to discard it.'
        : survey
          ? 'Fill draft, then Add burn to preview the turn. Check the path before you execute the burn.'
          : 'Fill draft, then Add burn to preview. Execute next burn flies it.'
      if (next.textContent !== note) next.textContent = note
    },
    update(session: Session, ready: boolean) {
      const { flight, firstBearing } = session
      const lowOrbit = !firstBearing && session.assignment === bearingSteps.plan
      if (
        !ready ||
        !flight.paused ||
        (!firstBearing && !lowOrbit && flight.target?.body.id !== 'moon')
      ) {
        if (sampled) invalidate()
        return
      }
      if (sampled && !pending) return
      const turn = firstBearing
        ? surveyCourse(flight, firstBearing)
        : lowOrbit && bearingPlan(flight)
      survey = !!turn
      const advice = turn
        ? {
            title: lowOrbit ? 'Low orbit' : 'Second bearing',
            detail: lowOrbit
              ? 'This burn adds sideways speed to bring the path clear of the ground. Watch for terrain and changes in your path as you fly.'
              : 'This burn adds sideways speed for a short survey pass. Watch for terrain and changes in your path as you fly. Return to 1× and Scan at 45°.',
            burn: turn,
          }
        : lunarPlan(session)
      const burn = flight.nodes.length ? undefined : advice?.burn
      const accepted =
        pending &&
        burn &&
        shown &&
        burn.time === shown.time &&
        burn.prograde === shown.prograde &&
        burn.normal === shown.normal &&
        burn.radial === shown.radial
      pending = false
      sampled = true
      shown = burn
      host.hidden = !advice
      if (!advice) return
      const label = survey ? 'Survey course' : 'Moon course'
      toggle.firstChild!.textContent = label
      toggle.ariaLabel = label
      title.textContent = advice.title
      toggle.ariaDescription = advice.title
      detail.textContent = adaptAutopilotPath(advice.detail)
      fill.hidden = epoch.hidden = !burn
      if (burn) {
        epoch.textContent = survey
          ? `T+${Math.round(burn.time - flight.time)} s · Normal ${burn.normal} m/s` +
            (burn.prograde ? ` · Prograde ${burn.prograde} m/s` : '')
          : `${burn.time} s TDB · ${burn.prograde} / ${burn.normal} / ${burn.radial} m/s (prograde / normal / radial)`
      } else {
        next.textContent = flight.nodes.length
          ? 'At the burn alert, open Orbit within 10 s to allow time to turn. Execute next burn arms finite thrust and uses fuel.'
          : ''
      }
      if (accepted) {
        expand(false)
        return burn
      }
    },
  }
}
