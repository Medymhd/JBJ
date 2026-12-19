import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { CookieOptions, Request, Response } from 'express';
import { SESSION_COOKIE } from '../auth/session.util';
import { Public } from '../common/decorators/public.decorator';
import { ShowcaseLoginDto } from './dto/showcase-login.dto';
import { ShowcaseService } from './showcase.service';

/** Showroom-only routes; compiled into the showcase build, never the production build. */
@Controller('showcase')
export class ShowcaseController {
  constructor(
    private readonly showcase: ShowcaseService,
    private readonly config: ConfigService
  ) {}

  private cookieOptions(expires: Date): CookieOptions {
    const production = this.config.getOrThrow<string>('NODE_ENV') === 'production';
    const domain = this.config.get<string>('COOKIE_DOMAIN') || undefined;
    return {
      httpOnly: true,
      secure: production,
      sameSite: 'lax',
      path: '/',
      domain,
      expires
    };
  }

  @Public()
  @Get('personas')
  personas() {
    return this.showcase.personas();
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(@Body() dto: ShowcaseLoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const result = await this.showcase.login(dto.persona, req);
    res.cookie(SESSION_COOKIE, result.session.token, this.cookieOptions(result.session.expiresAt));
    return result;
  }
}
