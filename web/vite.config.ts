import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// The two programs share this part and nothing of each other's screens. `--mode reader` and `--mode keeper` build one
// of them; the development server opens both, index.html and keeper.html.
const pages: Record<string, string> = { reader: 'index.html', keeper: 'keeper.html' };

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  server: { host: '127.0.0.1', port: 47200, strictPort: true },
  build: pages[mode]
    ? { outDir: `dist/${mode}`, rollupOptions: { input: pages[mode] } }
    : { rollupOptions: { input: Object.values(pages) } },
  test: {
    // tokens.test.ts reads tokens.css as text; without this a test sees every CSS file as empty.
    css: true,
    include: ['src/**/*.test.{ts,tsx}', 'tests/**/*.test.{ts,tsx}'],
  },
}));
