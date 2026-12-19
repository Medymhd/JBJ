import { Module } from '@nestjs/common';
import { AppModule } from '../app.module';
import { ShowcaseModule } from './showcase.module';

/** Root module of the showcase build only: the real app plus the demo entry routes. */
@Module({
  imports: [AppModule, ShowcaseModule]
})
export class ShowcaseAppModule {}
