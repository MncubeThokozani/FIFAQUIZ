import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined

          if (
            id.includes('react') ||
            id.includes('react-dom') ||
            id.includes('react-router') ||
            id.includes('lottie-react') ||
            id.includes('react-confetti') ||
            id.includes('@lottiefiles/dotlottie')
          ) {
            return 'react-vendor'
          }

          if (id.includes('@rails/actioncable')) {
            return 'realtime-vendor'
          }

          return 'vendor'
        },
      },
    },
  },
  server: {
    proxy: {
      '/cable': {
        target: 'ws://localhost:3000',
        ws: true,
      },
    },
  },
})
