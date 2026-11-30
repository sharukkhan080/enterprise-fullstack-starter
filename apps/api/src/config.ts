import { plainToInstance, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';

/** Environment variables, validated once at startup: a bad config fails fast. */
export class Env {
  @IsIn(['development', 'test', 'production'])
  NODE_ENV: 'development' | 'test' | 'production' = 'development';

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT = 3000;

  @IsString()
  DATABASE_URL!: string;

  /** Signs session tokens. Long enough that it cannot be guessed. */
  @IsString()
  @MinLength(32)
  JWT_SECRET!: string;

  @IsUrl({ require_tld: false, require_protocol: true })
  WEB_ORIGIN = 'http://localhost:4200';

  /** Session length in minutes. */
  @Type(() => Number)
  @IsInt()
  @Min(5)
  @Max(24 * 60)
  SESSION_MINUTES = 480;

  /** Sign-in attempts allowed per client per minute (brute-force protection). */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  LOGIN_ATTEMPTS_PER_MINUTE = 5;

  @IsOptional()
  @IsUrl({ require_tld: false, require_protocol: true })
  OTEL_EXPORTER_OTLP_ENDPOINT?: string;
}

export function validateEnv(raw: Record<string, unknown>): Env {
  const env = plainToInstance(Env, raw, { enableImplicitConversion: false });
  const errors = validateSync(env, { skipMissingProperties: false, whitelist: false });
  if (errors.length > 0) {
    const detail = errors.map(
      (e) => `${e.property}: ${Object.values(e.constraints ?? {}).join(', ')}`,
    );
    throw new Error(`Invalid environment:\n  ${detail.join('\n  ')}`);
  }
  return env;
}
