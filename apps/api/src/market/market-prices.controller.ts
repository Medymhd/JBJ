import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Put, Query, Req } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse
} from '@nestjs/swagger';
import { Role } from '@prisma/client';
import type { Request } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import type { AuthUser } from '../common/auth-user';
import {
  ListMarketPriceHistoryQueryDto,
  MarketPriceSnapshotDto,
  MarketPricesDto,
  MarketRefreshResultDto,
  SetMarketPriceOverrideDto
} from './dto/market.dto';
import { MarketPricesService } from './market-prices.service';

@ApiTags('market-prices')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ description: 'No valid session' })
@ApiForbiddenResponse({ description: 'Signed in, but this role is not allowed to do that' })
@Controller('market-prices')
export class MarketPricesController {
  constructor(private readonly prices: MarketPricesService) {}

  @Get()
  @ApiOperation({
    summary:
      'Latest daily gold/silver prices in KES per gram and offered FX rates in KES per unit, with source, date and override details'
  })
  @ApiOkResponse({ type: MarketPricesDto })
  current() {
    return this.prices.view();
  }

  @Post('refresh')
  @Roles(Role.TREASURER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Fetch the FX and metal feeds now; existing snapshots stay in history (treasurer only)' })
  @ApiOkResponse({ type: MarketRefreshResultDto })
  refresh(@CurrentUser() actor: AuthUser, @Req() req: Request) {
    return this.prices.refreshNow(actor.id, req);
  }

  @Put('overrides/:asset')
  @Roles(Role.TREASURER)
  @ApiOperation({
    summary: 'Set an indicative price for GOLD, SILVER or a currency code; it takes precedence until cleared (treasurer only)'
  })
  @ApiOkResponse({ type: MarketPricesDto })
  @ApiBadRequestResponse({ description: 'Unknown asset or invalid price' })
  setOverride(
    @CurrentUser() actor: AuthUser,
    @Param('asset') asset: string,
    @Body() dto: SetMarketPriceOverrideDto,
    @Req() req: Request
  ) {
    return this.prices.setOverride(actor.id, asset, dto, req);
  }

  @Delete('overrides/:asset')
  @Roles(Role.TREASURER)
  @ApiOperation({ summary: 'Clear a treasurer-set indicative price so automatic prices apply again (treasurer only)' })
  @ApiOkResponse({ type: MarketPricesDto })
  @ApiNotFoundResponse({ description: 'No override set for that asset' })
  clearOverride(@CurrentUser() actor: AuthUser, @Param('asset') asset: string, @Req() req: Request) {
    return this.prices.clearOverride(actor.id, asset, req);
  }

  @Get('history')
  @Roles(Role.TREASURER)
  @ApiOperation({ summary: 'Recent feed snapshots, newest first (treasurer only)' })
  @ApiOkResponse({ type: [MarketPriceSnapshotDto] })
  history(@Query() query: ListMarketPriceHistoryQueryDto) {
    return this.prices.history(query.asset, query.limit ?? 20);
  }
}
