import { Body, Controller, Delete, Param, Patch, Post, Query } from '@nestjs/common';
import { QueueService } from './queue.service';
import { AddSongDto, NextSongDto, ToggleFairQueueDto } from './dto/queue.dto';

@Controller('api/rooms/:code/queue')
export class QueueController {
  constructor(private readonly queueService: QueueService) {}

  @Post()
  addSong(@Param('code') code: string, @Body() dto: AddSongDto) {
    return this.queueService.addSong(code, dto);
  }

  @Post('next')
  playNext(@Param('code') code: string, @Body() dto: NextSongDto) {
    return this.queueService.playNext(code, dto.hostSecret, dto.skipped);
  }

  @Delete(':itemId')
  removeSong(
    @Param('code') code: string,
    @Param('itemId') itemId: string,
    @Query('hostSecret') hostSecret?: string,
    @Query('requesterId') requesterId?: string,
  ) {
    return this.queueService.removeSong(code, itemId, hostSecret, requesterId);
  }

  @Patch('fair-queue')
  toggleFairQueue(@Param('code') code: string, @Body() dto: ToggleFairQueueDto) {
    return this.queueService.toggleFairQueue(code, dto.hostSecret, dto.isFairQueue);
  }
}