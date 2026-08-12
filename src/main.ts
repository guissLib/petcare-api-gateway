import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { GatewayConfigService } from './config/gateway-config.service';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    bodyParser: false,
  });
  const config = app.get(GatewayConfigService);

  app.enableCors({
    origin: config.corsOrigins,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Accept',
      'Authorization',
      'Content-Type',
      'Idempotency-Key',
    ],
    exposedHeaders: ['Content-Disposition', 'X-Request-Id'],
  });

  const swaggerConfig = new DocumentBuilder()
    .setTitle('PetCare API Gateway')
    .setDescription(
      'Punto de entrada público para autenticación, usuarios, mascotas, proveedores, reservas, promociones, mapas y pagos.',
    )
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  SwaggerModule.setup(
    'api-docs',
    app,
    SwaggerModule.createDocument(app, swaggerConfig),
    {
      jsonDocumentUrl: 'api-docs/openapi.json',
      customSiteTitle: 'PetCare API Gateway Docs',
    },
  );

  await app.listen(config.port);
}

void bootstrap();
