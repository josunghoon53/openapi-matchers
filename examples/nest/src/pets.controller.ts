import { Body, Controller, Get, NotFoundException, Param, ParseIntPipe, Post } from '@nestjs/common';
import { ApiCreatedResponse, ApiNotFoundResponse, ApiOkResponse } from '@nestjs/swagger';

import { CreatePetDto, ErrorDto, PetDto, PetKind } from './pet.dto.js';

// Pet 3 has two bugs on purpose, for the tests to catch: its kind is not one of PetKind, and it
// carries a field the DTO does not document, as when a database entity is returned as is.
const pets = [
  { id: 1, name: 'Rex', kind: PetKind.Dog, tag: null, vaccines: ['rabies'], owner: { id: 7, name: 'Ann' }, adoptedAt: new Date('2024-05-01') },
  { id: 2, name: 'Tom', kind: PetKind.Cat, tag: 'indoor', vaccines: [], labels: { color: 'grey' } },
  { id: 3, name: 'Nibbles', kind: 'hamster', tag: null, vaccines: [], internalNote: 'imported from the old system' },
];

@Controller('pets')
export class PetsController {
  @Get()
  @ApiOkResponse({ type: PetDto, isArray: true })
  list() {
    return pets.slice(0, 2);
  }

  @Get(':id')
  @ApiOkResponse({ type: PetDto })
  @ApiNotFoundResponse({ type: ErrorDto })
  get(@Param('id', ParseIntPipe) id: number) {
    const pet = pets.find((p) => p.id === id);
    if (!pet) throw new NotFoundException('Pet not found');
    return pet;
  }

  @Post()
  @ApiCreatedResponse({ type: PetDto })
  create(@Body() body: CreatePetDto): PetDto {
    return { id: 4, name: body.name, kind: body.kind, tag: null, vaccines: [] };
  }
}
