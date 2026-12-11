import { defineStore } from 'pinia';
import { ref } from 'vue';

export interface Participant {
  id: string;
  nickname: string;
  isHost: boolean;
}

export interface QueueTrack {
  id: string;
  youtubeVideoId: string;
  title: string;
  channelName: string;
  thumbnailUrl: string;
  durationSec: number;
  status: 'QUEUED' | 'PLAYING' | 'PLAYED' | 'SKIPPED';
  position: number;
  requester: { id: string; nickname: string; isHost: boolean };
}

export const usePartyStore = defineStore('party', () => {
  const room = ref<{
    code: string;
    hostName: string;
    isFairQueue: boolean;
    isLocked: boolean;
  } | null>(null);

  const participants = ref<Participant[]>([]);
  const nowPlaying = ref<QueueTrack | null>(null);
  const queue = ref<QueueTrack[]>([]);
  const history = ref<QueueTrack[]>([]);

  const myParticipant = ref<Participant | null>(null);
  const hostSecret = ref<string | null>(null);

  function saveSession(code: string, participant: Participant, secret?: string) {
    myParticipant.value = participant;
    hostSecret.value = secret ?? null;
    localStorage.setItem(
      `partysong-session-${code.toUpperCase()}`,
      JSON.stringify({ participant, hostSecret: secret ?? null }),
    );
  }

  function loadSession(code: string) {
    const raw = localStorage.getItem(`partysong-session-${code.toUpperCase()}`);
    if (!raw) return false;
    try {
      const parsed = JSON.parse(raw);
      myParticipant.value = parsed.participant;
      hostSecret.value = parsed.hostSecret;
      return true;
    } catch {
      return false;
    }
  }

  function clearSession(code?: string) {
    if (code) localStorage.removeItem(`partysong-session-${code.toUpperCase()}`);
    room.value = null;
    participants.value = [];
    nowPlaying.value = null;
    queue.value = [];
    history.value = [];
    myParticipant.value = null;
    hostSecret.value = null;
  }

  function applyRoomState(state: any) {
    room.value = state.room;
    participants.value = state.participants ?? [];
    nowPlaying.value = state.nowPlaying ?? null;
    queue.value = state.queue ?? [];
    history.value = state.history ?? [];
  }

  return {
    room,
    participants,
    nowPlaying,
    queue,
    history,
    myParticipant,
    hostSecret,
    saveSession,
    loadSession,
    clearSession,
    applyRoomState,
  };
});