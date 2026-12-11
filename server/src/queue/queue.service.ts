import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AddSongDto } from './dto/queue.dto';

@Injectable()
export class QueueService {
  private readonly MAX_QUEUE_SIZE = 300;

  constructor(private readonly prisma: PrismaService) {}

  async reorderQueue(roomId: string, isFairQueue: boolean) {
    const queuedItems = await this.prisma.queueItem.findMany({
      where: { roomId, status: 'QUEUED' },
      orderBy: { createdAt: 'asc' },
    });

    let ordered = queuedItems;

    if (isFairQueue && queuedItems.length > 1) {
      const groups = new Map<string, typeof queuedItems>();
      for (const item of queuedItems) {
        const list = groups.get(item.requesterId) ?? [];
        list.push(item);
        groups.set(item.requesterId, list);
      }

      const roundRobin: typeof queuedItems = [];
      let hasRemaining = true;
      while (hasRemaining) {
        hasRemaining = false;
        for (const list of groups.values()) {
          const nextItem = list.shift();
          if (nextItem) {
            roundRobin.push(nextItem);
            hasRemaining = true;
          }
        }
      }
      ordered = roundRobin;
    }

    if (ordered.length > 0) {
      await this.prisma.$transaction(
        ordered.map((item, index) =>
          this.prisma.queueItem.update({
            where: { id: item.id },
            data: { position: index + 1 },
          }),
        ),
      );
    }
  }

  async addSong(code: string, dto: AddSongDto) {
    const room = await this.prisma.room.findUnique({
      where: { code: code.trim().toUpperCase() },
    });
    if (!room) throw new NotFoundException('ไม่พบห้องนี้');

    const requester = await this.prisma.participant.findFirst({
      where: { id: dto.requesterId, roomId: room.id },
    });
    if (!requester || requester.isKicked) {
      throw new ForbiddenException('คุณไม่มีสิทธิ์เพิ่มเพลงในห้องนี้');
    }

    const queuedCount = await this.prisma.queueItem.count({
      where: { roomId: room.id, status: 'QUEUED' },
    });
    if (queuedCount >= this.MAX_QUEUE_SIZE) {
      throw new BadRequestException(`คิวเต็มแล้ว (สูงสุด ${this.MAX_QUEUE_SIZE} เพลง)`);
    }

    const currentPlaying = await this.prisma.queueItem.findFirst({
      where: { roomId: room.id, status: 'PLAYING' },
    });

    const isPlayingNow = !currentPlaying;

    const created = await this.prisma.queueItem.create({
      data: {
        roomId: room.id,
        requesterId: requester.id,
        youtubeVideoId: dto.youtubeVideoId,
        title: dto.title,
        channelName: dto.channelName,
        thumbnailUrl: dto.thumbnailUrl,
        durationSec: dto.durationSec,
        status: isPlayingNow ? 'PLAYING' : 'QUEUED',
        position: isPlayingNow ? 0 : queuedCount + 1,
        playedAt: isPlayingNow ? new Date() : null,
      },
    });

    if (!isPlayingNow) {
      await this.reorderQueue(room.id, room.isFairQueue);
    }

    return created;
  }

  async playNext(code: string, hostSecret: string, skipped = false) {
    const room = await this.prisma.room.findUnique({
      where: { code: code.trim().toUpperCase() },
    });
    if (!room) throw new NotFoundException('ไม่พบห้องนี้');
    if (room.hostSecret !== hostSecret) {
      throw new ForbiddenException('เฉพาะเจ้าของลำโพงเท่านั้นที่ควบคุมเพลงได้');
    }

    await this.prisma.queueItem.updateMany({
      where: { roomId: room.id, status: 'PLAYING' },
      data: { status: skipped ? 'SKIPPED' : 'PLAYED', position: -1 },
    });

    const nextTrack = await this.prisma.queueItem.findFirst({
      where: { roomId: room.id, status: 'QUEUED' },
      orderBy: { position: 'asc' },
    });

    if (nextTrack) {
      await this.prisma.queueItem.update({
        where: { id: nextTrack.id },
        data: { status: 'PLAYING', position: 0, playedAt: new Date() },
      });
      await this.reorderQueue(room.id, room.isFairQueue);
    }

    return nextTrack;
  }

  async playNow(code: string, itemId: string, hostSecret: string) {
    const room = await this.prisma.room.findUnique({
      where: { code: code.trim().toUpperCase() },
    });
    if (!room) throw new NotFoundException('ไม่พบห้องนี้');
    if (room.hostSecret !== hostSecret) {
      throw new ForbiddenException('เฉพาะเจ้าของห้องเท่านั้นที่เลือกเล่นเพลงทันทีได้');
    }

    const targetTrack = await this.prisma.queueItem.findFirst({
      where: { id: itemId, roomId: room.id, status: 'QUEUED' },
    });
    if (!targetTrack) throw new NotFoundException('ไม่พบเพลงนี้ในคิว');

    // ย้ายเพลงที่กำลังเล่นอยู่ไปไว้ในประวัติ (SKIPPED)
    await this.prisma.queueItem.updateMany({
      where: { roomId: room.id, status: 'PLAYING' },
      data: { status: 'SKIPPED', position: -1 },
    });

    // ดันเพลงที่เลือกขึ้นมาเล่นทันที
    const updated = await this.prisma.queueItem.update({
      where: { id: targetTrack.id },
      data: { status: 'PLAYING', position: 0, playedAt: new Date() },
    });

    await this.reorderQueue(room.id, room.isFairQueue);
    return updated;
  }

  async removeSong(code: string, itemId: string, hostSecret?: string, requesterId?: string) {
    const room = await this.prisma.room.findUnique({
      where: { code: code.trim().toUpperCase() },
    });
    if (!room) throw new NotFoundException('ไม่พบห้องนี้');

    const item = await this.prisma.queueItem.findFirst({
      where: { id: itemId, roomId: room.id, status: 'QUEUED' },
    });
    if (!item) throw new NotFoundException('ไม่พบเพลงนี้ในคิว');

    const isHost = hostSecret && room.hostSecret === hostSecret;
    const isOwner = requesterId && item.requesterId === requesterId;
    if (!isHost && !isOwner) {
      throw new ForbiddenException('ไม่มีสิทธิ์ลบเพลงนี้');
    }

    await this.prisma.queueItem.delete({ where: { id: item.id } });
    await this.reorderQueue(room.id, room.isFairQueue);
    return { deletedId: item.id };
  }

  async toggleFairQueue(code: string, hostSecret: string, isFairQueue: boolean) {
    const room = await this.prisma.room.findUnique({
      where: { code: code.trim().toUpperCase() },
    });
    if (!room) throw new NotFoundException('ไม่พบห้องนี้');
    if (room.hostSecret !== hostSecret) {
      throw new ForbiddenException('เฉพาะเจ้าของลำโพงเท่านั้นที่เปลี่ยนการตั้งค่าได้');
    }

    await this.prisma.room.update({
      where: { id: room.id },
      data: { isFairQueue },
    });

    await this.reorderQueue(room.id, isFairQueue);
    return { isFairQueue };
  }
}