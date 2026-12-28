import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import {
  construirContexto,
  todasLasEscenas,
  type DatosCrudos,
} from './aetheriaContext';
import { buildPrompt, emptyForm } from './promptBuilder';
import fixtureGuardia from './__fixtures__/la-ultima-guardia.json';

/**
 * El prompt de ejemplo.
 *
 * Es el prompt tal y como sale de la aplicacion, con los datos de una novela
 * de verdad. Se guarda como golden file: el test comprueba que el prompt que
 * genera el motor es el mismo que esta guardado. Para volver a generarlo
 * despues de cambiar el motor:
 *
 * ```text
 * AETHERIA_REGENERAR=1 npm test
 * ```
 */

const datos = (crudo: unknown): DatosCrudos => crudo as DatosCrudos;

const contexto = construirContexto(datos(fixtureGuardia));

/** La escena con texto mas reciente: de donde se suele seguir escribiendo. */
const ultimaEscena = todasLasEscenas(contexto).filter((escena) => escena.words > 0).pop()!;

/** Las entradas del mundo que el escritor ha elegido para el ejemplo. */
const items = ['Kaelen Voss', 'La Sombra'].map((nombre) => {
  const entidad = contexto.entities.find((entrada) => entrada.name === nombre);
  if (!entidad) throw new Error(`El fixture no tiene la entrada ${nombre}`);
  return entidad.id;
});

/** El formulario del ejemplo: una escena que continuar. */
const formulario = () => ({
  ...emptyForm('es', 'manuscrito', 'existente'),
  idea:
    'Kaelen sube a la torre de vigilancia y encuentra el rastro de Vaelith: una marca de garras en la madera, todavía fresca.',
  puntoPartida: `escena:${ultimaEscena.id}`,
  items,
  workType: 'continue-scene' as const,
  genre: 'fantasy' as const,
  tone: 'dark' as const,
  pointOfView: 'third-limited' as const,
  length: 'medium' as const,
  language: 'es' as const,
  extraInstructions:
    'Mantén el clima de la escena anterior. Que el diálogo sea seco y contenido. No reveles todavía qué es La Sombra.',
});

/** El formulario del ejemplo de universo: una ficha nueva de personaje. */
const formularioUniverso = () => ({
  ...emptyForm('es', 'universo', 'nuevo'),
  idea:
    'Iven Marsh, el centinela que cuenta las fuentes de agua del campamento, guarda una llave que no le conviene a nadie.',
  tipoEntidad: 'character',
  categoriaEntidad: 'characters',
  paneles: ['key-info', 'rich-text', 'arc'],
  items,
  workType: 'create-entity' as const,
  tone: 'sober' as const,
  language: 'es' as const,
  extraInstructions:
    'Que sea alguien corriente: nada de héroe ni de villano. Su secreto tiene que salir solo al final.',
});

const RUTA = 'src/features/prompts/__fixtures__/prompt-la-ultima-guardia.md';
const RUTA_UNIVERSO = 'src/features/prompts/__fixtures__/prompt-la-ultima-guardia-universo.md';
const regenerar = Boolean(process.env.AETHERIA_REGENERAR);

/**
 * El prompt se monta con saltos de linea LF, pero el repositorio guarda los
 * ficheros con CRLF: se comparan los dos textos con los finales normalizados.
 */
const normalizar = (texto: string) => texto.replace(/\r\n/g, '\n');

describe('el prompt de ejemplo', () => {
  it('esta al dia', () => {
    const prompt = buildPrompt(formulario(), contexto);

    if (regenerar || !existsSync(RUTA)) {
      writeFileSync(RUTA, prompt.replace(/\n/g, '\r\n'), 'utf8');
    }

    expect(normalizar(readFileSync(RUTA, 'utf8'))).toBe(prompt);
  });

  it('lleva la escena que se continua, los items elegidos y el estilo', () => {
    const prompt = buildPrompt(formulario(), contexto);

    expect(prompt).toContain('THE SCENE TO CONTINUE:');
    expect(prompt).toContain('WORLD BIBLE');
    expect(prompt).toContain('Kaelen Voss');
    expect(prompt).toContain('La Sombra');
    expect(prompt).toContain('STYLE AND VOICE');
    expect(prompt.length).toBeGreaterThan(5000);
  });

  it('el contexto se arma con los datos del proyecto', () => {
    expect(contexto.entities.length).toBe(14);
    expect(contexto.writtenScenes).toBe(6);
    expect(ultimaEscena.words).toBeGreaterThan(0);
  });
});

describe('el prompt de ejemplo del universo', () => {
  it('esta al dia', () => {
    const prompt = buildPrompt(formularioUniverso(), contexto);

    if (regenerar || !existsSync(RUTA_UNIVERSO)) {
      writeFileSync(RUTA_UNIVERSO, prompt.replace(/\n/g, '\r\n'), 'utf8');
    }

    expect(normalizar(readFileSync(RUTA_UNIVERSO, 'utf8'))).toBe(prompt);
  });

  it('dice que panel usar, con que campos y donde va la ficha', () => {
    const prompt = buildPrompt(formularioUniverso(), contexto);

    // La guia de paneles.
    expect(prompt).toContain('WHERE TO PUT EACH PIECE:');
    expect(prompt).toContain('Key information');
    expect(prompt).toContain('Fields: Label, Value.');
    expect(prompt).toContain('Character arc');
    // La cabecera de la ficha.
    expect(prompt).toContain('THE ENTRY HEADER:');
    expect(prompt).toContain('Type: Character ("Personaje")');
    expect(prompt).toContain('Category: Personajes');
    // Como se devuelve.
    expect(prompt).toContain('OUTPUT FORMAT:');
    expect(prompt).toContain('PANEL:');
    // Y las reglas del mundo.
    expect(prompt).toContain('WORLD CONSISTENCY:');
    expect(prompt).toContain('LORE QUALITY:');
    // Los paneles que no se han pedido no salen.
    expect(prompt).not.toContain('Gallery');
    expect(prompt).not.toContain('Table');
  });
});
