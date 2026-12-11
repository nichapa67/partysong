import { IsBoolean, IsInt, IsOptional, IsString, Min } from 'class-validator';

export class AddSongDto {
  @IsString()
  requesterId: string;

  @IsString()
  youtubeVideoId: string;

  @IsString()
  title: string;

  @IsString()
  channelName: string;

  @IsString()
  thumbnailUrl: string;

  @IsInt()
  @Min(0)
  durationSec: number;
}

export class NextSongDto {
  @IsString()
  hostSecret: string;

  @IsOptional()
  @IsBoolean()
  skipped?: boolean;
}

export class ToggleFairQueueDto {
  @IsString()
  hostSecret: string;

  @IsBoolean()
  isFairQueue: boolean;
}