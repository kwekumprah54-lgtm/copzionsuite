import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig, loadEnv } from 'vite';

function cleanEnvValue(value?: string): string {
  return (value || '').trim().replace(/^['"]|['"]$/g, '').trim();
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');

  const resolvedSupabaseUrl =
    cleanEnvValue(env.VITE_SUPABASE_URL) ||
    cleanEnvValue(process.env.VITE_SUPABASE_URL) ||
    cleanEnvValue(env.NEXT_PUBLIC_SUPABASE_URL) ||
    cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_URL) ||
    cleanEnvValue(env.SUPABASE_URL) ||
    cleanEnvValue(process.env.SUPABASE_URL) ||
    cleanEnvValue(env.REACT_APP_SUPABASE_URL) ||
    cleanEnvValue(process.env.REACT_APP_SUPABASE_URL);

  const resolvedSupabaseAnonKey =
    cleanEnvValue(env.VITE_SUPABASE_ANON_KEY) ||
    cleanEnvValue(process.env.VITE_SUPABASE_ANON_KEY) ||
    cleanEnvValue(env.VITE_SUPABASE_PUBLISHABLE_KEY) ||
    cleanEnvValue(process.env.VITE_SUPABASE_PUBLISHABLE_KEY) ||
    cleanEnvValue(env.VITE_SUPABASE_PUBLISHABLE_DEFAULT_KEY) ||
    cleanEnvValue(process.env.VITE_SUPABASE_PUBLISHABLE_DEFAULT_KEY) ||
    cleanEnvValue(env.NEXT_PUBLIC_SUPABASE_ANON_KEY) ||
    cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) ||
    cleanEnvValue(env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY) ||
    cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY) ||
    cleanEnvValue(env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) ||
    cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) ||
    cleanEnvValue(env.SUPABASE_ANON_KEY) ||
    cleanEnvValue(process.env.SUPABASE_ANON_KEY) ||
    cleanEnvValue(env.SUPABASE_PUBLISHABLE_KEY) ||
    cleanEnvValue(process.env.SUPABASE_PUBLISHABLE_KEY) ||
    cleanEnvValue(env.SUPABASE_PUBLISHABLE_DEFAULT_KEY) ||
    cleanEnvValue(process.env.SUPABASE_PUBLISHABLE_DEFAULT_KEY) ||
    cleanEnvValue(env.REACT_APP_SUPABASE_ANON_KEY) ||
    cleanEnvValue(process.env.REACT_APP_SUPABASE_ANON_KEY);

  return {
    define: {
      __APP_SUPABASE_URL__: JSON.stringify(resolvedSupabaseUrl),
      __APP_SUPABASE_ANON_KEY__: JSON.stringify(resolvedSupabaseAnonKey),
    },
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
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      chunkSizeWarningLimit: 700,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return;
            if (id.includes('xlsx')) return 'vendor-xlsx';
            if (id.includes('recharts') || id.includes('d3-')) return 'vendor-charts';
            if (id.includes('@supabase')) return 'vendor-supabase';
            if (id.includes('motion') || id.includes('framer-motion')) return 'vendor-motion';
            if (id.includes('lucide-react')) return 'vendor-icons';
            if (id.includes('react-dom') || id.includes('/react/')) return 'vendor-react';
          },
        },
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
