import { Injectable } from '@nestjs/common';

export interface GatewayConfig {
  readonly port: number;
  readonly backendUrl: string;
  readonly bookingServiceUrl: string;
  readonly authJwtSecret: string;
  readonly gatewaySecret: string;
  readonly corsOrigins: string[];
  readonly proxyTimeoutMs: number;
  readonly nodeEnv: string;
}

@Injectable()
export class GatewayConfigService {
  readonly values: GatewayConfig = readConfig();

  get port() {
    return this.values.port;
  }

  get backendUrl() {
    return this.values.backendUrl;
  }

  get bookingServiceUrl() {
    return this.values.bookingServiceUrl;
  }

  get authJwtSecret() {
    return this.values.authJwtSecret;
  }

  get gatewaySecret() {
    return this.values.gatewaySecret;
  }

  get corsOrigins() {
    return this.values.corsOrigins;
  }

  get proxyTimeoutMs() {
    return this.values.proxyTimeoutMs;
  }
}

function readConfig(): GatewayConfig {
  const nodeEnv = process.env.NODE_ENV?.trim() || 'development';
  return {
    port: positiveInteger(process.env.PORT, 3000, 'PORT'),
    backendUrl: serviceUrl(
      process.env.PETCARE_BACKEND_URL,
      'http://localhost:3005',
      'PETCARE_BACKEND_URL',
    ),
    bookingServiceUrl: serviceUrl(
      process.env.BOOKING_SERVICE_URL,
      'http://localhost:3011',
      'BOOKING_SERVICE_URL',
    ),
    authJwtSecret: secret(
      process.env.AUTH_JWT_SECRET,
      'petcare-local-development-secret-change-me',
      'AUTH_JWT_SECRET',
      nodeEnv,
    ),
    gatewaySecret: secret(
      process.env.API_GATEWAY_SECRET,
      'petcare-api-gateway-local-development-secret-change-me',
      'API_GATEWAY_SECRET',
      nodeEnv,
    ),
    corsOrigins: origins(process.env.CORS_ORIGINS),
    proxyTimeoutMs: positiveInteger(
      process.env.PROXY_TIMEOUT_MS,
      15_000,
      'PROXY_TIMEOUT_MS',
    ),
    nodeEnv,
  };
}

function serviceUrl(
  value: string | undefined,
  fallback: string,
  field: string,
) {
  const raw = value?.trim() || fallback;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error(`${field} debe ser una URL válida`);
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error(`${field} debe usar http o https`);
  }
  const path = parsed.pathname.replace(/\/+$/, '').replace(/\/api$/, '');
  return `${parsed.origin}${path}`;
}

function secret(
  value: string | undefined,
  fallback: string,
  field: string,
  nodeEnv: string,
) {
  const configured =
    value?.trim() || (nodeEnv === 'production' ? '' : fallback);
  if (!configured) {
    throw new Error(`Falta ${field}`);
  }
  if (nodeEnv === 'production' && configured.length < 32) {
    throw new Error(`${field} debe tener al menos 32 caracteres`);
  }
  return configured;
}

function origins(value: string | undefined) {
  return (value?.trim() || 'http://localhost:3002')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

function positiveInteger(
  value: string | undefined,
  fallback: number,
  field: string,
) {
  const parsed = value?.trim() ? Number(value) : fallback;
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${field} debe ser un entero positivo`);
  }
  return parsed;
}
