import { defineConfig } from 'vite';

export default defineConfig({
  assetsInclude: ['**/*.gltf', '**/*.glb', '**/*.bin'],
  server: {
    open: true,
  },
});
