import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { GatewayAuthService } from './auth/gateway-auth.service';
import { GatewayConfigModule } from './config/gateway-config.module';
import { GatewayConfigService } from './config/gateway-config.service';
import { GatewayController } from './gateway.controller';
import { GatewayProxyMiddleware } from './proxy/gateway-proxy.middleware';
import { GatewayRouteResolver } from './proxy/gateway-route.resolver';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
    }),
    GatewayConfigModule,
    JwtModule.registerAsync({
      imports: [GatewayConfigModule],
      inject: [GatewayConfigService],
      useFactory: (config: GatewayConfigService) => ({
        secret: config.authJwtSecret,
      }),
    }),
  ],
  controllers: [GatewayController],
  providers: [GatewayAuthService, GatewayRouteResolver, GatewayProxyMiddleware],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(GatewayProxyMiddleware).forRoutes('*');
  }
}
