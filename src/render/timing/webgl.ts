import type { Queries } from './source'

// ANGLE can return the first observation more than 20 callbacks later.
const capacity = 32

interface TimerExtension {
  TIME_ELAPSED_EXT: number
  GPU_DISJOINT_EXT: number
  QUERY_COUNTER_BITS_EXT: number
}

export function glQueries(gl: WebGL2RenderingContext): Queries | undefined {
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExtension | null
  if (!ext || gl.isContextLost()) return
  const target = ext.TIME_ELAPSED_EXT
  if (!(Number(gl.getQuery(target, ext.QUERY_COUNTER_BITS_EXT)) > 0)) return
  const queries: WebGLQuery[] = []
  let active: WebGLQuery | undefined
  function end() {
    if (!active) return
    if (!gl.isContextLost() && gl.getQuery(target, gl.CURRENT_QUERY) === active) gl.endQuery(target)
    else if (!gl.isContextLost()) throw Error('Elapsed query ownership changed')
    active = undefined
  }
  function dispose() {
    try {
      end()
    } finally {
      for (const query of queries) gl.deleteQuery(query)
    }
  }
  try {
    for (let i = 0; i < capacity; i++) {
      const query = gl.createQuery()
      if (!query) {
        dispose()
        return
      }
      queries.push(query)
    }
  } catch (error) {
    dispose()
    throw error
  }
  return {
    capacity,
    begin(slot) {
      if (gl.isContextLost() || gl.getQuery(target, gl.CURRENT_QUERY) !== null) return false
      active = queries[slot]!
      gl.beginQuery(target, active)
      return true
    },
    end,
    poll(slot) {
      const query = queries[slot]!
      if (gl.isContextLost() || !gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) return
      return Number(gl.getQueryParameter(query, gl.QUERY_RESULT))
    },
    disjoint: () => gl.getParameter(ext.GPU_DISJOINT_EXT) === true,
    dispose,
  }
}
