import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  Res
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { CookieOptions, Request, Response } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import type { AuthUser } from '../common/auth-user';
import { ProfileDto } from '../members/dto/profile.dto';
import { AuthService } from './auth.service';
import {
  CompleteRegistrationDto,
  LoginDto,
  RegisterStartDto,
  RegisterVerifyDto,
  RequestLoginOtpDto,
  VerifyLoginOtpDto
} from './dto/auth.dto';
import {
  InviteInfoDto,
  LoginResponseDto,
  LogoutResponseDto,
  OtpSentDto,
  RegistrationTicketDto
} from './dto/auth-response.dto';
import { SESSION_COOKIE } from './session.util';

const ONE_MINUTE = 60_000;

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService
  ) {}

  private cookieOptions(expires?: Date): CookieOptions {
    const production = this.config.getOrThrow<string>('NODE_ENV') === 'production';
    const domain = this.config.get<string>('COOKIE_DOMAIN') || undefined;
    return {
      httpOnly: true,
      secure: production,
      sameSite: 'lax',
      path: '/',
      domain,
      ...(expires ? { expires } : {})
    };
  }

  private setSessionCookie(res: Response, token: string, expiresAt: Date) {
    res.cookie(SESSION_COOKIE, token, this.cookieOptions(expiresAt));
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: ONE_MINUTE } })
  @Get('invitations/:token')
  @ApiOperation({ summary: 'Look up an invitation by its link token' })
  @ApiOkResponse({ type: InviteInfoDto })
  @ApiNotFoundResponse({ description: 'No invitation matches this token' })
  inviteInfo(@Param('token') token: string) {
    return this.auth.getInviteInfo(token);
  }

  @Public()
  @Throttle({ default: { limit: 8, ttl: ONE_MINUTE } })
  @HttpCode(HttpStatus.OK)
  @Post('register/start')
  @ApiOperation({ summary: 'Send a registration code to the invited phone' })
  @ApiOkResponse({ type: OtpSentDto })
  @ApiBadRequestResponse({ description: 'Invitation withdrawn, used or expired' })
  @ApiNotFoundResponse({ description: 'No invitation matches this token' })
  startRegistration(@Body() dto: RegisterStartDto) {
    return this.auth.startRegistration(dto.inviteToken);
  }

  @Public()
  @Throttle({ default: { limit: 12, ttl: ONE_MINUTE } })
  @HttpCode(HttpStatus.OK)
  @Post('register/verify')
  @ApiOperation({ summary: 'Verify the registration code and receive a short-lived ticket' })
  @ApiOkResponse({ type: RegistrationTicketDto })
  @ApiBadRequestResponse({ description: 'Wrong, expired or already-used code' })
  verifyRegistration(@Body() dto: RegisterVerifyDto) {
    return this.auth.verifyRegistration(dto.inviteToken, dto.code);
  }

  @Public()
  @Throttle({ default: { limit: 8, ttl: ONE_MINUTE } })
  @HttpCode(HttpStatus.OK)
  @Post('register/complete')
  @ApiOperation({ summary: 'Set a password and submit the profile for committee approval' })
  @ApiOkResponse({ type: ProfileDto })
  @ApiBadRequestResponse({ description: 'Registration ticket expired or invalid' })
  @ApiConflictResponse({ description: 'Phone number or email already belongs to a member' })
  completeRegistration(@Body() dto: CompleteRegistrationDto) {
    return this.auth.completeRegistration(dto);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: ONE_MINUTE } })
  @HttpCode(HttpStatus.OK)
  @Post('login')
  @ApiOperation({ summary: 'Sign in with phone and password; sets the HttpOnly session cookie' })
  @ApiOkResponse({
    type: LoginResponseDto,
    headers: { 'Set-Cookie': { description: 'HttpOnly session cookie', schema: { type: 'string' } } }
  })
  @ApiUnauthorizedResponse({ description: 'Phone number or password is not correct' })
  @ApiForbiddenResponse({ description: 'Membership is pending, rejected or suspended' })
  async login(@Body() dto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { user, session } = await this.auth.login(dto, req);
    this.setSessionCookie(res, session.token, session.expiresAt);
    return { user };
  }

  @Public()
  @Throttle({ default: { limit: 6, ttl: ONE_MINUTE } })
  @HttpCode(HttpStatus.OK)
  @Post('login/otp')
  @ApiOperation({ summary: 'Send a one-time sign-in code to an active member' })
  @ApiOkResponse({ type: OtpSentDto })
  requestLoginOtp(@Body() dto: RequestLoginOtpDto) {
    return this.auth.requestLoginOtp(dto.phone);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: ONE_MINUTE } })
  @HttpCode(HttpStatus.OK)
  @Post('login/otp/verify')
  @ApiOperation({ summary: 'Sign in with a one-time code; sets the HttpOnly session cookie' })
  @ApiOkResponse({ type: LoginResponseDto })
  @ApiBadRequestResponse({ description: 'Wrong, expired or already-used code' })
  async verifyLoginOtp(
    @Body() dto: VerifyLoginOtpDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response
  ) {
    const { user, session } = await this.auth.verifyLoginOtp(dto.phone, dto.code, req);
    this.setSessionCookie(res, session.token, session.expiresAt);
    return { user };
  }

  @Public()
  @HttpCode(HttpStatus.OK)
  @Post('logout')
  @ApiOperation({ summary: 'Revoke the current session and clear the cookie' })
  @ApiOkResponse({ type: LogoutResponseDto })
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    res.clearCookie(SESSION_COOKIE, this.cookieOptions());
    return this.auth.logout(req);
  }

  @Get('me')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'The signed-in member’s own profile' })
  @ApiOkResponse({ type: ProfileDto })
  @ApiUnauthorizedResponse({ description: 'No valid session' })
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user.id);
  }
}
