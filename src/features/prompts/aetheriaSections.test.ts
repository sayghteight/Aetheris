import { describe, expect, it } from 'vitest';
import {
  construirContexto,
  todasLasEscenas,
  type DatosCrudos,
} from './aetheriaContext';
import {
  opcionesPorDefecto,
  seccionCapitulo,
  seccionEntradaBase,
  seccionEscena,
  seccionEstilo,
  seccionGuiaPaneles,
  seccionUniverso,
  seccionesDeContexto,
} from './aetheriaSections';
import { buildPrompt, emptyForm } from './promptBuilder';
import { PANELES_UNIVERSO } from './promptCatalog';
import fixtureGuardia from './__fixtures__/la-ultima-guardia.json';

const datos = (crudo: unknown): DatosCrudos => crudo as DatosCrudos;

const contexto = construirContexto(datos(fixtureGuardia));
const escenaConTexto = todasLasEscenas(contexto).find((escena) => escena.words > 0)!;

describe('las secciones de Aetheria', () => {
  it('la escena lleva como esta escrita y como termina', () => {
    const seccion = seccionEscena(escenaConTexto, opcionesPorDefecto());

    expect(seccion).not.toBeNull();
    expect(seccion?.cuerpo).toContain(`Scene: "${escenaConTexto.title}"`);
    expect(seccion?.cuerpo).toContain('Measured:');
    expect(seccion?.cuerpo).toContain('words per sentence');
    expect(seccion?.cuerpo).toContain('The text ends like this:');
  });

  it('el capitulo lleva sus escenas sin sus textos', () => {
    const capitulo = contexto.chapters.find((c) => c.scenes.length > 0)!;
    const seccion = seccionCapitulo(capitulo);

    expect(seccion).not.toBeNull();
    expect(seccion?.cuerpo).toContain('Scenes in this chapter:');
    expect(seccion?.cuerpo).toContain(capitulo.scenes[0].title);
  });

  it('el universo lleva solo las entradas elegidas', () => {
    const kaelen = contexto.entities.find((entidad) => entidad.name === 'Kaelen Voss')!;

    const seccion = seccionUniverso(contexto, [kaelen.id]);

    expect(seccion).not.toBeNull();
    expect(seccion?.cuerpo).toContain('Kaelen Voss');
    // La fortaleza no se ha elegido, asi que no sale.
    expect(seccion?.cuerpo).not.toContain('Fortaleza');
    expect(seccion?.cuerpo).toContain('Use their exact names');
  });

  it('sin entradas elegidas no hay seccion de universo', () => {
    expect(seccionUniverso(contexto, [])).toBeNull();
  });

  it('el estilo lleva las medidas y las palabras que se repiten de mas', () => {
    const seccion = seccionEstilo(contexto);

    expect(seccion).not.toBeNull();
    expect(seccion?.cuerpo).toContain('average sentence length');
    expect(seccion?.cuerpo).toContain('Narration verbs that are already overused');
    expect(seccion?.cuerpo).toContain('Filler words that are already overused');
  });

  it('desmarcar el estilo lo saca del prompt', () => {
    const secciones = seccionesDeContexto(contexto, [], {
      ...opcionesPorDefecto(),
      estilo: false,
    });

    const titulos = secciones.map((seccion) => seccion.titulo);
    expect(titulos.some((titulo) => titulo.includes('STYLE'))).toBe(false);
    expect(titulos).toContain('PROJECT');
  });
});

describe('los paneles del worldbuilding', () => {
  it('la guia dice que va en cada panel y con que campos', () => {
    const paneles = PANELES_UNIVERSO.filter((panel) =>
      ['key-info', 'arc'].includes(panel.id)
    );
    const seccion = seccionGuiaPaneles(paneles, { 'key-info': 'Información clave' });

    expect(seccion?.titulo).toBe('WHERE TO PUT EACH PIECE');
    // El nombre en ingles y el que ve el escritor.
    expect(seccion?.cuerpo).toContain('Key information ("Información clave")');
    expect(seccion?.cuerpo).toContain('Fields: Label, Value.');
    expect(seccion?.cuerpo).toContain('Character arc');
    // Y avisa de que no se puede escribir lo que no esta pedido.
    expect(seccion?.cuerpo).toContain('Do not write any panel that is not listed here.');
    // Los paneles que no se han pedido no salen.
    expect(seccion?.cuerpo).not.toContain('Gallery');
  });

  it('sin paneles no hay guia', () => {
    expect(seccionGuiaPaneles([])).toBeNull();
  });

  it('la ficha que se amplia lleva lo que ya dice', () => {
    const kaelen = contexto.entities.find((entidad) => entidad.name === 'Kaelen Voss')!;
    const seccion = seccionEntradaBase(kaelen);

    expect(seccion.titulo).toBe('THE ENTRY AS IT IS NOW');
    expect(seccion.cuerpo).toContain('Name: Kaelen Voss');
    expect(seccion.cuerpo).toContain('Type: Character');
    expect(seccion.cuerpo).toContain('Category: Personajes');
    expect(seccion.cuerpo).toContain('Short description:');
  });
});

describe('el prompt de la categoria Manuscrito', () => {
  it('en modo existente lleva la escena que se continua', () => {
    const prompt = buildPrompt(
      {
        ...emptyForm('es', 'manuscrito', 'existente'),
        idea: 'Kaelen entra en la sala de guardia.',
        puntoPartida: `escena:${escenaConTexto.id}`,
      },
      contexto
    );

    expect(prompt).toContain('THE SCENE TO CONTINUE:');
    expect(prompt).toContain(`Scene: "${escenaConTexto.title}"`);
    expect(prompt).toContain('The text ends like this:');
  });

  it('en modo nuevo la escena anterior es solo para continuidad', () => {
    const prompt = buildPrompt(
      {
        ...emptyForm('es', 'manuscrito', 'nuevo'),
        idea: 'Una escena nueva en la fortaleza.',
        puntoPartida: `escena:${escenaConTexto.id}`,
      },
      contexto
    );

    expect(prompt).toContain('THE PREVIOUS SCENE (for continuity only):');
    // En el modo nuevo el tipo de trabajo por defecto es crear una escena.
    expect(prompt).toContain('Write a new scene based on the following narrative premise');
  });

  it('lleva solo los items que el escritor ha elegido', () => {
    const kaelen = contexto.entities.find((entidad) => entidad.name === 'Kaelen Voss')!;

    const conItem = buildPrompt(
      { ...emptyForm('es'), idea: 'Una idea.', items: [kaelen.id] },
      contexto
    );
    expect(conItem).toContain('WORLD BIBLE');
    expect(conItem).toContain('Kaelen Voss');

    const sinItem = buildPrompt({ ...emptyForm('es'), idea: 'Una idea.' }, contexto);
    expect(sinItem).not.toContain('WORLD BIBLE');
  });

  it('el estilo solo sale cuando se pide', () => {
    const base = { ...emptyForm('es'), idea: 'Una idea.' };

    expect(buildPrompt(base, contexto, { estilo: true })).toContain('STYLE AND VOICE');
    expect(buildPrompt(base, contexto, { estilo: false })).not.toContain('STYLE AND VOICE');
  });

  it('sin contexto el prompt sigue siendo el de antes', () => {
    const prompt = buildPrompt({ ...emptyForm('es'), idea: 'Una idea.' });

    expect(prompt).not.toContain('WORLD BIBLE');
    expect(prompt).not.toContain('THE SCENE TO CONTINUE');
    expect(prompt).toContain('TASK:');
  });
});
