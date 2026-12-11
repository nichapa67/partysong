import { ref } from 'vue';

const isDark = ref(false);
let initialized = false;

function applyTheme(dark: boolean) {
  isDark.value = dark;
  document.documentElement.classList.toggle('dark', dark);
  localStorage.setItem('partysong-theme', dark ? 'dark' : 'light');
}

export function useTheme() {
  if (!initialized) {
    initialized = true;
    const saved = localStorage.getItem('partysong-theme');
    if (saved === 'dark') {
      applyTheme(true);
    } else if (saved === 'light') {
      applyTheme(false);
    } else {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      applyTheme(prefersDark);
    }
  }

  const toggleTheme = () => applyTheme(!isDark.value);

  return { isDark, toggleTheme };
}