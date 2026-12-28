import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Configuracion de las pruebas del frontend.
//
// El proyecto no tenia runner de pruebas: se usa vitest, que comparte la
// configuracion de Vite. El entorno es jsdom porque hay pruebas de componentes
// (el generador de prompts edita y copia texto).
export default defineConfig({
  plugins: [react()],
  test: {
    // Los globales hacen que el limpiado automatico de testing-library
    // funcione: sin el, el DOM de una prueba se acumula en la siguiente.
    globals: true,
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
