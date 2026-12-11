import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { CreateRoomDto, JoinRoomDto } from './dto/room.dto';

@Injectable()
export class RoomsService {
  constructor(private readonly prisma: PrismaService) {}

  // สุ่มรหัสห้อง 5 หลัก โดยตัดตัวอักษรที่อ่านสับสน (0, O, 1, I)
  private generateRoomCode(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 5; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    return code;
  }

  async createRoom(dto: CreateRoomDto) {
    let code = this.generateRoomCode();
    while (await this.prisma.room.findUnique({ where: { code } })) {
      code = this.generateRoomCode();
    }

    const hostSecret = randomUUID();

    const room = await this.prisma.room.create({
      data: {
        code,
        hostName: dto.hostName.trim(),
        hostSecret,
        isFairQueue: dto.isFairQueue ?? true,
        isLocked: false,
        participants: {
          create: {
            nickname: dto.hostName.trim(),
            isHost: true,
          },
        },
      },
      include: { participants: true },
    });

    const host = room.participants[0];

    return {
      roomCode: room.code,
      hostSecret: room.hostSecret, // ให้ Frontend เก็บใน localStorage สำหรับยืนยันสิทธิ์ Host
      participant: host,
      settings: {
        isFairQueue: room.isFairQueue,
        isLocked: room.isLocked,
      },
    };
  }

  async joinRoom(code: string, dto: JoinRoomDto) {
    const normalizedCode = code.trim().toUpperCase();
    const room = await this.prisma.room.findUnique({
      where: { code: normalizedCode },
    });

    if (!room) throw new NotFoundException('ไม่พบห้องนี้ กรุณาตรวจสอบรหัส 5 หลัก');
    if (room.isLocked) throw new ForbiddenException('ห้องนี้ปิดรับสมาชิกชั่วคราว');

    const participant = await this.prisma.participant.create({
      data: {
        roomId: room.id,
        nickname: dto.nickname.trim(),
        isHost: false,
      },
    });

    return {
      roomCode: room.code,
      participant,
    };
  }

  async getRoomState(code: string) {
    const normalizedCode = code.trim().toUpperCase();
    const room = await this.prisma.room.findUnique({
      where: { code: normalizedCode },
      select: {
        id: true,
        code: true,
        hostName: true,
        isFairQueue: true,
        isLocked: true,
        participants: {
          where: { isKicked: false },
          orderBy: { joinedAt: 'asc' },
        },
        queueItems: {
          include: { requester: { select: { id: true, nickname: true, isHost: true } } },
          orderBy: { position: 'asc' },
        },
      },
    });

    if (!room) throw new NotFoundException('ไม่พบห้องนี้');

    return {
      room: {
        code: room.code,
        hostName: room.hostName,
        isFairQueue: room.isFairQueue,
        isLocked: room.isLocked,
      },
      participants: room.participants,
      nowPlaying: room.queueItems.find((item) => item.status === 'PLAYING') ?? null,
      queue: room.queueItems.filter((item) => item.status === 'QUEUED'),
      history: room.queueItems.filter((item) => item.status === 'PLAYED' || item.status === 'SKIPPED'),
    };
  }

  async toggleLock(code: string, hostSecret: string, isLocked: boolean) {
    const normalizedCode = code.trim().toUpperCase();
    const room = await this.prisma.room.findUnique({
      where: { code: normalizedCode },
    });

    if (!room) throw new NotFoundException('ไม่พบห้องนี้');
    if (room.hostSecret !== hostSecret) {
      throw new ForbiddenException('เฉพาะเจ้าของลำโพงเท่านั้นที่เปิด-ปิดห้องได้');
    }

    await this.prisma.room.update({
      where: { id: room.id },
      data: { isLocked },
    });

    return { isLocked };
  }

  async kickParticipant(code: string, participantId: string, hostSecret: string) {
    const room = await this.prisma.room.findUnique({
      where: { code: code.trim().toUpperCase() },
    });
    if (!room) throw new NotFoundException('ไม่พบห้องนี้');
    if (room.hostSecret !== hostSecret) {
      throw new ForbiddenException('เฉพาะเจ้าของห้องเท่านั้นที่เตะสมาชิกได้');
    }

    const target = await this.prisma.participant.findFirst({
      where: { id: participantId, roomId: room.id },
    });
    if (!target) throw new NotFoundException('ไม่พบสมาชิกคนนี้ในห้อง');
    if (target.isHost) {
      throw new ForbiddenException('ไม่สามารถเตะเจ้าของห้องได้');
    }

    // ลบเพลงที่คนนี้ขอไว้ก่อน แล้วค่อยลบสมาชิก (กัน Foreign Key Error)
    await this.prisma.$transaction([
      this.prisma.queueItem.deleteMany({
        where: { roomId: room.id, requesterId: target.id },
      }),
      this.prisma.participant.delete({
        where: { id: target.id },
      }),
    ]);

    return { kickedId: target.id, nickname: target.nickname };
  }

  async closeRoom(code: string, hostSecret: string) {
    const room = await this.prisma.room.findUnique({
      where: { code: code.trim().toUpperCase() },
    });
    if (!room) throw new NotFoundException('ไม่พบห้องนี้');
    if (room.hostSecret !== hostSecret) {
      throw new ForbiddenException('เฉพาะเจ้าของห้องเท่านั้นที่ปิดห้องได้');
    }

    // ลบคิวเพลง สมาชิก และตัวห้องทิ้งทั้งหมดแบบถาวร
    await this.prisma.$transaction([
      this.prisma.queueItem.deleteMany({ where: { roomId: room.id } }),
      this.prisma.participant.deleteMany({ where: { roomId: room.id } }),
      this.prisma.room.delete({ where: { id: room.id } }),
    ]);

    return { closed: true };
  }
}