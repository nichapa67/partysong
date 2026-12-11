import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { RoomsModule } from './rooms/rooms.module';
import { YoutubeModule } from './youtube/youtube.module';
import { QueueModule } from './queue/queue.module';
import { PartyGateway } from './gateway/party/party.gateway';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    RoomsModule,
    YoutubeModule,
    QueueModule,
  ],
  controllers: [AppController],
  providers: [AppService, PartyGateway],
})
export class AppModule {}