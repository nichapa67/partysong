<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue';

const props = defineProps<{
  videoId: string;
}>();

const emit = defineEmits<{
  (e: 'ended'): void;
  (e: 'error', code: number): void;
}>();

const containerRef = ref<HTMLDivElement | null>(null);
let player: any = null;
let isPlayerReady = false;

function loadYouTubeApi(): Promise<void> {
  return new Promise((resolve) => {
    const win = window as any;
    if (win.YT && win.YT.Player) {
      resolve();
      return;
    }

    const prevCallback = win.onYouTubeIframeAPIReady;
    win.onYouTubeIframeAPIReady = () => {
      if (typeof prevCallback === 'function') prevCallback();
      resolve();
    };

    if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      document.head.appendChild(tag);
    }
  });
}

function initPlayer(videoId: string) {
  const win = window as any;
  if (!containerRef.value || !win.YT?.Player) return;

  player = new win.YT.Player(containerRef.value, {
    width: '100%',
    height: '100%',
    videoId,
    playerVars: {
      autoplay: 1,
      rel: 0,
      modestbranding: 1,
      playsinline: 1,
    },
    events: {
      onReady: (event: any) => {
        isPlayerReady = true;
        event.target.playVideo();
      },
      onStateChange: (event: any) => {
        // 0 = YT.PlayerState.ENDED (เล่นจบเพลง -> แจ้งให้ดึงคิวถัดไป)
        if (event.data === 0) {
          emit('ended');
        }
      },
      onError: (event: any) => {
        emit('error', event.data);
      },
    },
  });
}

onMounted(async () => {
  await loadYouTubeApi();
  if (props.videoId) {
    initPlayer(props.videoId);
  }
});

watch(
  () => props.videoId,
  (newId) => {
    if (!newId) {
      if (player && isPlayerReady) player.stopVideo();
      return;
    }

    if (player && isPlayerReady) {
      player.loadVideoById(newId);
    } else if (!player) {
      initPlayer(newId);
    }
  },
);

onUnmounted(() => {
  if (player && typeof player.destroy === 'function') {
    player.destroy();
    player = null;
    isPlayerReady = false;
  }
});
</script>

<template>
  <div class="relative h-full w-full overflow-hidden bg-slate-950">
    <div ref="containerRef" class="h-full w-full" />
  </div>
</template>