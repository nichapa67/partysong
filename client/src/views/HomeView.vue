<script setup lang="ts">
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { AlertCircle, Headphones, Radio} from 'lucide-vue-next';
import AppNavbar from '../components/AppNavbar.vue';
import { partyApi } from '../services/api';
import { usePartyStore } from '../stores/party.store';


const router = useRouter();
const partyStore = usePartyStore();

const hostName = ref('เจ้าของห้อง');
const isFairQueue = ref(true);
const joinCode = ref('');
const guestNickname = ref('');

const loadingHost = ref(false);
const loadingGuest = ref(false);
const errorMsg = ref('');

async function handleCreateRoom() {
  if (!hostName.value.trim()) return;
  errorMsg.value = '';
  loadingHost.value = true;
  try {
    const res = await partyApi.createRoom(hostName.value.trim(), isFairQueue.value);
    partyStore.saveSession(res.roomCode, res.participant, res.hostSecret);
    router.push(`/r/${res.roomCode}`);
  } catch (err: any) {
    errorMsg.value = err.message;
  } finally {
    loadingHost.value = false;
  }
}

async function handleJoinRoom() {
  if (!joinCode.value.trim() || !guestNickname.value.trim()) {
    errorMsg.value = 'กรุณากรอกรหัสห้อง 5 หลักและชื่อเล่นของคุณ';
    return;
  }
  errorMsg.value = '';
  loadingGuest.value = true;
  try {
    const res = await partyApi.joinRoom(joinCode.value, guestNickname.value.trim());
    partyStore.saveSession(res.roomCode, res.participant);
    router.push(`/r/${res.roomCode}`);
  } catch (err: any) {
    errorMsg.value = err.message;
  } finally {
    loadingGuest.value = false;
  }
}
</script>

