import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    // Installable on the phone, and opens offline. Data stays in the phone's browser storage.
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['apple-touch-icon.png'],
      manifest: {
        name: 'Stok Dapur',
        short_name: 'Stok Dapur',
        description: 'What is in the kitchen, what to use first, and what to cook with it.',
        lang: 'en',
        start_url: '/',
        display: 'standalone',
        background_color: '#f3eee4',
        theme_color: '#f3eee4',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,webp,svg,woff2}'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        // /api/* are Pages Functions: let them reach the network, never answer them with the app shell
        navigateFallbackDenylist: [/^\/api\//],
        // expiry notifications: push and notification-tap handlers
        importScripts: ['push-sw.js'],
      },
    }),
  ],
  server: { port: 5173, host: true },
});
