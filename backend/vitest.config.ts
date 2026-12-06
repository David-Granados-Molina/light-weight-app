import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    // Las pruebas hablan con la base de la rama de desarrollo, así que van de
    // una en una: dos ficheros a la vez se pisarían los datos de prueba.
    fileParallelism: false,
    // Neon despierta la base en la primera consulta, y eso tarda.
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
