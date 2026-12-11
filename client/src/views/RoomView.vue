<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import QrcodeVue from 'qrcode.vue';
import {
  Check,
  Clock,
  Copy,
  Disc3,
  Headphones,
  History,
  Link2,
  ListMusic,
  Lock,
  LogOut,
  Music,
  Play,
  Plus,
  RotateCcw,
  Search,
  SkipForward,
  Trash2,
  Tv,
  Users,
  UserX,
  X,
  AlertCircle,
} from 'lucide-vue-next';
import AppNavbar from '../components/AppNavbar.vue';
import YouTubePlayer from '../components/YouTubePlayer.vue';
import { partyApi } from '../services/api';
import { socket } from '../services/socket';
import { type QueueTrack, usePartyStore } from '../stores/party.store';

interface SearchResult {
  youtubeVideoId: string;
  title: string;
  channelName: string;
  thumbnailUrl: string;
  durationSec: number;
}

const route = useRoute();
const router = useRouter();
const partyStore = usePartyStore();

const roomCode = computed(() => String(route.params.code || '').toUpperCase());
const shareUrl = computed(() => `${window.location.origin}/r/${roomCode.value}`);
const isHost = computed(() => Boolean(partyStore.hostSecret));
const hasJoined = computed(() => Boolean(partyStore.myParticipant));
const nextTrack = computed(() => partyStore.queue[0] ?? null);

// สถานะการโหลด & การเข้าห้องผ่านลิงก์/QR โดยตรง
const isInitialLoading = ref(true);
const roomNotFound = ref(false);
const roomEndedReason = ref('');
const guestNicknameInput = ref('');
const joiningRoom = ref(false);

// แจ้งเตือนสั้นๆ (Toast)
const toastMessage = ref('');
const toastType = ref<'success' | 'error'>('success');
let toastTimer: number | null = null;

// สถานะ Popup ยืนยันคำสั่ง
const confirmDialog = ref<{
  open: boolean;
  title: string;
  message: string;
  confirmText: string;
  onConfirm: (() => void) | null;
}>({
  open: false,
  title: '',
  message: '',
  confirmText: 'ยืนยัน',
  onConfirm: null,
});

function openConfirm(
  title: string,
  message: string,
  confirmText: string,
  onConfirm: () => void,
) {
  confirmDialog.value = {
    open: true,
    title,
    message,
    confirmText,
    onConfirm,
  };
}

function closeConfirm() {
  confirmDialog.value.open = false;
  confirmDialog.value.onConfirm = null;
}

function handleConfirmAction() {
  const action = confirmDialog.value.onConfirm;
  closeConfirm();
  if (action) action();
}

// ค้นหาเพลง YouTube
const searchQuery = ref('');
const searchResults = ref<SearchResult[]>([]);
const isSearching = ref(false);
const searchPerformed = ref(false);
const addedVideoIds = ref<Set<string>>(new Set());
const requeuedIds = ref<Set<string>>(new Set());

let searchDebounceTimer: number | null = null;
let latestSearchId = 0;

// แท็บคิว / ประวัติ / สมาชิก
const activeTab = ref<'queue' | 'history' | 'members'>('queue');

// โหมดทีวี & Modal QR
const isTvMode = ref(false);
const showQrModal = ref(false);
const copiedCode = ref(false);
const copiedLink = ref(false);

function showToast(msg: string, type: 'success' | 'error' = 'success') {
  toastMessage.value = msg;
  toastType.value = type;
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastMessage.value = '';
  }, 3000);
}

function decodeHtml(text: string): string {
  const txt = document.createElement('textarea');
  txt.innerHTML = text;
  return txt.value;
}

