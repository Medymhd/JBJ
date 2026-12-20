import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

const trimToUndefined = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
};

export class SetMarketPriceOverrideDto {
  @ApiProperty({
    example: 15345.8,
    minimum: 0.000001,
    maximum: 10_000_000,
    description:
      'KES per gram for GOLD/SILVER, or KES per one unit for a currency code (USD, GBP, …). At most six decimal places.'
  })
  @IsNumber({ maxDecimalPlaces: 6 }, { message: 'Enter a price with at most six decimal places.' })
  @Min(0.000001, { message: 'Enter a positive price.' })
  @Max(10_000_000, { message: 'That price looks too high. Check the value.' })
  value!: number;

  @ApiPropertyOptional({ maxLength: 200, description: 'Why the treasurer is overriding the automatic price.' })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(200, { message: 'Keep the note under 200 characters.' })
  note?: string;
}

export class ListMarketPriceHistoryQueryDto {
  @ApiPropertyOptional({ example: 'GOLD', description: 'GOLD, SILVER or an ISO currency code.' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsString()
  @MaxLength(10)
  asset?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class MarketPriceQuoteDto {
  @ApiProperty({ example: 'GOLD' }) asset!: string;
  @ApiProperty({ example: 'Gold' }) label!: string;
  @ApiProperty({ enum: ['METAL', 'FX'] }) kind!: 'METAL' | 'FX';
  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    example: 15345.8,
    description: 'KES per gram for metals, KES per one unit for currencies. Null when no price exists yet.'
  })
  value!: number | null;
  @ApiProperty({ enum: ['KES_PER_GRAM', 'KES_PER_UNIT'] }) unit!: 'KES_PER_GRAM' | 'KES_PER_UNIT';
  @ApiProperty({ enum: ['FEED', 'TREASURER', 'LEGACY', 'NONE'] }) source!: 'FEED' | 'TREASURER' | 'LEGACY' | 'NONE';
  @ApiProperty() available!: boolean;
  @ApiProperty() isOverride!: boolean;
  @ApiPropertyOptional({ type: String, nullable: true, example: 'gold-api.com' }) provider!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) note!: string | null;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true, description: 'The provider’s own date/time for the quote.' })
  sourceDate!: Date | null;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true, description: 'When JBJ stored (or set) the price.' })
  fetchedAt!: Date | null;
  @ApiProperty({ description: 'True when a feed/legacy price is older than its freshness window.' })
  stale!: boolean;
  @ApiProperty({ example: 36, description: 'Hours after which a feed price is labelled last known.' })
  staleAfterHours!: number;
  @ApiPropertyOptional({ type: Number, nullable: true, description: 'The previous feed snapshot, for a sanity check.' })
  previousValue!: number | null;
  @ApiPropertyOptional({ type: Number, nullable: true, description: 'Percent change from the previous feed snapshot.' })
  changePct!: number | null;
}

export class MarketPricesDto {
  @ApiProperty({ example: 'KES' }) base!: string;
  @ApiProperty({ type: MarketPriceQuoteDto }) gold!: MarketPriceQuoteDto;
  @ApiProperty({ type: MarketPriceQuoteDto }) silver!: MarketPriceQuoteDto;
  @ApiProperty({ type: [MarketPriceQuoteDto], description: 'Every offered foreign currency, in selector order.' })
  fx!: MarketPriceQuoteDto[];
  @ApiProperty({ description: 'When this view was assembled.' }) computedAt!: Date;
}

export class MarketRefreshResultDto {
  @ApiProperty({ type: MarketPricesDto }) prices!: MarketPricesDto;
  @ApiProperty({ type: [String], description: 'Anything that failed or looks unusual; empty when all feeds were clean.' })
  warnings!: string[];
}

export class MarketPriceSnapshotDto {
  @ApiProperty() id!: string;
  @ApiProperty({ example: 'GOLD' }) asset!: string;
  @ApiProperty({ enum: ['METAL', 'FX'] }) kind!: 'METAL' | 'FX';
  @ApiProperty() value!: number;
  @ApiProperty({ example: 'gold-api.com' }) provider!: string;
  @ApiProperty() sourceDate!: Date;
  @ApiProperty() fetchedAt!: Date;
}