<template>
  <!-- Popup แจ้งเตือน Error ตรงกลางจอ -->
  <Transition
    enter-active-class="transition duration-200 ease-out"
    enter-from-class="opacity-0"
    enter-to-class="opacity-100"
    leave-active-class="transition duration-150 ease-in"
    leave-from-class="opacity-100"
    leave-to-class="opacity-0"
  >
    <div
      v-if="errorMsg"
      @click.self="errorMsg = ''"
      class="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
    >
      <div
        class="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-2xl dark:border-slate-700 dark:bg-slate-900"
      >
        <div
          class="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-100 text-rose-500 dark:bg-rose-500/20 dark:text-rose-300"
        >
          <AlertCircle class="h-6 w-6" />
        </div>

        <h3 class="text-lg font-bold text-slate-800 dark:text-white">แจ้งเตือน</h3>
        <p class="mt-2 text-sm leading-relaxed text-slate-500 dark:text-slate-400">
          {{ errorMsg }}
        </p>

        <button
          type="button"
          @click="errorMsg = ''"
          class="mt-6 w-full rounded-xl bg-rose-500 py-2.5 text-sm font-semibold text-white transition hover:bg-rose-600"
        >
          ตกลง
        </button>
      </div>
    </div>
  </Transition>
  <AppNavbar />

  <main class="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
    <!-- ส่วนหัวข้อหลักด้านบนของการ์ด -->
    <section class="mb-8 text-center sm:mb-10">
      <h1 class="text-2xl font-bold tracking-tight text-slate-800 sm:text-4xl dark:text-white">
        เปิดห้องปาร์ตี้ แล้วมาสนุกไปด้วยกัน!
      </h1>
      <p class="mx-auto mt-2.5 max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base dark:text-slate-300">
        สร้างห้องของคุณ แชร์ให้เพื่อน แล้วให้ทุกคนเข้ามาเลือกเพลงที่อยากฟังและต่อคิวเพลงได้ทันที
      </p>
    </section>

    <!-- การ์ดหลัก 2 ฝั่ง -->
    <div class="grid gap-6 md:grid-cols-2">
      <!-- การ์ด Host -->
      <section
        class="flex flex-col justify-between rounded-3xl border border-slate-200/80 bg-white/90 p-7 shadow-sm backdrop-blur-md transition-colors dark:border-slate-700/70 dark:bg-slate-900/80"
      >
        <div>
          <span
            class="inline-flex items-center gap-1.5 rounded-full bg-pink-100 px-3 py-1 text-xs font-semibold text-pink-700 dark:bg-pink-500/20 dark:text-pink-300"
          >
            <Radio class="h-3.5 w-3.5 shrink-0" />
            <span class="translate-y-[1.0px]">เจ้าของห้อง (Host)</span>
          </span>

          <h2 class="mt-4 text-2xl font-bold text-slate-800 dark:text-white">สร้างห้องเปิดเพลง</h2>
          <p class="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
            สร้าง QR Code ให้เพื่อนเข้าได้ทันที พร้อมตัวเล่น YouTube ต่อคิวอัตโนมัติ
          </p>

          <div class="mt-6 space-y-4">
            <div>
              <label class="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
                ชื่อห้อง / ชื่อเจ้าของห้อง
              </label>
              <input
                v-model="hostName"
                type="text"
                maxlength="30"
                placeholder="เช่น เจ้าของห้อง"
                class="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none transition focus:border-pink-400 focus:ring-2 focus:ring-pink-200 dark:border-slate-700 dark:bg-slate-800/90 dark:text-white dark:focus:ring-pink-500/30"
              />
            </div>

            <!-- สวิตช์ Fair Queue -->
            <div class="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3 dark:bg-slate-800/60">
              <div>
                <p class="text-sm font-medium text-slate-700 dark:text-slate-200">Fair Queue สลับคิวเพื่อน</p>
                <p class="text-xs text-slate-500 dark:text-slate-400">จัดคิวสลับให้ทุกคนได้ฟังอย่างเท่าเทียม</p>
              </div>
              <button
                type="button"
                @click="isFairQueue = !isFairQueue"
                :class="isFairQueue ? 'bg-pink-400 dark:bg-pink-500' : 'bg-slate-300 dark:bg-slate-600'"
                class="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors"
              >
                <span
                  :class="isFairQueue ? 'translate-x-5' : 'translate-x-1'"
                  class="inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform"
                />
              </button>
            </div>
          </div>
        </div>

        <!-- ปุ่มเปิดตี้สีชมพู -->
        <button
          type="button"
          :disabled="loadingHost"
          @click="handleCreateRoom"
          class="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-pink-500 px-5 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-pink-600 disabled:opacity-60 dark:bg-pink-500 dark:hover:bg-pink-600"
        >
          {{ loadingHost ? 'กำลังสร้างห้อง...' : 'เปิดห้อง & รับ QR Code' }}
        </button>
      </section>

      <!-- การ์ด Guest -->
      <section
        class="flex flex-col justify-between rounded-3xl border border-slate-200/80 bg-white/90 p-7 shadow-sm backdrop-blur-md transition-colors dark:border-slate-700/70 dark:bg-slate-900/80"
      >
        <div>
          <span
            class="inline-flex items-center gap-1.5 rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold text-sky-700 dark:bg-sky-500/20 dark:text-sky-300"
          >
            <Headphones class="h-3.5 w-3.5 shrink-0" />
            <span class="translate-y-[1.5px]">เพื่อนร่วมตี้ (Guest)</span>
          </span>

          <h2 class="mt-4 text-2xl font-bold text-slate-800 dark:text-white">เข้าร่วมห้องด้วยรหัส</h2>
          <p class="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
            สแกน QR หรือพิมพ์รหัสห้อง 5 หลักตรงนี้ก็ขอเพลงได้เลย
          </p>

          <div class="mt-6 space-y-4">
            <div>
              <label class="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
                รหัสห้อง 5 หลัก
              </label>
              <input
                v-model="joinCode"
                type="text"
                maxlength="5"
                placeholder="เช่น T3RSV"
                class="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm uppercase tracking-widest outline-none transition focus:border-brand focus:ring-2 focus:ring-sky-200 dark:border-slate-700 dark:bg-slate-800/90 dark:text-white dark:focus:ring-sky-500/30"
              />
            </div>

            <div>
              <label class="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
                ชื่อเล่นของคุณ
              </label>
              <input
                v-model="guestNickname"
                type="text"
                maxlength="30"
                placeholder="เช่น บอส, มายด์"
                @keyup.enter="handleJoinRoom"
                class="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none transition focus:border-brand focus:ring-2 focus:ring-sky-200 dark:border-slate-700 dark:bg-slate-800/90 dark:text-white dark:focus:ring-sky-500/30"
              />
            </div>
          </div>
        </div>

        <button
          type="button"
          :disabled="loadingGuest"
          @click="handleJoinRoom"
          class="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-brand px-5 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-hover disabled:opacity-60"
        >
          {{ loadingGuest ? 'กำลังเข้าห้อง...' : 'เข้าร่วมปาร์ตี้เพลง' }}
        </button>
      </section>
    </div>

    <!-- การ์ด 3 ขั้นตอนด้านล่าง (เลข 1 2 3 อยู่บรรทัดเดียวกับหัวข้อ) -->
    <div class="mt-8 grid gap-4 sm:grid-cols-3">
      <div
        class="rounded-2xl border border-slate-200/70 bg-white/80 p-5 backdrop-blur-sm dark:border-slate-700/60 dark:bg-slate-900/65"
      >
        <div class="flex items-center gap-2.5">
          <span
            class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-pink-100 text-sm font-bold text-pink-600 dark:bg-pink-500/20 dark:text-pink-300"
          >
            1
          </span>
          <h3 class="font-semibold text-slate-800 dark:text-white">สร้างห้อง & รับ QR ทันที</h3>
        </div>
        <p class="mt-2.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          เปิดห้องบนเครื่องที่ต่อลำโพงหรือทีวี ได้รหัสห้อง 5 หลักและ QR Code พร้อมแชร์ให้เพื่อน
        </p>
      </div>

      <div
        class="rounded-2xl border border-slate-200/70 bg-white/80 p-5 backdrop-blur-sm dark:border-slate-700/60 dark:bg-slate-900/65"
      >
        <div class="flex items-center gap-2.5">
          <span
            class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sm font-bold text-sky-600 dark:bg-sky-500/20 dark:text-sky-300"
          >
            2
          </span>
          <h3 class="font-semibold text-slate-800 dark:text-white">สแกน QR ขอเพลงเอง</h3>
        </div>
        <p class="mt-2.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          สแกน QR จากมือถือ หรือ พิมพ์รหัสห้อง 5 หลักก็สามารถค้นหาและส่งเพลงเข้าคิวได้ทันที
        </p>
      </div>

      <div
        class="rounded-2xl border border-slate-200/70 bg-white/80 p-5 backdrop-blur-sm dark:border-slate-700/60 dark:bg-slate-900/65"
      >
        <div class="flex items-center gap-2.5">
          <span
            class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-sm font-bold text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300"
          >
            3
          </span>
          <h3 class="font-semibold text-slate-800 dark:text-white">สลับคิวเท่าเทียม (Fair Queue)</h3>
        </div>
        <p class="mt-2.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          เล่นต่อเนื่องผ่านตัวเล่น YouTube พร้อมซิงก์คิวแบบ Real-time ให้เพื่อนทุกคนได้ฟังทั่วถึง
        </p>
      </div>
    </div>
  </main>
</template>