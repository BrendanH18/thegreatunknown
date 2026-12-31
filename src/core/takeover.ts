/** The shortest press on thrust that takes the ship from its computer, and
 * the shortest burn a tap or an assistive switch can ask for, in ms. */
export const shortestPress = 100

/** What a press on thrust would take the ship from. */
export interface Helm {
  /** The computer or set throttle that carries the ship. Empty without one. */
  readonly who: string
  /** Rises with every change of who flies, except a takeover by the pilot. */
  readonly watch: number
}

/** The tray, the thrust key and the pad trigger, for one flight. */
export interface ThrustLink {
  helm(): Helm
  /** Let go of a held key and trigger until each is pressed again. */
  cut(): void
}

/** Makes one source of thrust outlast a tap while a computer flies. */
export function createGate(helm: () => Helm) {
  let since: number | undefined
  let watch = 0
  return {
    /** Start on the edge of a press. Returns whether it has to wait. */
    begin() {
      const now = helm()
      since = now.who ? performance.now() : undefined
      watch = now.watch
      return since !== undefined
    },
    end() {
      since = undefined
    },
    check(): 'free' | 'waiting' | 'stale' {
      if (since === undefined) return 'free'
      const now = helm()
      // The pilot meant another computer, or it has let go by itself.
      if (now.watch !== watch) return 'stale'
      // Compare with the start of this frame, not with the time now. Every
      // release before it has been heard by then, however slow the last one.
      if (now.who && Number(document.timeline.currentTime) - since < shortestPress) return 'waiting'
      since = undefined
      return 'free'
    },
  }
}
