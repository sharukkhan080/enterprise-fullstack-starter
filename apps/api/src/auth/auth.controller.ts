import { Body, Controller, Get, HttpCode, Post, Res, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';
import type { Response } from 'express';
import type { Env } from '../config';
import { PrismaService } from '../prisma/prisma.service';
import { SESSION_COOKIE, type AuthUser } from './auth.types';
import { CurrentUser, Public } from './decorators';
import { DUMMY_HASH, verifyPassword } from './password';
import { SessionService } from './session.service';

/** Read at request time; the value was validated at startup (config.ts). */
function loginAttemptsPerMinute(): number {
  return Number(process.env['LOGIN_ATTEMPTS_PER_MINUTE'] ?? 5);
}

export class LoginDto {
  /** @example "erin.employee@example.com" */
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  password!: string;
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  private readonly secure: boolean;

  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
    config: ConfigService<Env, true>,
  ) {
    this.secure = config.get('NODE_ENV', { infer: true }) === 'production';
  }

  /** Signs in and sets the session cookie. Attempts are limited per client (LOGIN_ATTEMPTS_PER_MINUTE, default 5). */
  @Public()
  @Throttle({ default: { limit: loginAttemptsPerMinute, ttl: 60_000 } })
  @Post('login')
  @HttpCode(200)
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) res: Response): Promise<AuthUser> {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email.toLowerCase() } });
    // Same work whether or not the account exists, and one message for both failures.
    const ok = await verifyPassword(dto.password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok || !user.active)
      throw new UnauthorizedException('Email or password is incorrect');

    res.cookie(SESSION_COOKIE, await this.sessions.sign(user.id, user.sessionVersion), {
      httpOnly: true,
      sameSite: 'strict',
      secure: this.secure,
      path: '/',
      maxAge: this.sessions.minutes * 60_000,
    });
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      managerId: user.managerId,
    };
  }

  /**
   * Signs out everywhere: the session version is bumped, so this token and any
   * copy of it (or another device's) stop working at once, not at expiry.
   */
  @Post('logout')
  @HttpCode(204)
  async logout(
    @CurrentUser() user: AuthUser,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.prisma.user.update({
      where: { id: user.id },
      data: { sessionVersion: { increment: 1 } },
    });
    res.clearCookie(SESSION_COOKIE, { path: '/' });
  }

  /** The signed-in user. */
  @Get('me')
  me(@CurrentUser() user: AuthUser): AuthUser {
    return user;
  }
}
