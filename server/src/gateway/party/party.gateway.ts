import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { RoomsService } from '../../rooms/rooms.service';
import { QueueService } from '../../queue/queue.service';
import { AddSongDto } from '../../queue/dto/queue.dto';

@WebSocketGateway({
  cors: { origin: '*' },
})
export class PartyGateway {
  @WebSocketServer()
  server: Server;

  constructor(
    private readonly roomsService: RoomsService,
    private readonly queueService: QueueService,
  ) {}

  private async broadcastRoomState(roomCode: string) {
    const code = roomCode.trim().toUpperCase();
    const state = await this.roomsService.getRoomState(code);
    this.server.to(code).emit('room:state', state);
  }

  @SubscribeMessage('room:join')
  async handleJoinRoom(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { code: string },
  ) {
    const code = payload.code.trim().toUpperCase();
    await client.join(code);
    await this.broadcastRoomState(code);
  }

  @SubscribeMessage('room:toggleLock')
  async handleToggleLock(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { code: string; hostSecret: string; isLocked: boolean },
  ) {
    try {
      await this.roomsService.toggleLock(payload.code, payload.hostSecret, payload.isLocked);
      await this.broadcastRoomState(payload.code);
    } catch (err: any) {
      client.emit('room:error', { message: err.message || 'เปลี่ยนสถานะห้องไม่สำเร็จ' });
    }
  }

  @SubscribeMessage('queue:add')
  async handleAddSong(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { code: string; song: AddSongDto },
  ) {
    try {
      await this.queueService.addSong(payload.code, payload.song);
      await this.broadcastRoomState(payload.code);
    } catch (err: any) {
      client.emit('room:error', { message: err.message || 'เพิ่มเพลงไม่สำเร็จ' });
    }
  }

  @SubscribeMessage('player:next')
  async handleNextSong(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { code: string; hostSecret: string; skipped?: boolean },
  ) {
    try {
      await this.queueService.playNext(payload.code, payload.hostSecret, payload.skipped);
      await this.broadcastRoomState(payload.code);
    } catch (err: any) {
      client.emit('room:error', { message: err.message || 'ข้ามเพลงไม่สำเร็จ' });
    }
  }

  @SubscribeMessage('player:playNow')
  async handlePlayNow(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { code: string; itemId: string; hostSecret: string },
  ) {
    try {
      await this.queueService.playNow(payload.code, payload.itemId, payload.hostSecret);
      await this.broadcastRoomState(payload.code);
    } catch (err: any) {
      client.emit('room:error', { message: err.message || 'เล่นเพลงทันทีไม่สำเร็จ' });
    }
  }

  @SubscribeMessage('queue:remove')
  async handleRemoveSong(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { code: string; itemId: string; hostSecret?: string; requesterId?: string },
  ) {
    try {
      await this.queueService.removeSong(
        payload.code,
        payload.itemId,
        payload.hostSecret,
        payload.requesterId,
      );
      await this.broadcastRoomState(payload.code);
    } catch (err: any) {
      client.emit('room:error', { message: err.message || 'ลบเพลงไม่สำเร็จ' });
    }
  }

  @SubscribeMessage('room:toggleFairQueue')
  async handleToggleFairQueue(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { code: string; hostSecret: string; isFairQueue: boolean },
  ) {
    try {
      await this.queueService.toggleFairQueue(payload.code, payload.hostSecret, payload.isFairQueue);
      await this.broadcastRoomState(payload.code);
    } catch (err: any) {
      client.emit('room:error', { message: err.message || 'เปลี่ยนโหมด Fair Queue ไม่สำเร็จ' });
    }
  }

  @SubscribeMessage('room:kick')
  async handleKickParticipant(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { code: string; participantId: string; hostSecret: string },
  ) {
    try {
      const normalizedCode = payload.code.trim().toUpperCase();
      await this.roomsService.kickParticipant(
        normalizedCode,
        payload.participantId,
        payload.hostSecret,
      );

      // แจ้งเครื่องที่โดนเตะให้ดีดออกจากห้องทันที
      this.server.to(normalizedCode).emit('room:kicked', {
        participantId: payload.participantId,
        message: 'คุณถูกเจ้าของห้องเชิญออกจากห้อง',
      });

      // อัปเดตรายชื่อสมาชิกและคิวให้คนที่เหลือ
      await this.broadcastRoomState(normalizedCode);
    } catch (err: any) {
      client.emit('room:error', { message: err.message || 'ลบสมาชิกไม่สำเร็จ' });
    }
  }

  @SubscribeMessage('room:close')
  async handleCloseRoom(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { code: string; hostSecret: string },
  ) {
    try {
      const normalizedCode = payload.code.trim().toUpperCase();
      await this.roomsService.closeRoom(normalizedCode, payload.hostSecret);

      // แจ้งทุกคนในห้องว่าห้องถูกปิดแล้ว
      this.server.to(normalizedCode).emit('room:closed', {
        message: 'เจ้าของห้องได้ปิดห้องนี้แล้ว',
      });
    } catch (err: any) {
      client.emit('room:error', { message: err.message || 'ปิดห้องไม่สำเร็จ' });
    }
  }
}