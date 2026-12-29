/**
 * Comprobacion del diseño en varios tamaños de telefono.
 *
 * Lanza el banco de pruebas (`mobile-preview.mjs`) a los anchos que importan
 * y resume el resultado: si alguna vista se sale de la pantalla, avisa.
 *
 *   npm run mobile:check
 *
 * El servidor de desarrollo tiene que estar corriendo en el puerto 1420.
 */

import { spawn } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = dirname(fileURLToPath(import.meta.url));
const banco = join(aqui, 'mobile-preview.mjs');

/** Tamaños que se comprueban: movil pequeno, movil normal, movil grande y tablet. */
const TAMANOS = [
  { ancho: 360, alto: 780 },
  { ancho: 390, alto: 844 },
  { ancho: 430, alto: 932 },
  { ancho: 768, alto: 1024 },
];

/** Cada medida necesita su propio puerto de DevTools. */
const PUERTO_BASE = 9500;

function ejecutar(ancho, alto, puerto) {
  return new Promise((resolver) => {
    const proceso = spawn(
      process.execPath,
      [
        banco,
        '--ancho', String(ancho),
        '--alto', String(alto),
        '--puerto', String(puerto),
        '--salida', `preview-mobile/check-${ancho}`,
      ],
      { stdio: ['ignore', 'pipe', 'pipe'] }
    );

    let salida = '';
    proceso.stdout.on('data', (d) => { salida += d.toString(); });
    proceso.stderr.on('data', (d) => { salida += d.toString(); });

    proceso.on('close', (codigo) => {
      const lineas = salida.split('\n');
      // Los problemas se listan con un guion delante. La frase "Ninguna
      // seccion se sale de la pantalla" es un exito, no un problema.
      const problemas = lineas
        .filter((l) => /^\s*-\s/.test(l))
        .map((l) => l.trim());
      resolver({ ancho, alto, codigo, problemas, salida });
    });
  });
}

const resultados = [];

for (let i = 0; i < TAMANOS.length; i++) {
  const { ancho, alto } = TAMANOS[i];
  console.log(`\n▸ ${ancho}x${alto}`);
  const r = await ejecutar(ancho, alto, PUERTO_BASE + i);
  resultados.push(r);
  for (const linea of r.problemas) console.log(`  ${linea}`);
}

const fallos = resultados.filter((r) => r.codigo !== 0 || r.problemas.length > 0);

console.log('\n──────────────────────────────');
for (const r of resultados) {
  const ok = r.codigo === 0 && r.problemas.length === 0;
  console.log(`${ok ? 'OK  ' : 'FALLA'} ${r.ancho}x${r.alto}`);
}

if (fallos.length > 0) {
  console.log('\nHay medidas con problemas.');
  process.exitCode = 1;
} else {
  console.log('\nNinguna vista se sale de la pantalla en ningun tamaño.');
}
