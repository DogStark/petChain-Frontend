import { NestFactory } from '@nestjs/core';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestExpressApplication } from '@nestjs/platform-express';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import helmet from 'helmet';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AppModule } from './app.module';
import { AuditInterceptor } from './audit/audit.interceptor';
import { AuditService } from './audit/audit.service';

const MIN_JWT_SECRET_LENGTH = 32;

/**
 * Fail fast if JWT_SECRET is missing or too weak. A weak/absent secret allows
 * anyone who reads the source to forge tokens, so we refuse to boot.
 */
function validateJwtSecret(): void {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.trim().length === 0) {
    throw new Error(
      'JWT_SECRET is not set. Refusing to start: configure a strong JWT_SECRET (min 32 chars).',
    );
  }
  if (secret.length < MIN_JWT_SECRET_LENGTH) {
    throw new Error(
      `JWT_SECRET is too short (${secret.length} chars). It must be at least ${MIN_JWT_SECRET_LENGTH} characters.`,
    );
  }
  if (new Set(secret).size < 8) {
    throw new Error(
      'JWT_SECRET has insufficient entropy. Use a randomly generated secret with a variety of characters.',
    );
  }
}

async function bootstrap() {
  validateJwtSecret();

  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const configService = app.get(ConfigService);
  const auditService = app.get(AuditService);
  app.useGlobalInterceptors(new AuditInterceptor(auditService));

  // Trust proxy for correct IP address detection

  (app.getHttpAdapter().getInstance() as any).set('trust proxy', true);

  // ── Helmet (security headers) ──────────────────────────────────────────────
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'https:'],
          connectSrc: ["'self'"],
          fontSrc: ["'self'", 'data:'],
          frameAncestors: ["'none'"],
        },
      },
      hsts: {
        maxAge: 31536000,
        includeSubDomains: true,
        preload: true,
      },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    }),
  );

  // ── CORS ───────────────────────────────────────────────────────────────────
  const rawOrigins =
    configService.get<string>('app.corsOrigin') || 'http://localhost:3000';
  const allowedOrigins = rawOrigins.split(',').map((o) => o.trim());

  app.enableCors({
    origin: (origin, callback) => {
      // Allow requests with no origin (mobile apps, curl, server-to-server)
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes(origin) || allowedOrigins.includes('*')) {
        return callback(null, true);
      }
      callback(new Error(`CORS: origin ${origin} not allowed`));
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Api-Key'],
    exposedHeaders: ['X-RateLimit-Limit', 'X-RateLimit-Remaining'],
    credentials: true,
    maxAge: 86400, // preflight cache 24h
  });

  // ── Global validation pipe ─────────────────────────────────────────────────
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
      exceptionFactory: (errors) => {
        const flatten = (
          errs: typeof errors,
          parentPath = '',
        ): Record<string, string[]> => {
          const result: Record<string, string[]> = {};
          for (const err of errs) {
            const path = parentPath ? `${parentPath}.${err.property}` : err.property;
            if (err.constraints) {
              result[path] = Object.values(err.constraints);
            }
            if (err.children && err.children.length > 0) {
              Object.assign(result, flatten(err.children, path));
            }
          }
          return result;
        };
        return new BadRequestException({
          statusCode: 400,
          error: 'Bad Request',
          message: 'Validation failed',
          errors: flatten(errors),
        });
      },
    }),
  );

  // ── Global API prefix ──────────────────────────────────────────────────────
  const apiPrefix = configService.get<string>('app.apiPrefix') || 'api/v1';
  app.setGlobalPrefix(apiPrefix);

  // ── Swagger / OpenAPI ─────────────────────────────────────────────────────
  const swaggerConfig = new DocumentBuilder()
    .setTitle('PetChain API')
    .setDescription('PetChain backend API — endpoints used by the frontend')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup(`${apiPrefix}/docs`, app, document);

  // Write the schema to disk when GENERATE_SCHEMA is set (used by CI / drift check)
  if (process.env.GENERATE_SCHEMA) {
    const outPath = join(process.cwd(), 'openapi.json');
    writeFileSync(outPath, JSON.stringify(document, null, 2));
    console.log(`📄 OpenAPI schema written to ${outPath}`);
  }

  const port = configService.get<number>('app.port') || 3000;
  const server = await app.listen(port);
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;

  console.log(`🚀 Application is running on: http://localhost:${port}`);
  console.log(`📚 API Documentation: http://localhost:${port}/${apiPrefix}`);
}
void bootstrap();
