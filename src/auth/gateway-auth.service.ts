import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';

export type GatewayRole = 'pet-owner' | 'provider' | 'administrator';

export interface GatewayUserClaims {
  sub: string;
  email: string;
  role: GatewayRole;
  city?: string;
  providerId?: string;
}

@Injectable()
export class GatewayAuthService {
  constructor(private readonly jwt: JwtService) {}

  async authenticate(request: Request, isPublic: boolean) {
    if (isPublic) return undefined;

    const authorization = request.headers.authorization;
    if (!authorization?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Token de acceso requerido');
    }

    const token = authorization.slice('Bearer '.length).trim();
    if (!token) {
      throw new UnauthorizedException('Token de acceso requerido');
    }

    try {
      const claims =
        await this.jwt.verifyAsync<Partial<GatewayUserClaims>>(token);
      if (
        typeof claims.sub !== 'string' ||
        !claims.sub ||
        typeof claims.email !== 'string' ||
        !claims.email ||
        !isGatewayRole(claims.role)
      ) {
        throw new Error('Invalid claims');
      }
      return {
        sub: claims.sub,
        email: claims.email,
        role: claims.role,
        city: optionalString(claims.city),
        providerId: optionalString(claims.providerId),
      } satisfies GatewayUserClaims;
    } catch {
      throw new UnauthorizedException('Token de acceso inválido o expirado');
    }
  }
}

function isGatewayRole(value: unknown): value is GatewayRole {
  return (
    value === 'pet-owner' || value === 'provider' || value === 'administrator'
  );
}

function optionalString(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}
