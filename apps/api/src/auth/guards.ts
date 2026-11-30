import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { Env } from '../config';
import type { Role } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SESSION_COOKIE } from './auth.types';
import { IS_PUBLIC, ROLES } from './decorators';
import { SessionService } from './session.service';

const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Cross-site request forgery: the session cookie is SameSite=Strict, and as a
 * second check a state-changing request that carries an Origin header must come
 * from the web app's origin. (Non-browser clients send no Origin and hold no
 * victim's cookie.)
 */
@Injectable()
export class OriginGuard implements CanActivate {
  private readonly origin: string;
  constructor(config: ConfigService<Env, true>) {
    this.origin = config.get('WEB_ORIGIN', { infer: true }).replace(/\/+$/, '');
  }

  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest<Request>();
    const origin = req.header('origin');
    if (UNSAFE.has(req.method) && origin && origin !== this.origin) {
      throw new ForbiddenException('Cross-site request refused');
    }
    return true;
  }
}

/**
 * Authentication for every route not marked @Public(). The user is loaded on
 * each request, so deactivating someone or changing their role takes effect at
 * once rather than when their token expires.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()])) {
      return true;
    }
    const req = ctx.switchToHttp().getRequest<Request>();
    const cookies = (req.cookies ?? {}) as Record<string, string | undefined>;
    const session = await this.sessions.verify(cookies[SESSION_COOKIE]);
    const user = session
      ? await this.prisma.user.findUnique({
          where: { id: session.userId },
          select: {
            id: true,
            email: true,
            name: true,
            role: true,
            managerId: true,
            active: true,
            sessionVersion: true,
          },
        })
      : null;
    if (!user?.active || user.sessionVersion !== session?.sessionVersion) {
      throw new UnauthorizedException('Sign in to continue');
    }
    req.user = {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      managerId: user.managerId,
    };
    return true;
  }
}

/** Role-based access control for handlers marked @Roles(...). */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (!roles) return true;
    const user = ctx.switchToHttp().getRequest<Request>().user;
    if (!user || !roles.includes(user.role)) {
      throw new ForbiddenException('Your role does not allow this action');
    }
    return true;
  }
}
