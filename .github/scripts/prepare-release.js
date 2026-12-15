/**
 * Prepara los datos de la publicacion de una release: que version se va a
 * publicar, si es pre-release, que notas lleva y que instaladores se pueden
 * empaquetar en Windows.
 *
 * El trabajo vive en Node y no en un script de shell por una razon practica:
 * el runner de Windows usa PowerShell por defecto, y un script de bash ahi se
 * parsea como PowerShell y revienta. Con Node el mismo script corre igual en
 * los cuatro runners, y ademas se puede probar en local sin bash.
 *
 * Variables de entorno:
 *   ETIQUETA        etiqueta que disparo la publicacion (app-v0.2.3-beta.1)
 *   VERSION_MANUAL  version escrita a mano en la publicacion manual
 *   GITHUB_OUTPUT   fichero donde se escriben las salidas del paso
 *
 * Salidas:
 *   version      la version que se publica
 *   prerelease   si la release va marcada como pre-release
 *   bundles      instaladores extra para el comando de Tauri (vacio si no
 *                hace falta: en Windows, una beta solo se empaqueta con NSIS)
 *   notes        las notas de la release
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const leer = (relativo) => fs.readFileSync(path.join(RAIZ, relativo), 'utf8');

function versionDeTauriConf() {
  return JSON.parse(leer('src-tauri/tauri.conf.json')).version;
}

function versionDelPaquete() {
  return JSON.parse(leer('package.json')).version;
}

function versionDeTypeScript() {
  const encontrado = leer('src/utils/version.ts').match(/export const VERSION\s*=\s*'([^']*)'/);
  return encontrado ? encontrado[1].trim() : '';
}

function versionDelCrate() {
  const encontrado = leer('src-tauri/Cargo.toml').match(/^version\s*=\s*"([^"]*)"/m);
  return encontrado ? encontrado[1].trim() : '';
}

/**
 * Saca el apartado del changelog que pertenece a una version: desde su
 * encabezado hasta el separador o el apartado siguiente.
 */
function extraerNotas(changelog, version) {
  const notas = [];
  let dentro = false;

  for (const linea of changelog.split(/\r?\n/)) {
    if (linea.startsWith('## [')) {
      if (dentro) break;
      if (linea.includes(`[${version}]`)) {
        dentro = true;
        notas.push(linea);
      }
      continue;
    }
    if (!dentro) continue;
    if (/^---\s*$/.test(linea)) break;
    notas.push(linea);
  }

  return dentro ? notas.join('\n').trim() : '';
}

/**
 * GitHub separa los valores de varias lineas con un delimitador que no puede
 * aparecer dentro del valor.
 */
function delimitador(notas) {
  const lineas = notas.split(/\r?\n/);
  let candidato = 'EOF_NOTAS';
  while (lineas.includes(candidato)) candidato += '_';
  return candidato;
}

/**
 * Si el instalador MSI se puede construir con esta version.
 *
 * Windows Installer solo admite una version numerica (`major.minor.patch.build`)
 * y el empaquetador de Tauri falla si el pre-release no lo es: el trabajo de
 * Windows se cae despues de compilar el programa. Un sufijo numerico si vale
 * (`0.2.3-1`); uno con letras (`0.2.3-beta.1`) no.
 */
function admiteMsi(version) {
  const [sinBuild, build] = version.split('+');
  if (build !== undefined && !numeroValido(build)) return false;

  const guion = sinBuild.indexOf('-');
  if (guion === -1) return true;

  return numeroValido(sinBuild.slice(guion + 1));
}

/**
 * Un numero entero dentro del limite que admite Windows Installer (65535).
 */
function numeroValido(texto) {
  if (!/^\d+$/.test(texto)) return false;

  return Number(texto) <= 65535;
}

function main() {
  const etiqueta = (process.env.ETIQUETA ?? '').trim();
  const manual = (process.env.VERSION_MANUAL ?? '').trim();

  const ficheros = {
    'tauri.conf.json': versionDeTauriConf(),
    'package.json': versionDelPaquete(),
    'src/utils/version.ts': versionDeTypeScript(),
    'Cargo.toml': versionDelCrate(),
  };

  // La version sale de la etiqueta, o de la que se indica en la publicacion
  // manual, o de la que llevan los ficheros.
  let version;
  if (etiqueta.startsWith('app-v')) version = etiqueta.slice('app-v'.length);
  else if (manual) version = manual;
  else version = ficheros['tauri.conf.json'];

  // Una version con sufijo (0.2.3-beta.1) se publica como pre-release, que es
  // lo que la convierte en version del canal beta de la aplicacion.
  const prerelease = version.includes('-') ? 'true' : 'false';

  // El MSI de Windows necesita una version numerica, asi que una beta no se
  // puede empaquetar como MSI: el trabajo de Windows se caeria entero. En ese
  // caso la beta se publica solo con el instalador de NSIS, que si admite
  // cualquier version. Las estables, sin sufijo, siguen llevando los dos.
  const msi = admiteMsi(version);
  const soloNsis = process.platform === 'win32' && !msi;
  const bundles = soloNsis ? '--bundles nsis' : '';

  // La version que anuncia el manifiesto tiene que ser la que lleva la
  // aplicacion dentro: si no, se instalaria una version distinta de la que
  // dice el canal.
  const detalle = Object.entries(ficheros)
    .map(([nombre, valor]) => `${nombre} (${valor || 'sin version'})`)
    .join(', ');
  if (Object.values(ficheros).some((valor) => valor !== version)) {
    console.error(
      `::error::La version a publicar (${version}) no coincide con los ficheros: ${detalle}. Sube la version en todos antes de publicar.`,
    );
    process.exit(1);
  }

  // Las notas de la version son su apartado del changelog, para que las lean
  // los que actualizan. En una beta, si no hay apartado propio, se usa el de
  // la version sin sufijo.
  let notas = '';
  try {
    const changelog = leer('CHANGELOG.md');
    notas = extraerNotas(changelog, version);
    if (!notas) notas = extraerNotas(changelog, version.split('-')[0]);
  } catch {
    notas = '';
  }
  if (!notas) notas = 'See the assets to download this version and install.';

  const fin = delimitador(notas);
  const salidas = [
    `version=${version}`,
    `prerelease=${prerelease}`,
    `bundles=${bundles}`,
    `notes<<${fin}`,
    notas,
    fin,
  ];

  const ficheroSalida = process.env.GITHUB_OUTPUT;
  if (ficheroSalida) fs.appendFileSync(ficheroSalida, `${salidas.join('\n')}\n`, 'utf8');

  console.log(`version=${version}`);
  console.log(`prerelease=${prerelease}`);
  console.log(`bundles=${bundles || '(los de la configuracion)'}`);
  console.log(
    msi
      ? 'El MSI se puede construir con esta version.'
      : 'El MSI no se puede construir con esta version: en Windows se publica solo con NSIS.',
  );
  console.log('notas:');
  console.log(notas);
}

main();
