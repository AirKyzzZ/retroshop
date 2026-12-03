import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // le port 8080 est en dur dans server.js : un seul serveur a la fois
    fileParallelism: false,
  },
});
