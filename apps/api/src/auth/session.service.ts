import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { jwtVerify, SignJWT } from 'jose';
import type { Env } from '../config';

/** Signed session tokens (HS256 JWT) carried in an httpOnly cookie. */
@Injectable()
export class SessionService {
  private readonly key: Uint8Array;
  readonly minutes: number;

  constructor(config: ConfigService<Env, true>) {
    this.key = new TextEncoder().encode(config.get('JWT_SECRET', { infer: true }));
    this.minutes = config.get('SESSION_MINUTES', { infer: true });
  }

  sign(userId: string, sessionVersion: number): Promise<string> {
    return new SignJWT({ sv: sessionVersion })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(userId)
      .setIssuedAt()
      .setExpirationTime(`${this.minutes}m`)
      .sign(this.key);
  }

  /**
   * The user id and session version, or null when the token is missing, forged
   * or expired. The caller compares the version with the user's current one, so
   * a token from before a logout is refused.
   */
  async verify(
    token: string | undefined,
  ): Promise<{ userId: string; sessionVersion: number } | null> {
    if (!token) return null;
    try {
      const { payload } = await jwtVerify(token, this.key, { algorithms: ['HS256'] });
      if (typeof payload.sub !== 'string' || typeof payload['sv'] !== 'number') return null;
      return { userId: payload.sub, sessionVersion: payload['sv'] };
    } catch {
      return null;
    }
  }
}
