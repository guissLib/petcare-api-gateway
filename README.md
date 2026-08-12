# PetCare API Gateway

Punto de entrada público de PetCare. El frontend consume únicamente este
servicio; el gateway valida el JWT, agrega una identidad interna confiable y
enruta cada petición al bounded context correspondiente.

## Ejecución

1. Copia `.env.example` a `.env`.
2. Configura `AUTH_JWT_SECRET` con el mismo valor usado por
   `petcare-backend`.
3. Configura el mismo `API_GATEWAY_SECRET` en gateway, backend y
   `booking-service`.
4. Inicia:

```bash
npm install
npm run start:dev
```

El gateway escucha por defecto en `http://localhost:3000`. La API pública está
en `http://localhost:3000/api` y Swagger en
`http://localhost:3000/api-docs`.

## Enrutamiento

- Backend: autenticación, usuarios, mascotas, proveedores, promociones,
  mapas, notificaciones y health.
- Booking: cotización, creación, consulta, estados, recordatorios y checkout.
- Las rutas `/api/internal/*`, Swagger interno y secretos de servicio nunca se
  exponen mediante el gateway.

El gateway conserva las rutas `/api` existentes, por lo que el frontend no
necesita conocer los puertos internos `3005` y `3011`.

## Seguridad y resiliencia

- `Authorization: Bearer <accessToken>` se valida en el gateway.
- `x-gateway-*` y secretos internos enviados por el cliente se eliminan.
- Los claims validados se envían a los servicios únicamente con
  `API_GATEWAY_SECRET`.
- Se preservan cuerpos JSON, multipart y respuestas binarias.
- Los errores de conexión se traducen a `502` y los timeouts a `504`.
- `X-Request-Id` se agrega a cada petición proxyada.

## Validación

```bash
npm run lint
npm test
npm run build
```
