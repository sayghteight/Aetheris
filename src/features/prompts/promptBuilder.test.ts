import { describe, expect, it } from 'vitest';
import {
  buildPrompt,
  canBuild,
  emptyForm,
  partesDelPuntoPartida,
  type PromptFormData,
} from './promptBuilder';
import { WORK_TYPES } from './promptCatalog';

/** Un formulario con lo minimo: una idea. */
const formulario = (): PromptFormData => ({
  ...emptyForm('es'),
  idea: 'Una joven descubre que su familia pertenece a una antigua orden.',
});

describe('el motor del generador de prompts', () => {
  it('monta las secciones que se han elegido', () => {
    const prompt = buildPrompt({
      ...formulario(),
      workType: 'continue-scene',
      genre: 'mystery',
      tone: 'dark',
      pointOfView: 'third-limited',
      length: 'long',
      language: 'es',
    });

    expect(prompt).toContain('TASK:');
    expect(prompt).toContain('GENRE:');
    expect(prompt).toContain('TONE:');
    expect(prompt).toContain('POINT OF VIEW:');
    expect(prompt).toContain('LENGTH:');
    expect(prompt).toContain('LANGUAGE REQUIREMENT:');
    expect(prompt).toContain('NARRATIVE CONTINUITY:');
    expect(prompt).toContain('WRITING QUALITY:');
  });

  it('dice en ingles el idioma en el que se escribe el manuscrito', () => {
    const prompt = buildPrompt({ ...formulario(), language: 'es' });

    expect(prompt).toContain(
      'Write the continuation in Spanish. All narrative prose and dialogue must be written in Spanish.'
    );
  });

  it('usa el idioma escrito a mano cuando se elige "otros"', () => {
    const prompt = buildPrompt({
      ...formulario(),
      language: 'other',
      customLanguage: 'Dutch',
    });

    expect(prompt).toContain('Write the continuation in Dutch');
    expect(prompt).not.toContain('in Spanish');
  });

  it('omite las secciones que no tienen nada', () => {
    const prompt = buildPrompt({
      ...formulario(),
      genre: '',
      tone: '',
      pointOfView: '',
      length: '',
    });

    expect(prompt).not.toContain('GENRE:');
    expect(prompt).not.toContain('TONE:');
    expect(prompt).not.toContain('POINT OF VIEW:');
    expect(prompt).not.toContain('LENGTH:');

    // Las reglas del encargo no dependen de lo que se haya elegido.
    expect(prompt).toContain('NARRATIVE CONTINUITY:');
    expect(prompt).toContain('WRITING QUALITY:');
  });

  it('copia el texto de la idea tal cual', () => {
    const idea =
      'Una joven descubre que su familia pertenece a una antigua orden.\n\nLa carta lleva un sello que no reconoce.';

    const prompt = buildPrompt({ ...formulario(), idea });

    expect(prompt).toContain(idea);
  });

  it('copia tal cual las instrucciones adicionales', () => {
    const extra = 'Ana debe descubrirlo. No puede mentionarse todavia el traidor.';

    const prompt = buildPrompt({ ...formulario(), extraInstructions: extra });

    expect(prompt).toContain('ADDITIONAL INSTRUCTIONS:');
    expect(prompt).toContain(extra);
  });

  it('omite las instrucciones adicionales cuando estan vacias', () => {
    const prompt = buildPrompt({ ...formulario(), extraInstructions: '   ' });

    expect(prompt).not.toContain('ADDITIONAL INSTRUCTIONS:');
  });

  it('usa el genero escrito a mano cuando se elige "otros"', () => {
    const prompt = buildPrompt({
      ...formulario(),
      genre: 'other',
      customGenre: 'Realismo magico con ambientacion naval',
    });

    expect(prompt).toContain('GENRE:');
    expect(prompt).toContain('Realismo magico con ambientacion naval');
  });

  it('no se contradice cuando el punto de vista es el del fragmento', () => {
    const prompt = buildPrompt({ ...formulario(), pointOfView: 'keep' });

    expect(prompt).toContain('Maintain the point of view of the original fragment');
    expect(prompt).not.toContain('First person');
    expect(prompt).not.toContain('Third-person limited');
    expect(prompt).not.toContain('Second person');
  });

  it('el tipo de trabajo manda en la tarea y en la ultima linea', () => {
    const prompt = buildPrompt({ ...formulario(), workType: 'rewrite-fragment' });

    expect(prompt).toContain('Rewrite the fragment');
    expect(prompt).toContain('Begin directly with the rewritten text.');
    expect(prompt).not.toContain('Begin directly with the continuation');
  });

  it('no resume cuando lo que se pide es continuar una escena', () => {
    const prompt = buildPrompt({ ...formulario(), workType: 'continue-scene' });

    expect(prompt).toContain('Do not summarize the scene');
  });

  it('pide conservar los hechos del manuscrito y no inventar', () => {
    const prompt = buildPrompt({ ...formulario() });

    expect(prompt).toContain('Preserve the established facts');
    expect(prompt).toContain('do not invent information');
  });

  it('el prompt esta escrito en ingles', () => {
    const prompt = buildPrompt({
      ...formulario(),
      genre: 'mystery',
      tone: 'dark',
      pointOfView: 'third-limited',
    });

    // Los titulos de las secciones y el texto son ingles.
    expect(prompt).toMatch(/^You are an experienced literary fiction writer\./);
    expect(prompt).not.toMatch(/Género|Tono narrativo|Punto de vista|Manuscrito/);
  });

  it('todos los tipos de trabajo producen un prompt completo', () => {
    for (const tipo of WORK_TYPES) {
      const prompt = buildPrompt({ ...formulario(), workType: tipo.id });

      expect(prompt).toContain('TASK:');
      expect(prompt).toContain('LANGUAGE REQUIREMENT:');
      expect(prompt).toContain(tipo.closing);
    }
  });

  it('no se puede generar sin idea', () => {
    expect(canBuild(formulario())).toBe(true);
    expect(canBuild({ ...formulario(), idea: '   ' })).toBe(false);
  });

  it('el formulario vacio usa el idioma de la aplicacion', () => {
    expect(emptyForm('es').language).toBe('es');
    expect(emptyForm('en').language).toBe('en');
  });

  it('el formulario vacio propone el tipo de trabajo del modo', () => {
    expect(emptyForm('es', 'manuscrito', 'existente').workType).toBe('continue-scene');
    expect(emptyForm('es', 'manuscrito', 'nuevo').workType).toBe('create-scene');
    expect(emptyForm('es', 'manuscrito', 'existente').modo).toBe('existente');
    expect(emptyForm('es', 'manuscrito', 'nuevo').modo).toBe('nuevo');
  });

  it('el formulario del universo crea una ficha y propone los paneles basicos', () => {
    const form = emptyForm('es', 'universo');

    expect(form.categoria).toBe('universo');
    expect(form.modo).toBe('nuevo');
    expect(form.workType).toBe('create-entity');
    expect(form.paneles).toEqual(['key-info', 'rich-text']);
  });

  it('la premisa depende del modo', () => {
    const existente = buildPrompt({
      ...formulario(),
      modo: 'existente',
      workType: '',
    });
    expect(existente).toContain('Continue the manuscript based on the following narrative premise');

    const nuevo = buildPrompt({
      ...formulario(),
      modo: 'nuevo',
      workType: '',
    });
    expect(nuevo).toContain('Write the following text based on the following narrative premise');
  });

  it('parte el punto de partida en su tipo y su identificador', () => {
    expect(partesDelPuntoPartida('escena:abc')).toEqual({ tipo: 'escena', id: 'abc' });
    expect(partesDelPuntoPartida('capitulo:abc')).toEqual({ tipo: 'capitulo', id: 'abc' });
    expect(partesDelPuntoPartida('')).toBeNull();
    expect(partesDelPuntoPartida('otra-cosa:abc')).toBeNull();
  });
});
