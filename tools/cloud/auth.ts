import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from 'jose'
import { clerkUser } from '../../src/core/cloudProtocol.ts'

export type Authenticate = (token: string) => Promise<string>
export class InvalidSession extends Error {}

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
    }).catch((error: unknown) => {
      // Only a rejected credential requires another sign-in. A timeout,
      // unusable key set or other issuer failure must remain retryable.
      if (
        error instanceof errors.JWTExpired ||
        error instanceof errors.JWTClaimValidationFailed ||
        error instanceof errors.JWTInvalid ||
        error instanceof errors.JWSInvalid ||
        error instanceof errors.JWSSignatureVerificationFailed ||
        error instanceof errors.JOSEAlgNotAllowed ||
        error instanceof errors.JOSENotSupported ||
        error instanceof errors.JWKSNoMatchingKey
      )
        throw new InvalidSession()
      throw error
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
      throw new InvalidSession()
    return payload.sub
  }
}
