import { defineConfig } from 'vite';

export default defineConfig({
  // Относительные пути: игру можно положить в любую папку хостинга (GitHub Pages, Cloudflare Pages и т.д.)
  base: './',
  build: {
    // Чуть старее, чем по умолчанию, — чтобы игра открывалась и на не самых новых телефонах
    target: 'es2020',
  },
  server: {
    port: 5173,
  },
});
