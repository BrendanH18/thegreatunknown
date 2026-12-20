const dismissed = 'tgu.firstOrbit.dismissed.v1'
const launch = 'tgu.firstOrbit.launch.v1'

// A tutorial choice belongs to the pilot making it, even on a shared
// browser. Keep the original key for guests. The briefing never writes a
// flight, changes the selected archive or grants access to a session.
export function firstOrbit(archive?: string) {
  const key = archive ? dismissed + '.' + archive : dismissed
  // Guest entry continues in this document. It works without tab storage.
  let guestChoice: 'active' | 'replay' | undefined

  function remembered() {
    try {
      return localStorage.getItem(key) === '1'
    } catch {
      return false
    }
  }

  function remember() {
    try {
      localStorage.setItem(key, '1')
    } catch {
      // Flight and replay continue with storage disabled.
    }
  }

  return {
    remembered,
    remember,
    choose(guided: boolean) {
      // An interrupted lesson should still offer help on the next flight.
      if (!guided) remember()
      if (!archive) {
        guestChoice = guided ? 'active' : 'replay'
        return
      }
      try {
        if (guided) sessionStorage.setItem(launch, archive)
        else sessionStorage.removeItem(launch)
      } catch {
        // The normal in-flight invitation is still available.
      }
    },
    opening(): 'active' | 'offer' | 'replay' {
      const choice = guestChoice
      guestChoice = undefined
      try {
        const request = sessionStorage.getItem(launch)
        if (request) sessionStorage.removeItem(launch)
        if (archive && request === archive) return 'active'
      } catch {
        // Tab storage can be blocked independently of local storage.
      }
      return choice ?? (remembered() ? 'replay' : 'offer')
    },
  }
}

export const guestOrbit = firstOrbit()
