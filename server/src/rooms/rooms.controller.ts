import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { RoomsService } from './rooms.service';
import { CreateRoomDto, JoinRoomDto, ToggleLockDto } from './dto/room.dto';

@Controller('api/rooms')
export class RoomsController {
  constructor(private readonly roomsService: RoomsService) {}

  @Post()
  createRoom(@Body() dto: CreateRoomDto) {
    return this.roomsService.createRoom(dto);
  }

  @Post(':code/join')
  joinRoom(@Param('code') code: string, @Body() dto: JoinRoomDto) {
    return this.roomsService.joinRoom(code, dto);
  }

  @Get(':code')
  getRoomState(@Param('code') code: string) {
    return this.roomsService.getRoomState(code);
  }

  @Patch(':code/lock')
  toggleLock(@Param('code') code: string, @Body() dto: ToggleLockDto) {
    return this.roomsService.toggleLock(code, dto.hostSecret, dto.isLocked);
  }
}