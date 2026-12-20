import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose'
import { clerkUser } from '../../src/core/cloudProtocol.ts'

export type Authenticate = (token: string) => Promise<string>

// The signing host is derived from our deployment configuration, never from
// a request. Clerk's session tokens bind a browser origin via azp.
export function clerkAuth(
  issuer: string,
  origin: string,
  keys: JWTVerifyGetKey = createRemoteJWKSet(new URL('/.well-known/jwks.json', issuer)),
): Authenticate {
  return async (token) => {
    const { payload } = await jwtVerify(token, keys, {
      issuer,
      algorithms: ['RS256'],
      requiredClaims: ['sub', 'azp', 'sid', 'nbf', 'iat', 'exp'],
      clockTolerance: 5,
      maxTokenAge: 300,
    })
    if (
      payload.azp !== origin ||
      typeof payload.sub !== 'string' ||
      !clerkUser.test(payload.sub) ||
      typeof payload.sid !== 'string' ||
      !payload.sid.startsWith('sess_') ||
      (payload.sts !== undefined && payload.sts !== 'active') ||
      payload.act !== undefined
    )
      throw new Error('Clerk session required')
    return payload.sub
  }
}
