import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative asset paths work under https://<user>.github.io/<repo>/ and locally.
  base: './',
  plugins: [react(), tailwindcss()],
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    // Generating includes a search for the all-wholesaler layout; slow machines need the room.
    testTimeout: 20_000,
  },
});
