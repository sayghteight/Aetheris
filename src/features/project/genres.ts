/**
 * Los géneros de una novela.
 *
 * El valor guardado en el proyecto es siempre la clave en ingles
 * (`Fantasy`, `ScienceFiction`...), y lo que se muestra en pantalla es la
 * traduccion. La lista vive aqui para que la biblioteca y la vista de la
 * saga muestren el mismo genero de la misma manera.
 */
export interface Genre {
  key: string;
  es: string;
  en: string;
}

export const GENRES: Genre[] = [
  { key: 'Fantasy', es: 'Fantasía', en: 'Fantasy' },
  { key: 'ScienceFiction', es: 'Ciencia Ficción', en: 'Science Fiction' },
  { key: 'Romance', es: 'Romance', en: 'Romance' },
  { key: 'Thriller', es: 'Thriller', en: 'Thriller' },
  { key: 'Horror', es: 'Terror', en: 'Horror' },
  { key: 'Adventure', es: 'Aventura', en: 'Adventure' },
  { key: 'Drama', es: 'Drama', en: 'Drama' },
  { key: 'Comedy', es: 'Comedia', en: 'Comedy' },
  { key: 'Mystery', es: 'Misterio', en: 'Mystery' },
  { key: 'Dystopia', es: 'Distopía', en: 'Dystopia' },
  { key: 'Utopia', es: 'Utopía', en: 'Utopia' },
  { key: 'Historical', es: 'Novela Histórica', en: 'Historical Fiction' },
  { key: 'MagicalRealism', es: 'Realismo Mágico', en: 'Magical Realism' },
  { key: 'YoungAdult', es: 'Juvenil', en: 'Young Adult' },
  { key: 'Erotic', es: 'Erótica', en: 'Erotic' },
  { key: 'Humor', es: 'Humor', en: 'Humor' },
  { key: 'SelfHelp', es: 'Autoayuda', en: 'Self-Help' },
  { key: 'Other', es: 'Otro', en: 'Other' },
];

/**
 * El nombre del genero en el idioma activo.
 *
 * Un genero que no esta en la lista se muestra tal cual: puede venir de una
 * version antigua del proyecto o de una saga escrita en otro programa.
 */
export const genreLabel = (genreKey: string | null | undefined, language: string): string => {
  if (!genreKey) return '';
  const match = GENRES.find((g) => g.key === genreKey);
  if (!match) return genreKey;
  return language === 'en' ? match.en : match.es;
};
