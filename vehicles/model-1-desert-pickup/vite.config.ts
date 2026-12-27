import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'lucide-react',
        '@babylonjs/core/Cameras/arcRotateCamera',
        '@babylonjs/core/Cameras/freeCamera',
        '@babylonjs/core/Engines/engine',
        '@babylonjs/core/Engines/Extensions/engine.alpha',
        '@babylonjs/core/Engines/Extensions/engine.dynamicTexture',
        '@babylonjs/core/Lights/directionalLight',
        '@babylonjs/core/Lights/hemisphericLight',
        '@babylonjs/core/Lights/Shadows/shadowGenerator',
        '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent',
        '@babylonjs/core/Materials/standardMaterial',
        '@babylonjs/core/Materials/Textures/dynamicTexture',
        '@babylonjs/core/Maths/math.color',
        '@babylonjs/core/Maths/math.vector',
        '@babylonjs/core/Meshes/Builders/boxBuilder',
        '@babylonjs/core/Meshes/Builders/cylinderBuilder',
        '@babylonjs/core/Meshes/Builders/discBuilder',
        '@babylonjs/core/Meshes/Builders/groundBuilder',
        '@babylonjs/core/Meshes/Builders/planeBuilder',
        '@babylonjs/core/Meshes/Builders/sphereBuilder',
        '@babylonjs/core/Meshes/Builders/torusBuilder',
        '@babylonjs/core/Meshes/mesh',
        '@babylonjs/core/Meshes/thinInstanceMesh',
        '@babylonjs/core/Meshes/transformNode',
        '@babylonjs/core/scene',
        '@babylonjs/core/Shaders/default.fragment',
        '@babylonjs/core/Shaders/default.vertex',
        '@babylonjs/core/Shaders/shadowMap.fragment',
        '@babylonjs/core/Shaders/shadowMap.vertex',
      ],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
