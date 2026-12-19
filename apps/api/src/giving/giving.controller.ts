import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Put, Req } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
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
import type { AuthUser } from '../common/auth-user';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import {
  CauseListDto,
  ContributionDetailDto,
  ContributionDto,
  ContributionListDto,
  CreateContributionDto,
  CurrenciesDto,
  DeclineContributionDto,
  GivingChannelsDto,
  GivingQueueDto,
  GivingReviewDto,
  MarkPaidDto,
  PaymentInstructionsDto,
  StartedPaymentDto,
  StartPaymentDto,
  UpdateRatesDto
} from './dto/giving.dto';
import { GivingService } from './giving.service';

@ApiTags('giving')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ description: 'No valid session' })
@ApiForbiddenResponse({ description: 'Signed in, but this action is not allowed for this member' })
@Controller('giving')
export class GivingController {
  constructor(private readonly giving: GivingService) {}

  @Get('causes')
  @ApiOperation({ summary: 'Active Sadaqah causes' })
  @ApiOkResponse({ type: CauseListDto })
  causes() {
    return this.giving.causes();
  }

  @Get('instructions')
  @ApiOperation({ summary: 'Published Paybill, Till and bank details for manual giving (null fields are not yet published)' })
  @ApiOkResponse({ type: PaymentInstructionsDto })
  instructions() {
    return this.giving.instructions();
  }

  @Get('channels')
  @ApiOperation({ summary: 'Which automatic payment channels are available (manual giving is always available)' })
  @ApiOkResponse({ type: GivingChannelsDto })
  channels() {
    return this.giving.channels();
  }

  @Get('currencies')
  @ApiOperation({
    summary:
      'The books’ currency (KES), this member’s effective currency, the currencies they may choose and the treasurer’s published KES rates'
  })
  @ApiOkResponse({ type: CurrenciesDto })
  currencies(@CurrentUser() viewer: AuthUser) {
    return this.giving.currencies(viewer);
  }

  @Put('rates')
  @Roles(Role.TREASURER)
  @ApiOperation({
    summary: 'Publish the complete set of KES rates (KES per one unit of each currency); currencies left out are withdrawn (treasurer only)'
  })
  @ApiOkResponse({ type: CurrenciesDto })
  @ApiForbiddenResponse({ description: 'Only the treasurer publishes exchange rates' })
  updateRates(@CurrentUser() actor: AuthUser, @Body() dto: UpdateRatesDto, @Req() req: Request) {
    return this.giving.updateRates(actor, dto, req);
  }

  @Get('contributions/mine')
  @ApiOperation({ summary: 'Your own giving history, newest first, with receipts' })
  @ApiOkResponse({ type: ContributionListDto })
  mine(@CurrentUser() viewer: AuthUser) {
    return this.giving.listMine(viewer);
  }

  @Post('contributions')
  @ApiOperation({ summary: 'Start a gift in one fund: Zakat, a Sadaqah cause or a project' })
  @ApiCreatedResponse({ type: ContributionDto })
  @ApiBadRequestResponse({ description: 'Validation error or fund combination is not allowed' })
  create(@CurrentUser() viewer: AuthUser, @Body() dto: CreateContributionDto) {
    return this.giving.create(viewer, dto);
  }

  @Get('contributions/:id')
  @ApiOperation({
    summary: 'One of your gifts with its latest payment attempt; reconciles a pending payment with the provider first'
  })
  @ApiOkResponse({ type: ContributionDetailDto })
  @ApiNotFoundResponse({ description: 'Contribution not found for this member' })
  detail(@CurrentUser() viewer: AuthUser, @Param('id') id: string) {
    return this.giving.detail(viewer, id);
  }

  @Post('contributions/:id/payments')
  @ApiOperation({
    summary: 'Start an automatic payment attempt: Stripe hosted Checkout (redirectUrl) or an M-Pesa prompt to your phone'
  })
  @ApiCreatedResponse({ type: StartedPaymentDto })
  @ApiBadRequestResponse({ description: 'This gift is not set up for that channel, or the amount is not valid for M-Pesa' })
  @ApiNotFoundResponse({ description: 'Contribution not found for this member' })
  @ApiConflictResponse({ description: 'The gift is already confirmed or under review' })
  startPayment(@CurrentUser() viewer: AuthUser, @Param('id') id: string, @Body() dto: StartPaymentDto) {
    return this.giving.startPayment(viewer, id, dto);
  }

  @Post('contributions/:id/paid')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Say "I have paid" with the M-Pesa or bank reference; the treasurer reviews it next' })
  @ApiOkResponse({ type: ContributionDto })
  @ApiNotFoundResponse({ description: 'Contribution not found for this member' })
  @ApiConflictResponse({ description: 'The gift is already confirmed, under review, or changed' })
  paid(@CurrentUser() viewer: AuthUser, @Param('id') id: string, @Body() dto: MarkPaidDto) {
    return this.giving.markPaid(viewer, id, dto);
  }

  @Get('queue')
  @Roles(Role.TREASURER)
  @ApiOperation({ summary: "Gifts members have marked as paid, awaiting the treasurer's confirmation" })
  @ApiOkResponse({ type: GivingQueueDto })
  queue() {
    return this.giving.queue();
  }

  @Get('review')
  @Roles(Role.TREASURER)
  @ApiOperation({
    summary: 'Payments the automatic channels flagged for review (amount mismatch, duplicate, unattributable), newest first (treasurer only)'
  })
  @ApiOkResponse({ type: GivingReviewDto })
  review() {
    return this.giving.review();
  }

  @Post('contributions/:id/confirm')
  @Roles(Role.TREASURER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Confirm a claimed gift: writes the ledger entry and issues a receipt number (treasurer only)' })
  @ApiOkResponse({ type: ContributionDto })
  @ApiNotFoundResponse({ description: 'Contribution not found' })
  @ApiConflictResponse({ description: 'Contribution is not awaiting confirmation' })
  confirm(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Req() req: Request) {
    return this.giving.confirm(actor, id, req);
  }

  @Post('contributions/:id/decline')
  @Roles(Role.TREASURER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Decline a claimed gift that could not be matched; the member may correct the reference (treasurer only)' })
  @ApiOkResponse({ type: ContributionDto })
  @ApiNotFoundResponse({ description: 'Contribution not found' })
  @ApiConflictResponse({ description: 'Contribution is not awaiting confirmation' })
  decline(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Body() dto: DeclineContributionDto, @Req() req: Request) {
    return this.giving.decline(actor, id, dto, req);
  }
}
