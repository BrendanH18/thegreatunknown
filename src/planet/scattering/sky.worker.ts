import { toHalfFloat } from 'three/src/extras/DataUtils.js'
import { directTable, rowDiffuse, type Profile } from './tables'

const scope = self as DedicatedWorkerGlobalScope
scope.onmessage = ({ data: p }: MessageEvent<Profile>) => {
  const columns = directTable(p)
  const initial = rowDiffuse(p, columns)
  const direct = Uint16Array.from(columns, toHalfFloat)
  const diffuse = Uint16Array.from(rowDiffuse(p, columns, initial), toHalfFloat)
  scope.postMessage({ key: JSON.stringify(p), direct, diffuse }, [direct.buffer, diffuse.buffer])
}
