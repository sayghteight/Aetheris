import { describe, expect, it } from 'vitest';
import {
  construirContexto,
  contarFrases,
  escenaPorId,
  todasLasEscenas,
  type DatosCrudos,
} from './aetheriaContext';
import fixtureGuardia from './__fixtures__/la-ultima-guardia.json';

/** El fixture como los datos que lee el motor. */
const datos = (crudo: unknown): DatosCrudos => crudo as DatosCrudos;

describe('el contexto real de Aetheria', () => {
  it('saca las entidades del universo con su tipo y su descripcion', () => {
    const contexto = construirContexto(datos(fixtureGuardia));

    expect(contexto.entities).toHaveLength(14);

    const kaelen = contexto.entities.find((entidad) => entidad.name === 'Kaelen Voss');
    expect(kaelen).toBeDefined();
    expect(kaelen?.type).toBe('character');
    expect(kaelen?.typeLabel).toBe('Character');
    // O la ficha tiene descripcion, o la tienen sus bloques: lo que no puede
    // pasar es que falten las dos.
    expect((kaelen?.description.length ?? 0) + (kaelen?.facts.length ?? 0)).toBeGreaterThan(0);
  });

  it('no repite la descripcion cuando el bloque de la ficha ya la trae', () => {
    const contexto = construirContexto(datos(fixtureGuardia));

    const kaelen = contexto.entities.find((entidad) => entidad.name === 'Kaelen Voss');
    // En esta novela la descripcion corta esta pegada en el primer bloque de
    // la ficha: si se repitiese, el prompt llevaria el mismo parrafo dos veces.
    const texto = `${kaelen?.description ?? ''} ${kaelen?.facts.join(' ') ?? ''}`;
    const repeticiones = texto.split('Enviado por el Consejo').length - 1;
    expect(repeticiones).toBe(1);
  });

  it('saca de los bloques los datos que no estan en la descripcion', () => {
    const contexto = construirContexto(datos(fixtureGuardia));

    // La ficha de La Sombra tiene un bloque de datos clave, con el nombre y
    // el apellido: eso no esta en la descripcion corta.
    const sombra = contexto.entities.find((entidad) => entidad.name === 'La Sombra');
    expect(sombra?.facts.join(' ')).toContain('Nombre: Vaelith');

    // Y la de la fortaleza, un texto largo que explica el lugar.
    const fortaleza = contexto.entities.find((entidad) => entidad.name === 'Fortaleza');
    expect(`${fortaleza?.description ?? ''} ${fortaleza?.facts.join(' ') ?? ''}`).toContain(
      'Vhar-Kor'
    );
  });

  it('cuenta las palabras de las escenas y las cuelga de su capitulo', () => {
    const contexto = construirContexto(datos(fixtureGuardia));

    expect(contexto.chapters.length).toBeGreaterThan(0);
    expect(contexto.writtenScenes).toBe(6);
    expect(contexto.totalWords).toBeGreaterThan(10000);

    const capitulos = contexto.chapters.map((capitulo) => capitulo.title);
    expect(capitulos).toContain('Prólogo');

    // Toda escena cuelga de un capitulo con nombre.
    for (const capitulo of contexto.chapters) {
      for (const escena of capitulo.scenes) {
        expect(escena.chapter.length).toBeGreaterThan(0);
      }
    }
  });

  it('resume como esta escrita cada escena', () => {
    const contexto = construirContexto(datos(fixtureGuardia));

    const escenas = todasLasEscenas(contexto).filter((escena) => escena.words > 0);
    expect(escenas.length).toBe(6);

    const silente = escenas.find((escena) => escena.title === 'La silente');
    expect(silente?.summary.sentences).toBe(73);
    expect(silente?.summary.averageSentenceLength).toBeCloseTo(15.4, 1);
  });

  it('no mide el dialogo de cada escena: el texto plano no conserva los parrafos', () => {
    const contexto = construirContexto(datos(fixtureGuardia));

    // El backend mide el dialogo por rayos (una linea que empieza por
    // comillas o por raya). El texto plano de estas escenas va en una sola
    // linea, asi que el porcentaje sale o a cero o a cien por cien y no dice
    // nada. El del manuscrito entero, ese si, viene del informe de estilo.
    for (const escena of todasLasEscenas(contexto)) {
      expect('dialogueShare' in escena.summary).toBe(false);
    }
  });

  it('dice que entidades se nombran en cada escena', () => {
    const contexto = construirContexto(datos(fixtureGuardia));

    const conPersonajes = todasLasEscenas(contexto).filter(
      (escena) => escena.summary.characters.length > 0
    );
    expect(conPersonajes.length).toBeGreaterThan(0);

    const primera = conPersonajes[0];
    expect(typeof primera.summary.characters[0]).toBe('string');
  });

  it('trae las categorias y los tipos de entidad del propio proyecto', () => {
    const contexto = construirContexto(datos(fixtureGuardia));

    // Son los que salen en el desplegable de la ficha nueva.
    expect(contexto.categories.map((categoria) => categoria.name)).toContain(
      'Personajes'
    );
    expect(contexto.entryTypes.map((tipo) => tipo.id)).toContain('character');

    const personaje = contexto.entryTypes.find((tipo) => tipo.id === 'character');
    expect(personaje?.nameEs).toBe('Personaje');
    expect(personaje?.nameEn).toBe('Character');
  });

  it('trae el informe de estilo tal y como lo calcula el backend', () => {
    const contexto = construirContexto(datos(fixtureGuardia));

    expect(contexto.style).not.toBeNull();
    expect(contexto.style?.totalWords).toBe(11187);
    expect(contexto.style?.sceneCount).toBe(6);
  });

  it('busca una escena por su identificador', () => {
    const contexto = construirContexto(datos(fixtureGuardia));

    const escena = todasLasEscenas(contexto)[0];
    expect(escenaPorId(contexto, escena.id)?.id).toBe(escena.id);
    expect(escenaPorId(contexto, 'no-existe')).toBeUndefined();
  });

  it('no inventa nada cuando no hay datos', () => {
    const contexto = construirContexto({
      metadatos: null,
      categorias: [],
      tiposEntrada: [],
      entradas: [],
      bloques: [],
      relaciones: [],
      nodos: [],
      escenas: [],
      apariciones: {},
      estilo: null,
    });

    expect(contexto.entities).toHaveLength(0);
    expect(contexto.chapters).toHaveLength(0);
    expect(contexto.style).toBeNull();
    expect(contexto.totalWords).toBe(0);
  });
});

describe('las cuentas del manuscrito', () => {
  it('cuenta las frases como las cuenta el backend', () => {
    // Una frase acaba en punto y le sigue un espacio o se acaba el texto.
    expect(contarFrases('Una frase aqui. Otra frase mas larga aqui.')).toBe(2);
    // El backend cuenta `Sr.` como frase: lo que viene despues es un espacio.
    expect(contarFrases('El Sr. Voss llego. No dijo nada.')).toBe(3);
  });
});
