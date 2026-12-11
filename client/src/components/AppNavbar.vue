<script setup lang="ts">
import { Music, Moon, Sun } from 'lucide-vue-next';
import { useTheme } from '../composables/useTheme';

const { isDark, toggleTheme } = useTheme();
</script>

<template>
  <header
    class="sticky top-0 z-30 border-b border-slate-200/70 bg-white/80 backdrop-blur-md transition-colors dark:border-slate-700/70 dark:bg-slate-900/75"
  >
    <div class="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
      <!-- โลโก้ Partysong -->
      <RouterLink to="/" class="flex items-center gap-2.5">
        <div
          class="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-pink-400 to-sky-500 text-white shadow-sm"
        >
          <Music class="h-5 w-5" />
        </div>
        <span
          class="bg-gradient-to-r from-pink-500 via-indigo-500 to-sky-500 bg-clip-text text-xl font-bold tracking-tight text-transparent dark:from-pink-300 dark:via-indigo-300 dark:to-sky-300"
        >
          Partysong
        </span>
      </RouterLink>

      <!-- พื้นที่ตรงกลาง (เช่น ช่องค้นหาในหน้าห้อง) -->
      <div class="hidden flex-1 justify-center md:flex">
        <slot name="center" />
      </div>

      <!-- ปุ่มขวา: Toggle เปลี่ยนธีม + Slot เสริม (เช่น ปุ่มออกห้อง) -->
      <div class="flex items-center gap-2.5">
        <button
          type="button"
          @click="toggleTheme"
          :aria-label="isDark ? 'เปลี่ยนเป็นโหมดสว่าง' : 'เปลี่ยนเป็นโหมดมืด'"
          class="relative inline-flex h-9 w-16 items-center rounded-full border border-slate-200 bg-slate-100 p-1 transition-colors hover:border-sky-300 dark:border-slate-700 dark:bg-slate-800"
        >
          <span
            class="flex h-7 w-7 items-center justify-center rounded-full bg-white text-amber-500 shadow-sm transition-transform duration-300 dark:translate-x-7 dark:bg-slate-950 dark:text-sky-300"
          >
            <Sun v-if="!isDark" class="h-4 w-4" />
            <Moon v-else class="h-4 w-4" />
          </span>
        </button>

        <slot name="right" />
      </div>
    </div>
  </header>
</template>