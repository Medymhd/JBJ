import { IsIn } from 'class-validator';
import { SHOWCASE_PERSONA_KEYS, type ShowcasePersonaKey } from '../personas';

export class ShowcaseLoginDto {
  @IsIn(SHOWCASE_PERSONA_KEYS)
  persona!: ShowcasePersonaKey;
}
