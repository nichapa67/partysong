import { BadRequestException, Injectable, InternalServerErrorException, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

export interface YouTubeTrack {
  youtubeVideoId: string;
  title: string;
  channelName: string;
  thumbnailUrl: string;
  durationSec: number;
}

@Injectable()
export class YoutubeService implements OnModuleDestroy {
  private redis: Redis | null = null;
  private memoryCache = new Map<string, { data: YouTubeTrack[]; expiresAt: number }>();
  private readonly CACHE_TTL_SEC = 60 * 60 * 24;

  constructor(private readonly config: ConfigService) {
    const redisUrl = this.config.get<string>('REDIS_URL');
    if (redisUrl) {
      this.redis = new Redis(redisUrl);
    }
  }

  async onModuleDestroy() {
    if (this.redis) await this.redis.quit();
  }

  private parseIsoDuration(iso: string): number {
    const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
    if (!match) return 0;
    const hours = parseInt(match[1] || '0', 10);
    const minutes = parseInt(match[2] || '0', 10);
    const seconds = parseInt(match[3] || '0', 10);
    return hours * 3600 + minutes * 60 + seconds;
  }

  private extractVideoId(input: string): string | null {
    const regex = /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/;
    const match = input.match(regex);
    return match ? match[1] : null;
  }

  private async getCache(key: string): Promise<YouTubeTrack[] | null> {
    if (this.redis) {
      const cached = await this.redis.get(key);
      return cached ? JSON.parse(cached) : null;
    }
    const local = this.memoryCache.get(key);
    if (local && local.expiresAt > Date.now()) return local.data;
    this.memoryCache.delete(key);
    return null;
  }

  private async setCache(key: string, data: YouTubeTrack[]) {
    if (this.redis) {
      await this.redis.set(key, JSON.stringify(data), 'EX', this.CACHE_TTL_SEC);
      return;
    }
    this.memoryCache.set(key, {
      data,
      expiresAt: Date.now() + this.CACHE_TTL_SEC * 1000,
    });
  }

  async search(query: string): Promise<YouTubeTrack[]> {
    const trimmed = query?.trim();
    if (!trimmed) throw new BadRequestException('กรุณาพิมพ์ชื่อเพลงหรือวางลิงก์ YouTube');

    const apiKey = this.config.get<string>('YOUTUBE_API_KEY');
    if (!apiKey) {
      throw new InternalServerErrorException('ยังไม่ได้ตั้งค่า YOUTUBE_API_KEY ในไฟล์ .env');
    }

    const cacheKey = `yt:search:${trimmed.toLowerCase()}`;
    const cached = await this.getCache(cacheKey);
    if (cached) return cached;

    let videoIds: string[] = [];
    const directId = this.extractVideoId(trimmed);

    if (directId) {
      videoIds = [directId];
    } else {
      const searchUrl = new URL('https://www.googleapis.com/youtube/v3/search');
      searchUrl.searchParams.set('part', 'id');
      searchUrl.searchParams.set('type', 'video');
      searchUrl.searchParams.set('videoEmbeddable', 'true');
      searchUrl.searchParams.set('maxResults', '8');
      searchUrl.searchParams.set('q', trimmed);
      searchUrl.searchParams.set('key', apiKey);

      const searchRes = await fetch(searchUrl);
      const searchJson = await searchRes.json();
      if (!searchRes.ok) {
        throw new BadRequestException(searchJson?.error?.message || 'ค้นหา YouTube ไม่สำเร็จ');
      }

      videoIds = (searchJson.items || [])
        .map((item: any) => item.id?.videoId)
        .filter(Boolean);
    }

    if (videoIds.length === 0) return [];

    const videosUrl = new URL('https://www.googleapis.com/youtube/v3/videos');
    videosUrl.searchParams.set('part', 'snippet,contentDetails');
    videosUrl.searchParams.set('id', videoIds.join(','));
    videosUrl.searchParams.set('key', apiKey);

    const videosRes = await fetch(videosUrl);
    const videosJson = await videosRes.json();
    if (!videosRes.ok) {
      throw new BadRequestException(videosJson?.error?.message || 'ดึงข้อมูลวิดีโอไม่สำเร็จ');
    }

    const results: YouTubeTrack[] = (videosJson.items || []).map((item: any) => ({
      youtubeVideoId: item.id,
      title: item.snippet.title,
      channelName: item.snippet.channelTitle,
      thumbnailUrl: item.snippet.thumbnails?.medium?.url || item.snippet.thumbnails?.default?.url || '',
      durationSec: this.parseIsoDuration(item.contentDetails?.duration || 'PT0S'),
    }));

    await this.setCache(cacheKey, results);
    return results;
  }
}