import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export enum PetKind {
  Dog = 'dog',
  Cat = 'cat',
}

export class OwnerDto {
  @ApiProperty({ type: 'integer' })
  id: number;

  @ApiProperty()
  name: string;
}

export class PetDto {
  @ApiProperty({ type: 'integer' })
  id: number;

  @ApiProperty()
  name: string;

  @ApiProperty({ enum: PetKind, enumName: 'PetKind' })
  kind: PetKind;

  @ApiProperty({ type: String, nullable: true })
  tag: string | null;

  @ApiProperty({ type: [String] })
  vaccines: string[];

  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'string' } })
  labels?: Record<string, string>;

  @ApiPropertyOptional()
  owner?: OwnerDto;

  @ApiPropertyOptional()
  adoptedAt?: Date;
}

export class CreatePetDto {
  @ApiProperty()
  name: string;

  @ApiProperty({ enum: PetKind, enumName: 'PetKind' })
  kind: PetKind;
}

export class ErrorDto {
  @ApiProperty({ type: 'integer' })
  statusCode: number;

  @ApiProperty()
  message: string;

  @ApiPropertyOptional()
  error?: string;
}
