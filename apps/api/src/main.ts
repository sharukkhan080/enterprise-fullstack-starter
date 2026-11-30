import './instrument';
import { ConsoleLogger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, {
    // Structured JSON logs in production, readable logs locally.
    logger: new ConsoleLogger({ json: process.env['NODE_ENV'] === 'production' }),
  });
  configureApp(app);
  const port = Number(process.env['PORT'] ?? 3000);
  await app.listen(port);
  new ConsoleLogger('Bootstrap').log(`API on http://localhost:${port}/api (docs: /api/docs)`);
}

void bootstrap();
