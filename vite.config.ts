import { defineConfig } from 'vite';
import { config } from './src/config.ts';
import { share } from './tools/share.ts';

export default defineConfig({
  base: './',
  plugins: [share(config.siteUrl)],
  server: { port: 5312, strictPort: true, watch: { ignored: ['**/pipeline/**', '**/public/data/**'] } },
  preview: { port: 5312, strictPort: true },
  build: { target: 'es2022', assetsInlineLimit: 0 },
  test: { include: ['tests/**/*.test.ts'] },
} as never);
