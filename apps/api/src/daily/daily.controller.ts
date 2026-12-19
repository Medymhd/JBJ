import { Controller, Get } from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { DailyDto } from './dto/daily.dto';
import { DailyService } from './daily.service';

@ApiTags('daily')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ description: 'No valid session' })
@Controller('daily')
export class DailyController {
  constructor(private readonly daily: DailyService) {}

  @Get()
  @ApiOperation({
    summary:
      'Verse and hadith of the day from local copies of the Qur’an (Uthmani + Saheeh International) and Sahih al-Bukhari / Sahih Muslim (Arabic + English); same for everyone on the same East Africa Time date'
  })
  @ApiOkResponse({ type: DailyDto })
  today() {
    return this.daily.today();
  }
}
