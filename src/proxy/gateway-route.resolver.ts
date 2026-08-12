import { Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { GatewayConfigService } from '../config/gateway-config.service';

export interface GatewayRoute {
  readonly target: string;
  readonly isPublic: boolean;
}

export interface GatewayNotFound {
  readonly notFound: true;
}

@Injectable()
export class GatewayRouteResolver {
  constructor(private readonly config: GatewayConfigService) {}

  resolve(request: Request): GatewayRoute | GatewayNotFound | undefined {
    const path = pathname(request);
    if (path !== '/api' && !path.startsWith('/api/')) return undefined;

    if (path.startsWith('/api/internal') || path.includes('/api-docs')) {
      return { notFound: true };
    }

    if (isBookingRoute(path)) {
      return {
        target: this.config.bookingServiceUrl,
        isPublic: request.method === 'OPTIONS',
      };
    }

    if (isBackendRoute(path)) {
      return {
        target: this.config.backendUrl,
        isPublic: isPublicBackendRoute(request.method, path),
      };
    }

    return { notFound: true };
  }
}

export function pathname(request: Request) {
  return (
    (request.originalUrl || request.url).split('?')[0].replace(/\/+$/, '') ||
    '/'
  );
}

function isBookingRoute(path: string) {
  return (
    /^\/api\/booking-context(?:\/.*)?$/.test(path) ||
    /^\/api\/users\/[^/]+\/bookings(?:\/quote)?$/.test(path) ||
    /^\/api\/bookings(?:\/.*)?$/.test(path)
  );
}

function isBackendRoute(path: string) {
  return (
    /^\/api\/auth(?:\/.*)?$/.test(path) ||
    /^\/api\/users(?:\/.*)?$/.test(path) ||
    /^\/api\/providers(?:\/.*)?$/.test(path) ||
    /^\/api\/pets(?:\/.*)?$/.test(path) ||
    /^\/api\/promotions(?:\/.*)?$/.test(path) ||
    /^\/api\/maps(?:\/.*)?$/.test(path) ||
    /^\/api\/notifications(?:\/.*)?$/.test(path) ||
    path === '/api/health'
  );
}

function isPublicBackendRoute(method: string, path: string) {
  return (
    method === 'OPTIONS' ||
    (method === 'POST' && path === '/api/auth/login') ||
    (method === 'POST' && path === '/api/users') ||
    (method === 'GET' && path === '/api/health')
  );
}
