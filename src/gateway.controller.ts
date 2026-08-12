import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';

@ApiTags('Gateway')
@Controller()
export class GatewayController {
  @Get()
  @ApiOperation({ summary: 'Estado del API Gateway' })
  @ApiResponse({ status: 200, description: 'Gateway disponible' })
  getStatus() {
    return {
      service: 'api-gateway',
      status: 'ok',
      timestamp: new Date().toISOString(),
    };
  }

  @Get('health')
  @ApiOperation({ summary: 'Health check del API Gateway' })
  @ApiResponse({ status: 200, description: 'Gateway disponible' })
  getHealth() {
    return {
      service: 'api-gateway',
      status: 'ok',
      timestamp: new Date().toISOString(),
    };
  }
}
