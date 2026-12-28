import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { I18nProvider } from '../../i18n';
import { PromptGeneratorPanel } from './PromptGeneratorPanel';
import { leerProyectoAbierto } from './aetheriaLoader';
import fixtureGuardia from './__fixtures__/la-ultima-guardia.json';

// El panel lee el proyecto abierto por Tauri: aqui se le da el fixture.
vi.mock('./aetheriaLoader', () => ({
  leerProyectoAbierto: vi.fn(),
}));

const IDEA = 'Una joven encuentra una carta escondida en el despacho de su abuelo.';

const renderizar = () =>
  render(
    <I18nProvider initialLanguage="es">
      <PromptGeneratorPanel />
    </I18nProvider>
  );

const escribirIdea = (texto: string) =>
  fireEvent.change(screen.getByLabelText(/qué tiene que pasar/i), {
    target: { value: texto },
  });

const pulsarGenerar = () =>
  fireEvent.click(screen.getByRole('button', { name: /generar prompt/i }));

const areaResultado = () =>
  screen.getByLabelText(/prompt generado/i) as HTMLTextAreaElement;

describe('el panel del generador de prompts', () => {
  let writeText: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    vi.mocked(leerProyectoAbierto).mockResolvedValue(fixtureGuardia as never);
  });

  it('no deja generar el prompt sin saber qué tiene que pasar', () => {
    renderizar();

    const boton = screen.getByRole('button', { name: /generar prompt/i }) as HTMLButtonElement;
    expect(boton.disabled).toBe(true);

    escribirIdea(IDEA);

    expect(boton.disabled).toBe(false);
  });

  it('genera el prompt y lo muestra', () => {
    renderizar();

    escribirIdea(IDEA);
    pulsarGenerar();

    const prompt = areaResultado().value;
    expect(prompt).toContain('TASK:');
    expect(prompt).toContain(IDEA);
  });

  it('copia el prompt al portapapeles', async () => {
    renderizar();

    escribirIdea(IDEA);
    pulsarGenerar();

    fireEvent.click(screen.getByRole('button', { name: /^copiar$/i }));

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(writeText.mock.calls[0][0]).toContain('TASK:');
  });

  it('no pisa el prompt editado cuando cambia el formulario', () => {
    renderizar();

    escribirIdea(IDEA);
    pulsarGenerar();

    // El escritor corrige el prompt a mano.
    fireEvent.change(areaResultado(), {
      target: { value: 'un prompt editado a mano' },
    });

    // Y luego cambia una opcion del formulario.
    fireEvent.change(screen.getByLabelText(/tono narrativo/i), {
      target: { value: 'dark' },
    });

    expect(areaResultado().value).toBe('un prompt editado a mano');
  });

  it('regenerar vuelve a montar el prompt con la configuracion actual', () => {
    renderizar();

    escribirIdea(IDEA);
    pulsarGenerar();

    fireEvent.change(areaResultado(), {
      target: { value: 'un prompt editado a mano' },
    });

    fireEvent.change(screen.getByLabelText(/tono narrativo/i), {
      target: { value: 'dark' },
    });

    fireEvent.click(screen.getByRole('button', { name: /regenerar/i }));

    const prompt = areaResultado().value;
    expect(prompt).not.toBe('un prompt editado a mano');
    expect(prompt).toContain('Dark.');
  });

  it('el idioma elegido llega al prompt generado', () => {
    renderizar();

    escribirIdea(IDEA);
    fireEvent.change(screen.getByLabelText(/idioma de respuesta/i), {
      target: { value: 'fr' },
    });
    pulsarGenerar();

    expect(areaResultado().value).toContain(
      'Write the continuation in French. All narrative prose and dialogue must be written in French.'
    );
  });

  it('las categorias que faltan siguen por hacer', () => {
    renderizar();

    const universo = screen.getByRole('button', { name: /universo/i }) as HTMLButtonElement;
    const linea = screen.getByRole('button', { name: /línea de tiempo/i }) as HTMLButtonElement;
    const calendario = screen.getByRole('button', { name: /calendario/i }) as HTMLButtonElement;

    expect(universo.disabled).toBe(false);
    expect(linea.disabled).toBe(true);
    expect(calendario.disabled).toBe(true);
    expect(linea.textContent).toContain('Próximamente');
  });

  it('la categoria universo monta un formulario de ficha, no de escena', async () => {
    renderizar();

    await waitFor(() => expect(leerProyectoAbierto).toHaveBeenCalled());

    fireEvent.click(screen.getByRole('button', { name: /^universo$/i }));

    // Lo del manuscrito se va y lo del universo aparece.
    expect(screen.queryByLabelText(/dónde continúa/i)).toBeNull();
    expect(screen.getByLabelText(/qué quieres crear/i)).toBeTruthy();
    expect(screen.getByLabelText(/tipo de entidad/i)).toBeTruthy();
    expect(screen.getByLabelText(/categoría del universo/i)).toBeTruthy();
    expect(screen.getByText(/paneles a rellenar/i)).toBeTruthy();
  });

  it('el prompt del universo dice que panel usar y con que campos', async () => {
    renderizar();

    await waitFor(() => expect(leerProyectoAbierto).toHaveBeenCalled());

    fireEvent.click(screen.getByRole('button', { name: /^universo$/i }));
    fireEvent.change(screen.getByLabelText(/qué quieres crear/i), {
      target: { value: 'El contador que lleva doble libro.' },
    });
    fireEvent.change(screen.getByLabelText(/tipo de entidad/i), {
      target: { value: 'character' },
    });
    fireEvent.change(screen.getByLabelText(/categoría del universo/i), {
      target: { value: 'characters' },
    });

    pulsarGenerar();

    const prompt = areaResultado().value;
    expect(prompt).toContain('WHERE TO PUT EACH PIECE:');
    expect(prompt).toContain('Key information');
    expect(prompt).toContain('Fields: Label, Value.');
    expect(prompt).toContain('THE ENTRY HEADER:');
    expect(prompt).toContain('Type: Character ("Personaje")');
    expect(prompt).toContain('Category: Personajes');
    expect(prompt).toContain('OUTPUT FORMAT:');
    expect(prompt).toContain('PANEL:');
  });

  it('el prompt lleva la escena que se continua', async () => {
    renderizar();

    await waitFor(() => expect(leerProyectoAbierto).toHaveBeenCalled());

    escribirIdea(IDEA);
    pulsarGenerar();

    const prompt = areaResultado().value;
    expect(prompt).toContain('THE SCENE TO CONTINUE:');
    expect(prompt).toContain('The text ends like this:');
  });

  it('los items que se elige van al prompt', async () => {
    renderizar();

    await waitFor(() => expect(leerProyectoAbierto).toHaveBeenCalled());

    fireEvent.click(screen.getByLabelText(/kaelen voss/i));

    escribirIdea(IDEA);
    pulsarGenerar();

    const prompt = areaResultado().value;
    expect(prompt).toContain('WORLD BIBLE');
    expect(prompt).toContain('Kaelen Voss');
    // Solo los elegidos: la fortaleza no se ha marcado, asi que no sale.
    expect(prompt).not.toContain('LOCATIONS');
  });

  it('el estilo se puede quitar del prompt', async () => {
    renderizar();

    await waitFor(() => expect(leerProyectoAbierto).toHaveBeenCalled());

    fireEvent.click(screen.getByLabelText(/análisis de estilo/i));

    escribirIdea(IDEA);
    pulsarGenerar();

    expect(areaResultado().value).not.toContain('STYLE AND VOICE');
  });

  it('avisa cuando no hay ningun proyecto abierto', async () => {
    vi.mocked(leerProyectoAbierto).mockRejectedValue(new Error('No hay ningun proyecto abierto'));

    renderizar();

    await waitFor(() =>
      expect(screen.getByText(/no hay ningun proyecto abierto/i)).toBeTruthy()
    );
  });
});