function formatDuration(sec: number): string {
  if (!sec || sec <= 0) return '0:00';
  const hours = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const secs = sec % 60;
  const paddedSecs = secs.toString().padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${mins.toString().padStart(2, '0')}:${paddedSecs}`;
  }
  return `${mins}:${paddedSecs}`;
}

async function initRoom() {
  isInitialLoading.value = true;
  roomNotFound.value = false;
  partyStore.loadSession(roomCode.value);

  try {
    const state = await partyApi.getRoomState(roomCode.value);
    partyStore.applyRoomState(state);
    connectSocket();
  } catch {
    roomNotFound.value = true;
  } finally {
    isInitialLoading.value = false;
  }
}

function connectSocket() {
  if (!socket.connected) {
    socket.connect();
  }
  socket.emit('room:join', { code: roomCode.value });
}

function handleSocketConnect() {
  socket.emit('room:join', { code: roomCode.value });
}

function handleRoomState(state: any) {
  partyStore.applyRoomState(state);
}

function handleRoomError(payload: { message: string }) {
  showToast(payload.message || 'เกิดข้อผิดพลาด', 'error');
}

function handleRoomKicked(payload: { participantId: string; message: string }) {
  if (partyStore.myParticipant?.id === payload.participantId) {
    if (isTvMode.value) exitTvMode();
    partyStore.clearSession(roomCode.value);
    socket.disconnect();
    roomEndedReason.value = payload.message || 'คุณถูกเจ้าของห้องเชิญออกจากห้อง';
  }
}

function handleRoomClosed(payload: { message: string }) {
  if (isHost.value) return; // Host เป็นคนกดออกเองอยู่แล้ว
  if (isTvMode.value) exitTvMode();
  partyStore.clearSession(roomCode.value);
  socket.disconnect();
  roomEndedReason.value = payload.message || 'เจ้าของห้องได้ปิดห้องนี้แล้ว';
}

function handleKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && isTvMode.value) {
    exitTvMode();
  }
}

onMounted(() => {
  socket.on('connect', handleSocketConnect);
  socket.on('room:state', handleRoomState);
  socket.on('room:error', handleRoomError);
  socket.on('room:kicked', handleRoomKicked);
  socket.on('room:closed', handleRoomClosed);
  window.addEventListener('keydown', handleKeydown);
  initRoom();
});

onUnmounted(() => {
  socket.off('connect', handleSocketConnect);
  socket.off('room:state', handleRoomState);
  socket.off('room:error', handleRoomError);
  socket.off('room:kicked', handleRoomKicked);
  socket.off('room:closed', handleRoomClosed);
  window.removeEventListener('keydown', handleKeydown);
  if (toastTimer) window.clearTimeout(toastTimer);
  if (searchDebounceTimer) window.clearTimeout(searchDebounceTimer);
  socket.disconnect();
});

// เข้าร่วมห้องกรณีสแกน QR / เปิดลิงก์เข้ามาตรงๆ
async function handleDirectJoin() {
  if (!guestNicknameInput.value.trim()) {
    showToast('กรุณากรอกชื่อเล่นก่อนเข้าห้อง', 'error');
    return;
  }
  joiningRoom.value = true;
  try {
    const res = await partyApi.joinRoom(roomCode.value, guestNicknameInput.value.trim());
    partyStore.saveSession(res.roomCode, res.participant);
    socket.emit('room:join', { code: roomCode.value });
    showToast(`ยินดีต้อนรับ ${res.participant.nickname}!`);
  } catch (err: any) {
    showToast(err.message || 'ไม่สามารถเข้าห้องได้', 'error');
  } finally {
    joiningRoom.value = false;
  }
}

// ค้นหาเพลง YouTube
async function handleSearch() {
  if (searchDebounceTimer) {
    window.clearTimeout(searchDebounceTimer);
    searchDebounceTimer = null;
  }

  const q = searchQuery.value.trim();
  if (!q) {
    searchResults.value = [];
    searchPerformed.value = false;
    return;
  }

  const currentSearchId = ++latestSearchId;
  isSearching.value = true;
  searchPerformed.value = true;

  try {
    const results = await partyApi.searchYoutube(q);
    // อัปเดตผลลัพธ์เฉพาะคำค้นล่าสุด ป้องกันผลเก่าที่ตอบช้ากว่ามาทับ
    if (currentSearchId === latestSearchId) {
      searchResults.value = results;
    }
  } catch (err: any) {
    if (currentSearchId === latestSearchId) {
      showToast(err.message || 'ค้นหาเพลงไม่สำเร็จ', 'error');
      searchResults.value = [];
    }
  } finally {
    if (currentSearchId === latestSearchId) {
      isSearching.value = false;
    }
  }
}

function clearSearch() {
  if (searchDebounceTimer) {
    window.clearTimeout(searchDebounceTimer);
    searchDebounceTimer = null;
  }
  latestSearchId++;
  searchQuery.value = '';
  searchResults.value = [];
  searchPerformed.value = false;
  isSearching.value = false;
}

// ค้นหาอัตโนมัติเมื่อหยุดพิมพ์ครบ 500ms และพิมพ์อย่างน้อย 2 ตัวอักษร
watch(searchQuery, (newVal) => {
  if (searchDebounceTimer) {
    window.clearTimeout(searchDebounceTimer);
  }

  const q = newVal.trim();
  if (!q) {
    searchResults.value = [];
    searchPerformed.value = false;
    isSearching.value = false;
    return;
  }

  if (q.length < 2) return;

  searchDebounceTimer = window.setTimeout(() => {
    handleSearch();
  }, 500);
});

// เพิ่มเพลงเข้าคิวจากผลค้นหา
function addTrackToQueue(track: SearchResult) {
  if (!partyStore.myParticipant) {
    showToast('กรุณาใส่ชื่อเล่นเพื่อเข้าห้องก่อนขอเพลง', 'error');
    return;
  }

  socket.emit('queue:add', {
    code: roomCode.value,
    song: {
      requesterId: partyStore.myParticipant.id,
      youtubeVideoId: track.youtubeVideoId,
      title: decodeHtml(track.title),
      channelName: track.channelName,
      thumbnailUrl: track.thumbnailUrl,
      durationSec: track.durationSec,
    },
  });

  addedVideoIds.value.add(track.youtubeVideoId);
  showToast('เพิ่มเพลงเข้าคิวเรียบร้อย');
  window.setTimeout(() => {
    addedVideoIds.value.delete(track.youtubeVideoId);
  }, 1500);
}

// นำเพลงจากประวัติ (เล่นแล้ว) กลับเข้าคิวใหม่
function requeueTrack(track: QueueTrack) {
  if (!partyStore.myParticipant) {
    showToast('กรุณาเข้าห้องก่อนเพิ่มเพลง', 'error');
    return;
  }

  socket.emit('queue:add', {
    code: roomCode.value,
    song: {
      requesterId: partyStore.myParticipant.id,
      youtubeVideoId: track.youtubeVideoId,
      title: decodeHtml(track.title),
      channelName: track.channelName,
      thumbnailUrl: track.thumbnailUrl,
      durationSec: track.durationSec,
    },
  });

  requeuedIds.value.add(track.id);
  showToast('นำเพลงกลับเข้าคิวแล้ว');
  window.setTimeout(() => {
    requeuedIds.value.delete(track.id);
  }, 1500);
}

// ควบคุมการเล่น (เฉพาะ Host)
function playNextTrack(skipped = false) {
  if (!partyStore.hostSecret) return;
  socket.emit('player:next', {
    code: roomCode.value,
    hostSecret: partyStore.hostSecret,
    skipped,
  });
}

// เล่นเพลงที่เลือกจากคิวทันที (เฉพาะ Host)
function playNowTrack(itemId: string) {
  if (!partyStore.hostSecret) return;
  socket.emit('player:playNow', {
    code: roomCode.value,
    itemId,
    hostSecret: partyStore.hostSecret,
  });
  showToast('กำลังสลับไปเล่นเพลงที่เลือก...');
}

function handlePlayerError() {
  showToast('วิดีโอนี้เล่นไม่ได้ กำลังข้ามไปเพลงถัดไป...', 'error');
  if (isHost.value) {
    window.setTimeout(() => playNextTrack(true), 1200);
  }
}

// ลบเพลงออกจากคิว (Host ลบได้ทุกเพลง / Guest ลบได้เฉพาะเพลงที่ตัวเองขอ)
function canRemoveTrack(requesterId?: string): boolean {
  if (isHost.value) return true;
  return Boolean(requesterId && partyStore.myParticipant?.id === requesterId);
}

function removeTrack(itemId: string) {
  socket.emit('queue:remove', {
    code: roomCode.value,
    itemId,
    hostSecret: partyStore.hostSecret ?? undefined,
    requesterId: partyStore.myParticipant?.id,
  });
}

// เปิด-ปิด Fair Queue (เฉพาะ Host)
function toggleFairQueue() {
  if (!partyStore.hostSecret || !partyStore.room) return;
  socket.emit('room:toggleFairQueue', {
    code: roomCode.value,
    hostSecret: partyStore.hostSecret,
    isFairQueue: !partyStore.room.isFairQueue,
  });
}

// เปิด-ปิดรับคนเข้าห้อง (เฉพาะ Host)
function toggleRoomLock() {
  if (!partyStore.hostSecret || !partyStore.room) return;
  socket.emit('room:toggleLock', {
    code: roomCode.value,
    hostSecret: partyStore.hostSecret,
    isLocked: !partyStore.room.isLocked,
  });
}

// คัดลอกรหัส / ลิงก์
async function copyText(text: string, mode: 'code' | 'link') {
  try {
    await navigator.clipboard.writeText(text);
    if (mode === 'code') {
      copiedCode.value = true;
      setTimeout(() => (copiedCode.value = false), 1800);
    } else {
      copiedLink.value = true;
      setTimeout(() => (copiedLink.value = false), 1800);
    }
    showToast(mode === 'code' ? 'คัดลอกรหัสห้องแล้ว' : 'คัดลอกลิงก์ชวนเพื่อนแล้ว');
  } catch {
    showToast('คัดลอกไม่สำเร็จ', 'error');
  }
}

// เข้า-ออก โหมดทีวี
async function enterTvMode() {
  isTvMode.value = true;
  try {
    if (document.documentElement.requestFullscreen) {
      await document.documentElement.requestFullscreen();
    }
  } catch {
    // fallback เป็นโหมดเต็มจอในเบราว์เซอร์
  }
}

async function exitTvMode() {
  isTvMode.value = false;
  try {
    if (document.fullscreenElement && document.exitFullscreen) {
      await document.exitFullscreen();
    }
  } catch {
    // ignore
  }
}

function kickMember(memberId: string, nickname: string) {
  if (!partyStore.hostSecret) return;
  openConfirm(
    'ลบสมาชิกออกจากห้อง',
    `ต้องการลบ "${nickname}" ออกจากห้องใช่หรือไม่?\nเพลงที่สมาชิกคนนี้ขอไว้จะถูกลบออกด้วย`,
    'ลบออก',
    () => {
      if (!partyStore.hostSecret) return;
      socket.emit('room:kick', {
        code: roomCode.value,
        participantId: memberId,
        hostSecret: partyStore.hostSecret,
      });
      showToast(`ลบ ${nickname} ออกจากห้องแล้ว`);
    },
  );
}

function leaveRoom() {
  if (isHost.value && partyStore.hostSecret) {
    openConfirm(
      'ปิดห้องถาวร',
      'หากคุณออก ห้องจะถูกปิดและลบทันที เพื่อนในห้องจะไม่สามารถใช้งานต่อได้',
      'ปิดห้องและออก',
      () => {
        if (!partyStore.hostSecret) return;
        if (isTvMode.value) exitTvMode();
        socket.emit('room:close', {
          code: roomCode.value,
          hostSecret: partyStore.hostSecret,
        });

        window.setTimeout(() => {
          partyStore.clearSession(roomCode.value);
          router.push('/');
        }, 150);
      },
    );
    return;
  }

  if (isTvMode.value) exitTvMode();
  partyStore.clearSession(roomCode.value);
  router.push('/');
}
</script>

<template>
  <!-- แจ้งเตือนมุมล่างขวา (Toast) -->
  <!-- Popup แจ้งเตือนตรงกลางจอ -->
  <Transition
    enter-active-class="transition duration-200 ease-out"
    enter-from-class="scale-95 opacity-0"
    enter-to-class="scale-100 opacity-100"
    leave-active-class="transition duration-150 ease-in"
    leave-from-class="scale-100 opacity-100"
    leave-to-class="scale-95 opacity-0"
  >
    <div
      v-if="toastMessage"
      class="pointer-events-none fixed inset-0 z-[70] flex items-center justify-center p-4"
    >
      <div
        @click="toastMessage = ''"
        :class="
          toastType === 'error'
            ? 'border-rose-200 bg-white/95 text-rose-600 dark:border-rose-500/40 dark:bg-slate-900/95 dark:text-rose-300'
            : 'border-emerald-200 bg-white/95 text-emerald-700 dark:border-emerald-500/40 dark:bg-slate-900/95 dark:text-emerald-300'
        "
        class="pointer-events-auto flex max-w-sm cursor-pointer items-center gap-3 rounded-3xl border px-5 py-4 shadow-2xl backdrop-blur-md"
      >
        <div
          :class="
            toastType === 'error'
              ? 'bg-rose-100 text-rose-600 dark:bg-rose-500/20 dark:text-rose-300'
              : 'bg-emerald-100 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-300'
          "
          class="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl"
        >
          <AlertCircle v-if="toastType === 'error'" class="h-5 w-5" />
          <Check v-else class="h-5 w-5" />
        </div>
        <p class="text-sm font-semibold">{{ toastMessage }}</p>
      </div>
    </div>
  </Transition>

  <!-- Popup ยืนยันคำสั่ง (ลบสมาชิก / ปิดห้อง) -->
  <Transition
    enter-active-class="transition duration-200 ease-out"
    enter-from-class="opacity-0"
    enter-to-class="opacity-100"
    leave-active-class="transition duration-150 ease-in"
    leave-from-class="opacity-100"
    leave-to-class="opacity-0"
  >
    <div
      v-if="confirmDialog.open"
      @click.self="closeConfirm"
      class="fixed inset-0 z-[65] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
    >
      <div
        class="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-2xl dark:border-slate-700 dark:bg-slate-900"
      >
        <div
          class="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-100 text-rose-500 dark:bg-rose-500/20 dark:text-rose-300"
        >
          <AlertCircle class="h-6 w-6" />
        </div>

        <h3 class="text-lg font-bold text-slate-800 dark:text-white">
          {{ confirmDialog.title }}
        </h3>
        <p class="mt-2 text-sm leading-relaxed text-slate-500 dark:text-slate-400">
          {{ confirmDialog.message }}
        </p>

        <div class="mt-6 flex gap-2.5">
          <button
            type="button"
            @click="closeConfirm"
            class="flex-1 rounded-xl border border-slate-200 bg-slate-50 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            ยกเลิก
          </button>
          <button
            type="button"
            @click="handleConfirmAction"
            class="flex-1 rounded-xl bg-rose-500 py-2.5 text-sm font-semibold text-white transition hover:bg-rose-600"
          >
            {{ confirmDialog.confirmText }}
          </button>
        </div>
      </div>
    </div>
  </Transition>

  <!-- Navbar ด้านบน (ซ่อนในโหมดทีวี) -->
  <AppNavbar v-show="!isTvMode">
    <template #right>
      <button
        type="button"
        @click="leaveRoom"
        class="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-600 transition hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-950/50 dark:text-rose-300"
      >
        <LogOut class="h-3.5 w-3.5" />
        ออก
      </button>
    </template>
  </AppNavbar>

  <!-- สถานะกำลังโหลด -->
  <main v-if="isInitialLoading" class="flex min-h-[70vh] items-center justify-center">
    <div class="flex flex-col items-center gap-3 text-slate-500 dark:text-slate-400">
      <Disc3 class="h-10 w-10 animate-spin text-pink-400" />
      <p class="text-sm font-medium">กำลังเชื่อมต่อห้อง {{ roomCode }}...</p>
    </div>
  </main>

  <!-- ห้องถูกปิด หรือ โดนลบออกจากห้อง -->
  <main v-else-if="roomEndedReason" class="mx-auto max-w-md px-4 py-16 text-center">
    <div
      class="rounded-3xl border border-slate-200/80 bg-white/90 p-8 shadow-sm backdrop-blur-md dark:border-slate-700/70 dark:bg-slate-900/80"
    >
      <div
        class="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-100 text-rose-500 dark:bg-rose-500/20 dark:text-rose-300"
      >
        <LogOut class="h-7 w-7" />
      </div>
      <h1 class="text-xl font-bold text-slate-800 dark:text-white">{{ roomEndedReason }}</h1>
      <p class="mt-2 text-sm text-slate-500 dark:text-slate-400">
        ไม่สามารถใช้งานห้องนี้ต่อได้แล้ว กรุณากลับหน้าแรกเพื่อสร้างหรือเข้าห้องใหม่
      </p>
      <button
        type="button"
        @click="router.push('/')"
        class="mt-6 w-full rounded-xl bg-brand px-4 py-3 text-sm font-semibold text-white transition hover:bg-brand-hover"
      >
        กลับหน้าแรก
      </button>
    </div>
  </main>

  <!-- ไม่พบห้อง -->
  <main v-else-if="roomNotFound" class="mx-auto max-w-md px-4 py-16 text-center">
    <div
      class="rounded-3xl border border-slate-200/80 bg-white/90 p-8 shadow-sm backdrop-blur-md dark:border-slate-700/70 dark:bg-slate-900/80"
    >
      <div
        class="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-100 text-rose-500 dark:bg-rose-500/20 dark:text-rose-300"
      >
        <Music class="h-7 w-7" />
      </div>
      <h1 class="text-xl font-bold text-slate-800 dark:text-white">ไม่พบห้องรหัส {{ roomCode }}</h1>
      <p class="mt-2 text-sm text-slate-500 dark:text-slate-400">
        รหัสห้องอาจไม่ถูกต้อง หรือเจ้าของห้องปิดห้องไปแล้ว
      </p>
      <button
        type="button"
        @click="router.push('/')"
        class="mt-6 w-full rounded-xl bg-brand px-4 py-3 text-sm font-semibold text-white transition hover:bg-brand-hover"
      >
        กลับหน้าแรก
      </button>
    </div>
  </main>

  <!-- หน้าตั้งชื่อเล่นสำหรับเพื่อนที่สแกน QR เข้าลิงก์ห้องมาตรงๆ -->
  <main v-else-if="!hasJoined" class="mx-auto max-w-md px-4 py-14">
    <div
      class="rounded-3xl border border-slate-200/80 bg-white/90 p-7 shadow-sm backdrop-blur-md dark:border-slate-700/70 dark:bg-slate-900/85"
    >
      <span
        class="inline-flex items-center gap-1.5 rounded-full bg-sky-100 px-3 py-1.5 text-xs font-semibold leading-none text-sky-700 dark:bg-sky-500/20 dark:text-sky-300"
      >
        <Headphones class="h-3.5 w-3.5 shrink-0" />
        <span class="translate-y-[1.5px]">เข้าร่วมห้อง {{ roomCode }}</span>
      </span>

      <h1 class="mt-4 text-2xl font-bold text-slate-800 dark:text-white">
        {{ partyStore.room?.hostName || 'Partysong' }}
      </h1>
      <p class="mt-1 text-sm text-slate-500 dark:text-slate-400">
        ใส่ชื่อเล่นของคุณเพื่อเริ่มส่งเพลงเข้าคิวร่วมกับเพื่อนๆ
      </p>

      <div
        v-if="partyStore.room?.isLocked"
        class="mt-5 flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-600 dark:border-rose-500/30 dark:bg-rose-950/60 dark:text-rose-300"
      >
        <Lock class="h-4 w-4 shrink-0" />
        ขณะนี้เจ้าของห้องปิดรับสมาชิกใหม่ชั่วคราว
      </div>

      <div v-else class="mt-6 space-y-4">
        <div>
          <label class="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
            ชื่อเล่นของคุณ
          </label>
          <input
            v-model="guestNicknameInput"
            type="text"
            maxlength="30"
            placeholder="เช่น มายด์, บอส"
            @keyup.enter="handleDirectJoin"
            class="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none transition focus:border-brand focus:ring-2 focus:ring-sky-200 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:ring-sky-500/30"
          />
        </div>

        <button
          type="button"
          :disabled="joiningRoom"
          @click="handleDirectJoin"
          class="flex w-full items-center justify-center gap-2 rounded-xl bg-brand px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-brand-hover disabled:opacity-60"
        >
          {{ joiningRoom ? 'กำลังเข้าห้อง...' : 'เข้าร่วมห้อง' }}
        </button>
      </div>
    </div>
  </main>

  <!-- เนื้อหาหลักภายในห้อง (สลับเป็นโหมดทีวีเต็มจอได้โดยไม่ตัดการเล่น YouTube) -->
  <main
    v-else
    :class="
      isTvMode
        ? 'fixed inset-0 z-50 flex flex-col bg-black text-white'
        : 'mx-auto max-w-6xl px-4 py-6 sm:px-6'
    "
  >
    <!-- การ์ดค้นหาเพลง YouTube อยู่ด้านบนสุด (ซ่อนในโหมดทีวี) -->
    <section
      v-show="!isTvMode"
      class="mb-6 rounded-3xl border border-slate-200/80 bg-white/90 p-5 shadow-sm backdrop-blur-md dark:border-slate-700/70 dark:bg-slate-900/80"
    >
      <div class="mb-3 flex items-center justify-between">
        <h2 class="flex items-center gap-2 text-base font-bold text-slate-800 dark:text-white">
          <Search class="h-4 w-4 text-pink-500" />
          ค้นหาเพลง / วางลิงก์ YouTube
        </h2>
        <button
          v-if="searchPerformed"
          type="button"
          @click="clearSearch"
          class="text-xs font-medium text-slate-400 transition hover:text-slate-600 dark:hover:text-slate-200"
        >
          ล้างผลค้นหา
        </button>
      </div>

      <form @submit.prevent="handleSearch" class="flex gap-2">
        <div class="relative flex-1">
          <input
            v-model="searchQuery"
            type="text"
            placeholder="พิมพ์ชื่อเพลง ศิลปิน หรือวางลิงก์ YouTube..."
            class="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-9 pl-4 text-sm outline-none transition focus:border-brand focus:ring-2 focus:ring-sky-200 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:ring-sky-500/30"
          />
          <button
            v-if="searchQuery"
            type="button"
            @click="clearSearch"
            class="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-slate-600"
          >
            <X class="h-4 w-4" />
          </button>
        </div>
        <button
          type="submit"
          :disabled="isSearching"
          class="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-hover disabled:opacity-60"
        >
          <Search class="h-4 w-4" />
          {{ isSearching ? 'กำลังหา...' : 'ค้นหา' }}
        </button>
      </form>

      <!-- รายการผลค้นหา -->
      <div v-if="isSearching" class="py-8 text-center text-sm text-slate-400">
        กำลังค้นหาเพลงจาก YouTube...
      </div>

      <div
        v-else-if="searchResults.length > 0"
        class="mt-4 grid max-h-80 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2"
      >
        <div
          v-for="track in searchResults"
          :key="track.youtubeVideoId"
          class="flex items-center gap-3 rounded-2xl border border-slate-100 bg-slate-50/80 p-2.5 transition hover:border-sky-200 hover:bg-white dark:border-slate-800 dark:bg-slate-800/50 dark:hover:border-slate-700 dark:hover:bg-slate-800"
        >
          <div class="relative h-14 w-24 shrink-0 overflow-hidden rounded-xl bg-slate-200 dark:bg-slate-700">
            <img :src="track.thumbnailUrl" :alt="track.title" class="h-full w-full object-cover" />
            <span
              class="absolute right-1 bottom-1 rounded bg-slate-950/80 px-1.5 py-0.5 text-[10px] font-medium text-white"
            >
              {{ formatDuration(track.durationSec) }}
            </span>
          </div>

          <div class="min-w-0 flex-1">
            <p class="line-clamp-1 text-sm font-semibold text-slate-800 dark:text-white">
              {{ decodeHtml(track.title) }}
            </p>
            <p class="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
              {{ track.channelName }}
            </p>
          </div>

          <button
            type="button"
            @click="addTrackToQueue(track)"
            :class="
              addedVideoIds.has(track.youtubeVideoId)
                ? 'bg-emerald-500 text-white'
                : 'bg-pink-500 text-white hover:bg-pink-600'
            "
            class="inline-flex shrink-0 items-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold transition"
          >
            <Check v-if="addedVideoIds.has(track.youtubeVideoId)" class="h-3.5 w-3.5" />
            <Plus v-else class="h-3.5 w-3.5" />
            {{ addedVideoIds.has(track.youtubeVideoId) ? 'เพิ่มแล้ว' : 'เพิ่มคิว' }}
          </button>
        </div>
      </div>

      <p v-else-if="searchPerformed" class="py-6 text-center text-sm text-slate-400">
        ไม่พบเพลงที่ค้นหา ลองเปลี่ยนคำค้นหรือวางลิงก์ YouTube โดยตรง
      </p>
    </section>

    <!-- โครงสร้างหลัก: โหมดปกติ 2 คอลัมน์ / โหมดทีวีเต็มจอเหลือแค่วิดีโอ + แถบล่าง -->
    <div
      :class="
        isTvMode
          ? 'flex min-h-0 flex-1 flex-col'
          : 'grid items-start gap-6 lg:grid-cols-12'
      "
    >
      <!-- คอลัมน์ซ้าย: ตัวเล่น YouTube -->
      <div
        :class="
          isTvMode ? 'flex min-h-0 flex-1 flex-col' : 'space-y-6 lg:col-span-7'
        "
      >
        <section
          :class="
            isTvMode
              ? 'flex min-h-0 flex-1 flex-col bg-black'
              : 'overflow-hidden rounded-3xl border border-slate-200/80 bg-white/90 shadow-sm backdrop-blur-md dark:border-slate-700/70 dark:bg-slate-900/80'
          "
        >
          <!-- หน้าจอวิดีโอ (Host เล่น YouTube / Guest เห็นภาพปกเพื่อไม่ให้เสียงตีกัน) -->
          <div
            :class="isTvMode ? 'relative min-h-0 flex-1 bg-black' : 'relative aspect-video w-full bg-slate-950'"
          >
            <template v-if="partyStore.nowPlaying">
              <YouTubePlayer
                v-if="isHost"
                :video-id="partyStore.nowPlaying.youtubeVideoId"
                @ended="playNextTrack(false)"
                @error="handlePlayerError"
              />

              <div v-else class="relative flex h-full w-full flex-col items-center justify-center p-6 text-center">
                <img
                  :src="partyStore.nowPlaying.thumbnailUrl"
                  :alt="partyStore.nowPlaying.title"
                  class="absolute inset-0 h-full w-full object-cover opacity-30 blur-xl"
                />
                <div class="relative z-10 flex flex-col items-center">
                  <img
                    :src="partyStore.nowPlaying.thumbnailUrl"
                    :alt="partyStore.nowPlaying.title"
                    class="h-32 w-56 rounded-2xl object-cover shadow-2xl ring-2 ring-white/20 sm:h-40 sm:w-72"
                  />
                  <span
                    class="mt-4 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-medium text-white backdrop-blur-md"
                  >
                    <Disc3 class="h-3.5 w-3.5 animate-spin text-pink-300" />
                    กำลังเปิดเสียงบนเครื่องเจ้าของห้อง
                  </span>
                </div>
              </div>
            </template>

            <div
              v-else
              class="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-pink-500/15 via-slate-900 to-sky-500/15 p-6 text-center text-white"
            >
              <div class="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-white/10">
                <Music class="h-7 w-7 text-pink-300" />
              </div>
              <p class="text-base font-semibold">ยังไม่มีเพลงในคิว</p>
              <p class="mt-1 text-xs text-slate-300">
                สแกน QR หรือค้นหาเพลงเพื่อเริ่มเปิดตี้ได้เลย!
              </p>
            </div>
          </div>

          <!-- แถบรายละเอียดเพลงในโหมดปกติ -->
          <div v-if="!isTvMode" class="p-5">
            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0 flex-1">
                <p class="truncate text-base font-bold text-slate-800 dark:text-white">
                  {{ partyStore.nowPlaying ? decodeHtml(partyStore.nowPlaying.title) : 'รอเลือกเพลงแรกของปาร์ตี้...' }}
                </p>
                <div
                  v-if="partyStore.nowPlaying"
                  class="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400"
                >
                  <span>{{ partyStore.nowPlaying.channelName }}</span>
                  <span>·</span>
                  <span
                    class="rounded-full bg-pink-100 px-2 py-0.5 font-medium text-pink-700 dark:bg-pink-500/20 dark:text-pink-300"
                  >
                    ขอโดย {{ partyStore.nowPlaying.requester?.nickname }}
                  </span>
                </div>
              </div>

              <button
                v-if="isHost && partyStore.nowPlaying"
                type="button"
                @click="playNextTrack(true)"
                class="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-pink-500 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-pink-600"
              >
                <SkipForward class="h-3.5 w-3.5" />
                ข้ามเพลง
              </button>
            </div>
          </div>

          <!-- แถบด้านล่างเฉพาะโหมดทีวี: ซ้าย = QR + รหัส | กลาง = NOW (+ข้ามเพลง) & NEXT | ขวา = ออกจากโหมดทีวี -->
          <div
            v-else
            class="flex shrink-0 items-center justify-between gap-4 border-t border-white/10 bg-slate-950 px-4 py-2.5 sm:px-6"
          >
            <!-- ซ้ายสุด: QR Code + รหัสห้อง -->
            <div
              class="flex shrink-0 items-center gap-3 rounded-2xl border border-white/10 bg-white/5 px-2.5 py-1.5"
            >
              <div class="shrink-0 rounded-lg bg-white p-1">
                <QrcodeVue :value="shareUrl" :size="48" level="M" />
              </div>
              <div class="leading-tight">
                <p class="text-[11px] font-medium text-sky-400">สแกนร่วมตี้</p>
                <p class="mt-0.5 font-mono text-lg font-extrabold tracking-widest text-white">
                  {{ roomCode }}
                </p>
              </div>
            </div>

            <!-- ตรงกลาง: NOW (+ ปุ่มข้ามเพลง) และ NEXT -->
            <div class="min-w-0 flex-1 space-y-1.5">
              <!-- แถว NOW -->
              <div class="flex items-center gap-2.5">
                <span
                  class="w-12 shrink-0 rounded-md bg-pink-500 py-0.5 text-center text-[10px] font-bold tracking-wider text-white uppercase"
                >
                  NOW
                </span>
                <div class="flex min-w-0 flex-1 items-center gap-2">
                  <p class="min-w-0 truncate text-sm font-bold text-white">
                    <template v-if="partyStore.nowPlaying">
                      {{ decodeHtml(partyStore.nowPlaying.title) }}
                      <span class="ml-1.5 text-xs font-medium text-pink-400">
                        (ขอโดย: {{ partyStore.nowPlaying.requester?.nickname }})
                      </span>
                    </template>
                    <template v-else>
                      <span class="font-normal text-slate-400">ยังไม่มีเพลงกำลังเล่น...</span>
                    </template>
                  </p>

                  <button
                    v-if="isHost && partyStore.nowPlaying"
                    type="button"
                    @click="playNextTrack(true)"
                    class="inline-flex shrink-0 items-center gap-1 rounded-lg bg-pink-500/20 px-2.5 py-1 text-xs font-semibold text-pink-300 ring-1 ring-pink-500/40 transition hover:bg-pink-500 hover:text-white"
                  >
                    <SkipForward class="h-3.5 w-3.5" />
                    ข้ามเพลง
                  </button>
                </div>
              </div>

              <!-- แถว NEXT -->
              <div class="flex items-center gap-2.5">
                <span
                  class="w-12 shrink-0 rounded-md border border-sky-400/40 bg-sky-500/15 py-0.5 text-center text-[10px] font-bold tracking-wider text-sky-300 uppercase"
                >
                  NEXT
                </span>
                <p class="min-w-0 flex-1 truncate text-xs text-slate-300">
                  <template v-if="nextTrack">
                    {{ decodeHtml(nextTrack.title) }}
                    <span class="ml-1 text-slate-400">({{ nextTrack.requester?.nickname }})</span>
                  </template>
                  <template v-else>
                    <span class="text-slate-500">ยังไม่มีเพลงถัดไปในคิว — สแกน QR ขอเพลงได้เลย</span>
                  </template>
                </p>
              </div>
            </div>

            <!-- ขวาสุด: ปุ่มออกจากโหมดทีวี -->
            <button
              type="button"
              @click="exitTvMode"
              class="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-xs font-semibold text-slate-200 transition hover:bg-white/15 hover:text-white"
            >
              <X class="h-4 w-4" />
              ออกจากโหมดทีวี
            </button>
          </div>
        </section>
      </div>

      <!-- คอลัมน์ขวา (ซ่อนทั้งหมดในโหมดทีวี) -->
      <aside v-show="!isTvMode" class="space-y-6 lg:col-span-5">
        <!-- การ์ดชวนเข้าห้อง + ตั้งค่าห้องฝั่งขวา -->
        <section
          class="rounded-3xl border border-slate-200/80 bg-white/90 p-5 shadow-sm backdrop-blur-md dark:border-slate-700/70 dark:bg-slate-900/80"
        >
          <!-- ส่วนบน: QR + ชื่อห้อง + รหัสตัวใหญ่เด่นๆ -->
          <div class="flex items-center gap-4">
            <button
              type="button"
              @click="showQrModal = true"
              title="กดเพื่อขยาย QR Code"
              class="group relative shrink-0 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm transition hover:scale-105"
            >
              <QrcodeVue :value="shareUrl" :size="82" level="M" />
              <span
                class="absolute inset-0 flex items-center justify-center rounded-2xl bg-slate-900/55 text-[11px] font-semibold text-white opacity-0 transition group-hover:opacity-100"
              >
                ขยาย QR
              </span>
            </button>

            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-2">
                <h1 class="truncate text-base font-bold text-slate-800 dark:text-white">
                  {{ partyStore.room?.hostName }}
                </h1>
                <span
                  :class="
                    isHost
                      ? 'bg-pink-100 text-pink-700 dark:bg-pink-500/20 dark:text-pink-300'
                      : 'bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300'
                  "
                  class="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                >
                  {{ isHost ? 'Host' : `Guest: ${partyStore.myParticipant?.nickname}` }}
                </span>
              </div>

              <p class="mt-1.5 text-[11px] font-medium text-slate-400">รหัสชวนเพื่อนเข้าห้อง</p>
              <p
                class="bg-gradient-to-r from-pink-500 via-indigo-500 to-sky-500 bg-clip-text font-mono text-3xl font-extrabold tracking-[0.2em] text-transparent dark:from-pink-400 dark:via-indigo-300 dark:to-sky-300"
              >
                {{ roomCode }}
              </p>

              <div class="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  @click="copyText(roomCode, 'code')"
                  class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:border-pink-300 hover:text-pink-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                >
                  <Check v-if="copiedCode" class="h-3.5 w-3.5 text-emerald-500" />
                  <Copy v-else class="h-3.5 w-3.5" />
                  คัดลอกรหัส
                </button>
                <button
                  type="button"
                  @click="copyText(shareUrl, 'link')"
                  class="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:border-sky-300 hover:text-brand dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                >
                  <Check v-if="copiedLink" class="h-3.5 w-3.5 text-emerald-500" />
                  <Link2 v-else class="h-3.5 w-3.5" />
                  คัดลอกลิงก์
                </button>
              </div>
            </div>
          </div>

          <!-- ส่วนตั้งค่าห้อง (เฉพาะ Host): Toggle Switch พร้อมคำว่า เปิด/ปิด + ปุ่มโหมดทีวี -->
          <div
            v-if="isHost && partyStore.room"
            class="mt-4 space-y-2.5 border-t border-slate-100 pt-4 dark:border-slate-800"
          >
            <!-- Toggle: Fair Queue -->
            <div
              class="flex items-center justify-between gap-3 rounded-2xl bg-slate-50/90 px-3.5 py-2.5 dark:bg-slate-800/60"
            >
              <div class="min-w-0">
                <p class="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Fair Queue สลับคิวเพื่อน
                </p>
                <p class="text-[11px] text-slate-400">
                  {{ partyStore.room.isFairQueue ? 'สลับคิวให้ทุกคนได้ฟังทั่วถึง' : 'เล่นตามลำดับก่อน-หลัง' }}
                </p>
              </div>

              <div class="flex shrink-0 items-center gap-2.5">
                <span
                  :class="
                    partyStore.room.isFairQueue
                      ? 'text-pink-600 dark:text-pink-400'
                      : 'text-slate-400 dark:text-slate-500'
                  "
                  class="text-xs font-bold"
                >
                  {{ partyStore.room.isFairQueue ? 'เปิด' : 'ปิด' }}
                </span>
                <button
                  type="button"
                  role="switch"
                  :aria-checked="partyStore.room.isFairQueue"
                  @click="toggleFairQueue"
                  :class="
                    partyStore.room.isFairQueue
                      ? 'bg-pink-400 dark:bg-pink-500'
                      : 'bg-slate-300 dark:bg-slate-600'
                  "
                  class="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors"
                >
                  <span
                    :class="partyStore.room.isFairQueue ? 'translate-x-5' : 'translate-x-1'"
                    class="inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform"
                  />
                </button>
              </div>
            </div>

            <!-- Toggle: เปิดรับคนเข้าห้อง -->
            <div
              class="flex items-center justify-between gap-3 rounded-2xl bg-slate-50/90 px-3.5 py-2.5 dark:bg-slate-800/60"
            >
              <div class="min-w-0">
                <p class="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  เปิดรับคนเข้าห้อง
                </p>
                <p class="text-[11px] text-slate-400">
                  {{ partyStore.room.isLocked ? 'ปิดล็อกแล้ว ไม่รับคนใหม่เข้าห้อง' : 'เพื่อนสแกน QR เข้าได้ตลอด' }}
                </p>
              </div>

              <div class="flex shrink-0 items-center gap-2.5">
                <span
                  :class="
                    !partyStore.room.isLocked
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-400 dark:text-slate-500'
                  "
                  class="text-xs font-bold"
                >
                  {{ !partyStore.room.isLocked ? 'เปิด' : 'ปิด' }}
                </span>
                <button
                  type="button"
                  role="switch"
                  :aria-checked="!partyStore.room.isLocked"
                  @click="toggleRoomLock"
                  :class="
                    !partyStore.room.isLocked
                      ? 'bg-emerald-400 dark:bg-emerald-500'
                      : 'bg-slate-300 dark:bg-slate-600'
                  "
                  class="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors"
                >
                  <span
                    :class="!partyStore.room.isLocked ? 'translate-x-5' : 'translate-x-1'"
                    class="inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform"
                  />
                </button>
              </div>
            </div>

            <!-- ปุ่มโหมดทีวี -->
            <button
              type="button"
              @click="enterTvMode"
              class="flex w-full items-center justify-center gap-2 rounded-2xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-xs font-semibold text-indigo-600 transition hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-950/60 dark:text-indigo-300 dark:hover:bg-indigo-900/60"
            >
              <Tv class="h-4 w-4" />
              <span class="translate-y-[1.5px]">เปิดโหมดทีวี (เต็มหน้าจอ)</span>
            </button>
          </div>
        </section>

        <!-- กล่องรายการคิว / เล่นแล้ว / สมาชิก -->
        <section
          class="rounded-3xl border border-slate-200/80 bg-white/90 p-5 shadow-sm backdrop-blur-md dark:border-slate-700/70 dark:bg-slate-900/80"
        >
          <!-- แท็บสลับ คิวเพลง / เล่นแล้ว / สมาชิก -->
          <div class="mb-4 flex items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
            <div class="flex flex-wrap gap-1.5">
              <button
                type="button"
                @click="activeTab = 'queue'"
                :class="
                  activeTab === 'queue'
                    ? 'bg-pink-100 text-pink-700 dark:bg-pink-500/20 dark:text-pink-300'
                    : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                "
                class="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition"
              >
                <ListMusic class="h-3.5 w-3.5" />
                คิวถัดไป ({{ partyStore.queue.length }})
              </button>

              <button
                type="button"
                @click="activeTab = 'history'"
                :class="
                  activeTab === 'history'
                    ? 'bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300'
                    : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                "
                class="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition"
              >
                <History class="h-3.5 w-3.5" />
                เล่นแล้ว ({{ partyStore.history.length }})
              </button>

              <button
                type="button"
                @click="activeTab = 'members'"
                :class="
                  activeTab === 'members'
                    ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300'
                    : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                "
                class="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition"
              >
                <Users class="h-3.5 w-3.5" />
                สมาชิก ({{ partyStore.participants.length }})
              </button>
            </div>
          </div>

          <!-- รายการแท็บ: คิวเพลงถัดไป -->
          <div v-if="activeTab === 'queue'" class="max-h-[460px] space-y-2.5 overflow-y-auto pr-1">
            <div
              v-if="partyStore.queue.length === 0"
              class="flex flex-col items-center justify-center py-12 text-center"
            >
              <ListMusic class="mb-2 h-10 w-10 text-slate-300 dark:text-slate-600" />
              <p class="text-sm text-slate-500 dark:text-slate-400">ยังไม่มีเพลงรอในคิว</p>
              <p class="mt-1 text-xs text-slate-400">ค้นหาเพลงด้านบนแล้วกด "+ เพิ่มคิว" ได้เลย</p>
            </div>

            <div
              v-for="(item, idx) in partyStore.queue"
              :key="item.id"
              class="flex items-center gap-3 rounded-2xl border border-slate-100 bg-slate-50/70 p-2.5 transition hover:border-pink-200 hover:bg-white dark:border-slate-800 dark:bg-slate-800/40 dark:hover:border-slate-700"
            >
              <span
                :class="
                  idx === 0
                    ? 'bg-pink-500 text-white'
                    : 'bg-slate-200/80 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                "
                class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold"
              >
                {{ idx + 1 }}
              </span>

              <img
                :src="item.thumbnailUrl"
                :alt="item.title"
                class="h-12 w-20 shrink-0 rounded-xl object-cover"
              />

              <div class="min-w-0 flex-1">
                <p class="line-clamp-1 text-sm font-semibold text-slate-800 dark:text-white">
                  {{ decodeHtml(item.title) }}
                </p>
                <div class="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
                  <span class="truncate">{{ item.requester?.nickname }}</span>
                  <span>·</span>
                  <span class="inline-flex items-center gap-0.5">
                    <Clock class="h-3 w-3" />
                    {{ formatDuration(item.durationSec) }}
                  </span>
                </div>
              </div>

              <!-- ปุ่มจัดการคิว: เล่นเลย (เฉพาะ Host) + ลบทิ้ง (Host และคนขอเพลง) -->
              <div class="flex shrink-0 items-center gap-1">
                <button
                  v-if="isHost"
                  type="button"
                  @click="playNowTrack(item.id)"
                  title="เล่นเพลงนี้ทันที"
                  class="inline-flex items-center gap-1 rounded-xl bg-pink-100 px-2.5 py-1.5 text-xs font-semibold text-pink-700 transition hover:bg-pink-500 hover:text-white dark:bg-pink-500/20 dark:text-pink-300 dark:hover:bg-pink-500 dark:hover:text-white"
                >
                  <Play class="h-3.5 w-3.5 fill-current" />
                  เล่นเลย
                </button>

                <button
                  v-if="canRemoveTrack(item.requester?.id)"
                  type="button"
                  @click="removeTrack(item.id)"
                  title="ลบเพลงออกจากคิว"
                  class="flex h-8 w-8 items-center justify-center rounded-xl text-slate-400 transition hover:bg-rose-50 hover:text-rose-500 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                >
                  <Trash2 class="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          <!-- รายการแท็บ: ประวัติเพลงที่เล่นแล้ว (มีปุ่มนำกลับเข้าคิว) -->
          <div
            v-else-if="activeTab === 'history'"
            class="max-h-[460px] space-y-2.5 overflow-y-auto pr-1"
          >
            <p
              v-if="partyStore.history.length === 0"
              class="py-12 text-center text-sm text-slate-400"
            >
              ยังไม่มีประวัติเพลงที่เล่นแล้ว
            </p>
            <div
              v-for="item in [...partyStore.history].reverse()"
              :key="item.id"
              class="flex items-center gap-3 rounded-2xl border border-slate-100 bg-slate-50/70 p-2.5 transition hover:border-sky-200 hover:bg-white dark:border-slate-800 dark:bg-slate-800/40 dark:hover:border-slate-700"
            >
              <img
                :src="item.thumbnailUrl"
                :alt="item.title"
                class="h-11 w-18 shrink-0 rounded-lg object-cover"
              />
              <div class="min-w-0 flex-1">
                <p class="line-clamp-1 text-sm font-medium text-slate-700 dark:text-slate-200">
                  {{ decodeHtml(item.title) }}
                </p>
                <p class="mt-0.5 text-xs text-slate-400">
                  ขอโดย {{ item.requester?.nickname }} ·
                  {{ item.status === 'SKIPPED' ? 'ข้ามแล้ว' : 'เล่นจบแล้ว' }}
                </p>
              </div>

              <button
                type="button"
                @click="requeueTrack(item)"
                :class="
                  requeuedIds.has(item.id)
                    ? 'bg-emerald-500 text-white'
                    : 'bg-sky-100 text-sky-700 hover:bg-brand hover:text-white dark:bg-sky-500/20 dark:text-sky-300 dark:hover:bg-sky-500 dark:hover:text-white'
                "
                class="inline-flex shrink-0 items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition"
              >
                <Check v-if="requeuedIds.has(item.id)" class="h-3.5 w-3.5" />
                <RotateCcw v-else class="h-3.5 w-3.5" />
                {{ requeuedIds.has(item.id) ? 'เพิ่มแล้ว' : 'กลับเข้าคิว' }}
              </button>
            </div>
          </div>

          <!-- รายการแท็บ: สมาชิกในห้อง -->
          <div v-else class="max-h-[460px] space-y-2 overflow-y-auto pr-1">
            <div
              v-for="member in partyStore.participants"
              :key="member.id"
              class="flex items-center justify-between rounded-2xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-800/40"
            >
              <div class="flex items-center gap-2.5">
                <span
                  :class="
                    member.isHost
                      ? 'bg-pink-100 text-pink-600 dark:bg-pink-500/20 dark:text-pink-300'
                      : 'bg-sky-100 text-sky-600 dark:bg-sky-500/20 dark:text-sky-300'
                  "
                  class="flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold"
                >
                  {{ member.nickname.charAt(0).toUpperCase() }}
                </span>
                <span class="text-sm font-medium text-slate-700 dark:text-slate-200">
                  {{ member.nickname }}
                  <span
                    v-if="member.id === partyStore.myParticipant?.id"
                    class="ml-1 text-xs text-slate-400"
                  >
                    (คุณ)
                  </span>
                </span>
              </div>
              <span
                :class="
                  member.isHost
                    ? 'bg-pink-100 text-pink-700 dark:bg-pink-500/20 dark:text-pink-300'
                    : 'bg-slate-200/70 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                "
                class="rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
              >
                {{ member.isHost ? 'เจ้าของห้อง' : 'เพื่อนร่วมตี้' }}
              </span>

              <button
                  v-if="isHost && !member.isHost"
                  type="button"
                  @click="kickMember(member.id, member.nickname)"
                  title="ลบออกจากห้อง"
                  class="inline-flex items-center gap-1 rounded-xl bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-600 transition hover:bg-rose-500 hover:text-white dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-500 dark:hover:text-white"
                >
                  <UserX class="h-3.5 w-3.5" />
                  ลบออก
                </button>
            </div>
          </div>
        </section>
      </aside>
    </div>
  </main>

  <!-- Modal ขยาย QR Code ชวนเพื่อน -->
  <div
    v-if="showQrModal"
    @click.self="showQrModal = false"
    class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
  >
    <div
      class="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-2xl dark:border-slate-700 dark:bg-slate-900"
    >
      <div class="mb-2 flex items-center justify-between">
        <h3 class="text-base font-bold text-slate-800 dark:text-white">ชวนเพื่อนเข้าห้อง</h3>
        <button
          type="button"
          @click="showQrModal = false"
          class="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
        >
          <X class="h-5 w-5" />
        </button>
      </div>

      <p class="text-xs text-slate-500 dark:text-slate-400">
        สแกน QR Code หรือกรอกรหัส 5 หลักเพื่อขอเพลง
      </p>

      <div class="my-5 inline-block rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
        <QrcodeVue :value="shareUrl" :size="200" level="M" />
      </div>

      <p
        class="bg-gradient-to-r from-pink-500 via-indigo-500 to-sky-500 bg-clip-text font-mono text-4xl font-extrabold tracking-[0.2em] text-transparent"
      >
        {{ roomCode }}
      </p>

      <div class="mt-5 flex gap-2">
        <button
          type="button"
          @click="copyText(roomCode, 'code')"
          class="flex-1 rounded-xl border border-slate-200 bg-slate-50 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          คัดลอกรหัส
        </button>
        <button
          type="button"
          @click="copyText(shareUrl, 'link')"
          class="flex-1 rounded-xl bg-brand py-2.5 text-xs font-semibold text-white transition hover:bg-brand-hover"
        >
          คัดลอกลิงก์
        </button>
      </div>
    </div>
  </div>
</template>