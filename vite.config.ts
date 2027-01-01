import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
    dedupe: ['react', 'react-dom', 'three'],
  },
  optimizeDeps: {
    include: [
      'react',
      'react-dom',
      'react-dom/client',
      'react/jsx-runtime',
      'framer-motion',
      'lucide-react',
      'sonner',
      'three',
      'three/addons/postprocessing/EffectComposer.js',
      'three/addons/postprocessing/RenderPass.js',
      'three/addons/postprocessing/UnrealBloomPass.js',
      'three/addons/postprocessing/ShaderPass.js',
      'three/addons/postprocessing/OutputPass.js',
      'three/addons/postprocessing/BokehPass.js',
      'three/addons/postprocessing/AfterimagePass.js',
      'three/addons/environments/RoomEnvironment.js',
      'clsx',
      'tailwind-merge',
    ],
  },
  server: {
    allowedHosts: true,
    cors: true,
    proxy: {
      '/mp': {
        target: 'ws://localhost:3002',
        ws: true,
        rewrite: (p) => p.replace(/^\/mp/, ''),
      },
    },
  },
})
