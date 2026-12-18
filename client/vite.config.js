import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

const src = (p) => path.resolve(__dirname, './src', p)

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': src(''),
      '@components': src('components'),
      '@pages': src('pages'),
      '@layouts': src('layouts'),
      '@contexts': src('contexts'),
      '@services': src('services'),
      '@features': src('features'),
      '@utils': src('utils'),
    },
  },
  server: { port: 3000, strictPort: true },
  preview: { port: 3000 },
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom', 'react-router-dom'],
        },
      },
    },
  },
})
