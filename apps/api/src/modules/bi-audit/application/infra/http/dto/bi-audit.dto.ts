import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsString, Max, Min, MinLength } from 'class-validator';

export class ResolveFraudAlertDto {
  @ApiProperty({ example: 'Verificado con cámaras de seguridad y acta de descargos firmada' })
  @IsString()
  @MinLength(5)
  resolutionNotes!: string;
}

export class CloseAccountingPeriodDto {
  @ApiProperty({ example: 2026 })
  @IsInt()
  @Min(2020)
  @Max(2100)
  year!: number;

  @ApiProperty({ example: 11 })
  @IsInt()
  @Min(1)
  @Max(12)
  month!: number;
}