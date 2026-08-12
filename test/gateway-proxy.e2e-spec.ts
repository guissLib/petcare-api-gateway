import { NestFactory } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { createServer } from 'node:http';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { GatewayConfigService } from '../src/config/gateway-config.service';

describe('Gateway proxy (e2e)', () => {
  const jwtSecret = 'gateway-e2e-jwt-secret-with-more-than-32-chars';
  const gatewaySecret = 'gateway-e2e-trust-secret-with-more-than-32-chars';
  const originalEnvironment = {
    NODE_ENV: process.env.NODE_ENV,
    PETCARE_BACKEND_URL: process.env.PETCARE_BACKEND_URL,
    BOOKING_SERVICE_URL: process.env.BOOKING_SERVICE_URL,
    AUTH_JWT_SECRET: process.env.AUTH_JWT_SECRET,
    API_GATEWAY_SECRET: process.env.API_GATEWAY_SECRET,
    CORS_ORIGINS: process.env.CORS_ORIGINS,
    PROXY_TIMEOUT_MS: process.env.PROXY_TIMEOUT_MS,
  };
  let backend: Server;
  let booking: Server;
  let gateway: Awaited<ReturnType<typeof NestFactory.create>>;
  let backendCalls: string[];
  let bookingCalls: string[];

  beforeAll(async () => {
    backendCalls = [];
    bookingCalls = [];
    process.env.NODE_ENV = 'test';
    process.env.AUTH_JWT_SECRET = jwtSecret;
    process.env.API_GATEWAY_SECRET = gatewaySecret;
    process.env.CORS_ORIGINS = 'http://localhost:3002';
    process.env.PROXY_TIMEOUT_MS = '50';

    backend = await startUpstream(async (incoming, response) => {
      backendCalls.push(incoming.url ?? '');
      const body = await readBody(incoming);
      if (incoming.url?.includes('slow=true')) {
        await delay(200);
      }
      if (
        incoming.method === 'GET' &&
        incoming.url === '/api/pets/pet-1/vaccinations/v1/document'
      ) {
        response.writeHead(200, {
          'Content-Type': 'application/pdf',
          'Content-Disposition': 'attachment; filename="vaccination.pdf"',
        });
        response.end(Buffer.from('mock-pdf'));
        return;
      }
      writeJson(response, {
        service: 'backend',
        path: incoming.url,
        body: body.toString(),
        contentType: incoming.headers['content-type'] ?? null,
        bodyBytes: body.length,
        authorization: incoming.headers.authorization ?? null,
      });
    });
    booking = await startUpstream((incoming, response) => {
      bookingCalls.push(incoming.url ?? '');
      writeJson(response, {
        service: 'booking',
        path: incoming.url,
        gatewaySecret: incoming.headers['x-api-gateway-secret'] ?? null,
        userId: incoming.headers['x-gateway-user-id'] ?? null,
        authorization: incoming.headers.authorization ?? null,
      });
    });

    process.env.PETCARE_BACKEND_URL = `http://127.0.0.1:${port(backend)}`;
    process.env.BOOKING_SERVICE_URL = `http://127.0.0.1:${port(booking)}`;

    gateway = await NestFactory.create(AppModule, { bodyParser: false });
    const config = gateway.get(GatewayConfigService);
    gateway.enableCors({
      origin: config.corsOrigins,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: [
        'Accept',
        'Authorization',
        'Content-Type',
        'Idempotency-Key',
      ],
    });
    await gateway.init();
  });

  afterAll(async () => {
    await gateway?.close();
    await closeServer(backend);
    await closeServer(booking);
    restoreEnvironment(originalEnvironment);
  });

  it('routes booking paths before generic backend user paths', async () => {
    const response = await request(httpApp(gateway))
      .post('/api/users/user-1/bookings/quote')
      .set('Authorization', `Bearer ${token(jwtSecret)}`)
      .send({ petId: 'pet-1' })
      .expect(200);

    expect(response.body).toEqual({
      service: 'booking',
      path: '/api/users/user-1/bookings/quote',
      gatewaySecret,
      userId: 'user-1',
      authorization: null,
    });
  });

  it('routes the resilient booking context catalog to Booking', async () => {
    const response = await request(httpApp(gateway))
      .get('/api/booking-context/providers')
      .set('Authorization', `Bearer ${token(jwtSecret)}`)
      .expect(200);

    expect(response.body).toEqual({
      service: 'booking',
      path: '/api/booking-context/providers',
      gatewaySecret,
      userId: 'user-1',
      authorization: null,
    });
  });

  it('rejects protected requests before contacting an upstream', async () => {
    const callsBefore = backendCalls.length;

    await request(httpApp(gateway)).get('/api/providers').expect(401);

    expect(backendCalls).toHaveLength(callsBefore);
  });

  it('keeps login public while routing it to the backend', async () => {
    const response = await request(httpApp(gateway))
      .post('/api/auth/login')
      .send({ email: 'owner@example.com', password: 'safe-password' })
      .expect(200);

    expect(response.body).toEqual(
      expect.objectContaining({
        service: 'backend',
        path: '/api/auth/login',
        authorization: null,
      }),
    );
  });

  it('forwards JSON bodies and preserves the public registration route', async () => {
    const response = await request(httpApp(gateway))
      .post('/api/users')
      .send({ email: 'new-owner@example.com', password: 'safe-password' })
      .expect(200);

    expect(response.body).toEqual(
      expect.objectContaining({
        service: 'backend',
        path: '/api/users',
        body: JSON.stringify({
          email: 'new-owner@example.com',
          password: 'safe-password',
        }),
        authorization: null,
      }),
    );
  });

  it('forwards multipart uploads without parsing them in the gateway', async () => {
    const response = await request(httpApp(gateway))
      .post('/api/pets/pet-1/vaccinations')
      .set('Authorization', `Bearer ${token(jwtSecret)}`)
      .attach('document', Buffer.from('mock-pdf'), {
        filename: 'vaccination.pdf',
        contentType: 'application/pdf',
      })
      .expect(200);

    const body = response.body as unknown as {
      service: string;
      contentType: string;
      bodyBytes: number;
    };
    expect(body.service).toBe('backend');
    expect(body.contentType).toMatch(/^multipart\/form-data; boundary=/);
    expect(body.bodyBytes).toBeGreaterThan(0);
  });

  it('preserves binary responses and response headers', async () => {
    const response = await request(httpApp(gateway))
      .get('/api/pets/pet-1/vaccinations/v1/document')
      .set('Authorization', `Bearer ${token(jwtSecret)}`)
      .expect(200);

    expect(response.headers['content-type']).toMatch(/^application\/pdf/);
    expect(response.headers['content-disposition']).toContain(
      'vaccination.pdf',
    );
    expect(response.body).toEqual(Buffer.from('mock-pdf'));
  });

  it('routes mock checkout to Booking with trusted identity', async () => {
    const response = await request(httpApp(gateway))
      .post('/api/bookings/booking-1/payments/mock')
      .set('Authorization', `Bearer ${token(jwtSecret)}`)
      .send({
        cardholderName: 'PetCare Owner',
        cardNumber: '4111111111111111',
        expiryMonth: 12,
        expiryYear: 2030,
        cvv: '123',
      })
      .expect(200);

    expect(response.body).toEqual({
      service: 'booking',
      path: '/api/bookings/booking-1/payments/mock',
      gatewaySecret,
      userId: 'user-1',
      authorization: null,
    });
  });

  it('handles CORS preflight at the gateway', async () => {
    const response = await request(httpApp(gateway))
      .options('/api/providers')
      .set('Origin', 'http://localhost:3002')
      .set('Access-Control-Request-Method', 'GET')
      .expect(204);

    expect(response.headers['access-control-allow-origin']).toBe(
      'http://localhost:3002',
    );
  });

  it('maps an upstream timeout to 504', async () => {
    await request(httpApp(gateway))
      .get('/api/providers?slow=true')
      .set('Authorization', `Bearer ${token(jwtSecret)}`)
      .expect(504);
  });
});

