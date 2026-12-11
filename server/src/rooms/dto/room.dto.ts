import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateRoomDto {
  @IsString()
  @MinLength(1)
  @MaxLength(30)
  hostName: string;

  @IsOptional()
  @IsBoolean()
  isFairQueue?: boolean;
}

export class JoinRoomDto {
  @IsString()
  @MinLength(1)
  @MaxLength(30)
  nickname: string;
}

export class ToggleLockDto {
  @IsString()
  hostSecret: string;

  @IsBoolean()
  isLocked: boolean;
}