<script setup lang="ts">
import { useTheme } from './composables/useTheme';
useTheme(); // โหลดธีมที่บันทึกไว้ตั้งแต่เปิดเว็บ
</script>

<template>
  <div class="min-h-screen bg-pastel-canvas text-slate-800 dark:text-slate-100">
    <RouterView />
  </div>
</template>