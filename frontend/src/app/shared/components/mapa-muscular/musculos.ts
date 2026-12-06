import { MUSCULO } from '../../../core/models/catalogo-labels';
import { Region } from './siluetas';

/** Cómo se llama cada región cuando hay que escribirla. */
export const ETIQUETA: Record<Region, string> = {
  abdominales: 'Abdominales',
  aductores: 'Aductores',
  antebrazos: 'Antebrazos',
  biceps: 'Bíceps',
  cuadriceps: 'Cuádriceps',
  'espalda-alta': 'Espalda',
  gemelos: 'Gemelos',
  gluteos: 'Glúteos',
  hombros: 'Hombros',
  isquiotibiales: 'Isquiotibiales',
  lumbares: 'Lumbares',
  manguito: 'Manguito rotador',
  oblicuos: 'Oblicuos',
  pectorales: 'Pecho',
  romboides: 'Romboides',
  serratos: 'Serrato',
  tibial: 'Tibial',
  trapecios: 'Trapecios',
  triceps: 'Tríceps',
};

/**
 * Las claves del catálogo de la API.
 *
 * Los dorsales van a la espalda alta porque la silueta no trae una forma
 * aparte para ellos: pintarlos en otro sitio sería inventarse la anatomía.
 */
const DEL_CATALOGO: Record<string, Region[]> = {
  pectorals: ['pectorales'],
  lats: ['espalda-alta'],
  'upper back': ['espalda-alta'],
  delts: ['hombros'],
  biceps: ['biceps'],
  triceps: ['triceps'],
  abs: ['abdominales'],
  quads: ['cuadriceps'],
  hamstrings: ['isquiotibiales'],
  glutes: ['gluteos'],
  calves: ['gemelos'],
  traps: ['trapecios'],
  forearms: ['antebrazos'],
  spine: ['lumbares'],
  adductors: ['aductores'],
  abductors: ['gluteos'],
  'serratus anterior': ['serratos'],
  'levator scapulae': ['trapecios'],
};

/**
 * Lo que se escribe a mano y el catálogo no contempla.
 *
 * Un ejercicio propio de la galería lleva los músculos que teclee su dueño, y
 * ahí nadie escribe "spine": escribe "Core" o "Espalda baja". Sin esto la
 * silueta sale en blanco justo en los ejercicios que uno se ha montado.
 */
const ALIAS: Record<string, Region[]> = {
  core: ['abdominales'],
  abdomen: ['abdominales'],
  oblicuos: ['oblicuos'],
  obliques: ['oblicuos'],
  hombro: ['hombros'],
  hombros: ['hombros'],
  pecho: ['pectorales'],
  espalda: ['espalda-alta'],
  dorsales: ['espalda-alta'],
  dorsal: ['espalda-alta'],
  'espalda baja': ['lumbares'],
  'lower back': ['lumbares'],
  lumbares: ['lumbares'],
  'upper arms': ['biceps', 'triceps'],
  'hip flexors': ['cuadriceps'],
  'rotator cuff': ['manguito'],
  'manguito rotador': ['manguito'],
  rhomboids: ['romboides'],
  romboides: ['romboides'],
  tibialis: ['tibial'],
  tibial: ['tibial'],
  gluteo: ['gluteos'],
};

/**
 * El mismo músculo llega escrito de dos maneras: en inglés desde el catálogo de
 * la API y en español desde las fichas propias. Las dos tienen que encender la
 * misma región, y las españolas se derivan de la tabla de etiquetas en vez de
 * copiarse a mano para que añadir un músculo al catálogo no obligue a tocar
 * también este fichero.
 */
const REGIONES_DE: Record<string, Region[]> = (() => {
  const tabla: Record<string, Region[]> = { ...DEL_CATALOGO };
  for (const [clave, etiqueta] of Object.entries(MUSCULO)) {
    const regiones = DEL_CATALOGO[clave];
    if (regiones) tabla[etiqueta.toLowerCase()] = regiones;
  }
  for (const [region, etiqueta] of Object.entries(ETIQUETA)) {
    tabla[etiqueta.toLowerCase()] ??= [region as Region];
  }
  return { ...tabla, ...ALIAS };
})();

/** Lo que un montón de nombres de músculo encienden en la silueta. */
export function aRegiones(nombres: readonly (string | null | undefined)[]): Set<Region> {
  const regiones = new Set<Region>();
  for (const nombre of nombres) {
    if (!nombre) continue;
    for (const region of REGIONES_DE[nombre.trim().toLowerCase()] ?? []) regiones.add(region);
  }
  return regiones;
}
