import { randomUUID } from 'node:crypto';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import httpProxy from 'http-proxy';
import { GatewayAuthService } from '../auth/gateway-auth.service';
import { GatewayConfigService } from '../config/gateway-config.service';
import {
  GatewayRouteResolver,
  type GatewayNotFound,
  type GatewayRoute,
} from './gateway-route.resolver';

@Injectable()
export class GatewayProxyMiddleware {
  private readonly proxy = httpProxy.createProxyServer({
    changeOrigin: true,
    xfwd: true,
    ignorePath: false,
  });

  constructor(
    private readonly routes: GatewayRouteResolver,
    private readonly auth: GatewayAuthService,
    private readonly config: GatewayConfigService,
  ) {}

  use(request: Request, response: Response, next: NextFunction) {
    const route = this.routes.resolve(request);
    if (!route) {
      next();
      return;
    }
    if (isNotFound(route)) {
      this.writeError(response, 404, 'Ruta no disponible en el API Gateway');
      return;
    }
    if (request.method === 'OPTIONS') {
      response.status(204).end();
      return;
    }
    void this.forward(request, response, route);
  }

  private async forward(
    request: Request,
    response: Response,
    route: GatewayRoute,
  ) {
    const requestId = randomUUID();
    response.setHeader('X-Request-Id', requestId);
    try {
      const claims = await this.auth.authenticate(request, route.isPublic);
      sanitizeIncomingHeaders(request);
      request.url = request.originalUrl || request.url;
      request.headers['x-request-id'] = requestId;
      if (claims) {
        request.headers['x-api-gateway-secret'] = this.config.gatewaySecret;
        request.headers['x-gateway-user-id'] = claims.sub;
        request.headers['x-gateway-user-email'] = claims.email;
        request.headers['x-gateway-user-role'] = claims.role;
        setOptionalHeader(request, 'x-gateway-user-city', claims.city);
        setOptionalHeader(
          request,
          'x-gateway-user-provider-id',
          claims.providerId,
        );
      }
      let timedOut = false;
      const timeout = setTimeout(() => {
        timedOut = true;
        this.writeError(
          response,
          504,
          'El servicio de destino tardó demasiado en responder',
          requestId,
        );
      }, this.config.proxyTimeoutMs);
      this.proxy.web(
        request,
        response,
        {
          target: route.target,
          timeout: this.config.proxyTimeoutMs + 100,
          proxyTimeout: this.config.proxyTimeoutMs + 100,
        },
        (error) => {
          clearTimeout(timeout);
          if (!timedOut) {
            this.writeProxyError(response, error, requestId);
          }
        },
      );
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        this.writeError(response, 401, error.message, requestId);
        return;
      }
      this.writeError(
        response,
        500,
        'No se pudo preparar la solicitud en el API Gateway',
        requestId,
      );
    }
  }

  private writeProxyError(response: Response, error: Error, requestId: string) {
    if (response.headersSent) return;
    const status = isTimeout(error) ? 504 : 502;
    this.writeError(
      response,
      status,
      isTimeout(error)
        ? 'El servicio de destino tardó demasiado en responder'
        : 'No se pudo conectar con el servicio de destino',
      requestId,
    );
  }

  private writeError(
    response: Response,
    status: number,
    message: string,
    requestId?: string,
  ) {
    if (response.headersSent) return;
    if (requestId) response.setHeader('X-Request-Id', requestId);
    response.status(status).json({
      statusCode: status,
      message,
      ...(requestId ? { requestId } : {}),
    });
  }
}

export function sanitizeIncomingHeaders(request: Request) {
  for (const name of Object.keys(request.headers)) {
    const normalized = name.toLowerCase();
    if (
      normalized === 'authorization' ||
      normalized === 'x-api-gateway-secret' ||
      normalized === 'x-petcare-service-secret' ||
      normalized === 'x-booking-internal-secret' ||
      normalized.startsWith('x-gateway-')
    ) {
      delete request.headers[name];
    }
  }
}

function setOptionalHeader(request: Request, name: string, value?: string) {
  if (value) request.headers[name] = value;
}

function isNotFound(
  route: GatewayRoute | GatewayNotFound,
): route is GatewayNotFound {
  return 'notFound' in route;
}

function isTimeout(error: Error & { code?: string }) {
  return (
    error.code === 'ETIMEDOUT' ||
    error.code === 'ESOCKETTIMEDOUT' ||
    error.message.toLowerCase().includes('timeout')
  );
}