function token(secret: string) {
  return new JwtService({ secret }).sign({
    sub: 'user-1',
    email: 'owner@example.com',
    role: 'pet-owner',
    city: 'La Paz',
  });
}

async function startUpstream(
  handler: (
    request: IncomingMessage,
    response: ServerResponse,
  ) => void | Promise<void>,
) {
  const server = createServer((incoming, response) => {
    void handler(incoming, response);
  });
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  return server;
}

function port(server: Server) {
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Upstream server did not expose a TCP port');
  }
  return address.port;
}

async function readBody(request: IncomingMessage) {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    const value = chunk as Uint8Array | string;
    chunks.push(Buffer.isBuffer(value) ? value : Buffer.from(value));
  }
  return Buffer.concat(chunks);
}

function httpApp(application: { getHttpServer: () => unknown }) {
  return application.getHttpServer() as Server;
}

function writeJson(response: ServerResponse, body: object) {
  const payload = JSON.stringify(body);
  response.writeHead(200, { 'Content-Type': 'application/json' });
  response.end(payload);
}

function delay(milliseconds: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

async function closeServer(server: Server | undefined) {
  if (!server?.listening) return;
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

function restoreEnvironment(environment: Record<string, string | undefined>) {
  for (const [key, value] of Object.entries(environment)) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
}
