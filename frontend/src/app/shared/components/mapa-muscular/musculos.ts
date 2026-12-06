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
  // Tronco
  core: ['abdominales'],
  abdomen: ['abdominales'],
  abdominal: ['abdominales'],
  'recto abdominal': ['abdominales'],
  transverso: ['abdominales'],
  oblicuo: ['oblicuos'],
  obliques: ['oblicuos'],

  // Espalda
  espalda: ['espalda-alta'],
  'espalda alta': ['espalda-alta'],
  'espalda media': ['espalda-alta'],
  dorsal: ['espalda-alta'],
  dorsales: ['espalda-alta'],
  'dorsal ancho': ['espalda-alta'],
  'dorsal mayor': ['espalda-alta'],
  'espalda baja': ['lumbares'],
  'zona lumbar': ['lumbares'],
  lumbar: ['lumbares'],
  'lower back': ['lumbares'],
  erectores: ['lumbares'],
  'erectores espinales': ['lumbares'],
  espinales: ['lumbares'],
  paravertebrales: ['lumbares'],
  rhomboids: ['romboides'],
  trapecio: ['trapecios'],

  // Hombro y brazo
  hombro: ['hombros'],
  deltoide: ['hombros'],
  deltoides: ['hombros'],
  'deltoides anterior': ['hombros'],
  'deltoides lateral': ['hombros'],
  'deltoides posterior': ['hombros'],
  'upper arms': ['biceps', 'triceps'],
  bicep: ['biceps'],
  'biceps braquial': ['biceps'],
  braquial: ['biceps'],
  tricep: ['triceps'],
  'triceps braquial': ['triceps'],
  antebrazo: ['antebrazos'],
  'rotator cuff': ['manguito'],
  'manguito rotador': ['manguito'],

  // Pecho
  pecho: ['pectorales'],
  pectoral: ['pectorales'],
  'pectoral mayor': ['pectorales'],
  serrato: ['serratos'],

  /*
   * Pierna.
   *
   * "Femoral" es como se llama al isquiotibial en cualquier gimnasio de aquí, y
   * sin él el peso muerto salía sin la mitad de lo que mueve.
   */
  femoral: ['isquiotibiales'],
  femorales: ['isquiotibiales'],
  isquios: ['isquiotibiales'],
  isquiosurales: ['isquiotibiales'],
  'biceps femoral': ['isquiotibiales'],
  cuadricep: ['cuadriceps'],
  gluteo: ['gluteos'],
  'gluteo mayor': ['gluteos'],
  'gluteo medio': ['gluteos'],
  abductor: ['gluteos'],
  abductores: ['gluteos'],
  aductor: ['aductores'],
  gemelo: ['gemelos'],
  soleo: ['gemelos'],
  pantorrilla: ['gemelos'],
  pantorrillas: ['gemelos'],
  tibialis: ['tibial'],
  /*
   * El psoas no tiene forma propia en la silueta y es lo que hay más cerca:
   * enseñar el cuádriceps es menos falso que no enseñar nada en un ejercicio
   * que claramente trabaja la cadera.
   */
  'hip flexors': ['cuadriceps'],
  'flexores de cadera': ['cuadriceps'],
  psoas: ['cuadriceps'],
};

/**
 * El mismo músculo llega escrito de dos maneras: en inglés desde el catálogo de
 * la API y en español desde las fichas propias. Las dos tienen que encender la
 * misma región, y las españolas se derivan de la tabla de etiquetas en vez de
 * copiarse a mano para que añadir un músculo al catálogo no obligue a tocar
 * también este fichero.
 */
const REGIONES_DE: Record<string, Region[]> = (() => {
  const tabla: Record<string, Region[]> = {};
  const poner = (clave: string, regiones: Region[]) => {
    tabla[normalizar(clave)] = regiones;
  };

  for (const [clave, regiones] of Object.entries(DEL_CATALOGO)) poner(clave, regiones);
  for (const [clave, etiqueta] of Object.entries(MUSCULO)) {
    const regiones = DEL_CATALOGO[clave];
    if (regiones) poner(etiqueta, regiones);
  }
  for (const [region, etiqueta] of Object.entries(ETIQUETA)) {
    const clave = normalizar(etiqueta);
    tabla[clave] ??= [region as Region];
  }
  for (const [clave, regiones] of Object.entries(ALIAS)) poner(clave, regiones);

  return tabla;
})();

/**
 * El nombre reducido a lo que importa para compararlo.
 *
 * Sin quitar las tildes, "Glúteo" y "Gluteo" eran dos músculos distintos y uno
 * de los dos no pintaba nada: se teclean a mano, y la tilde se pone o no se
 * pone según el día.
 */
function normalizar(nombre: string): string {
  return nombre
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

/** Lo que enciende un nombre, probando también en singular y en plural. */
function regionesDe(nombre: string): Region[] | undefined {
  const clave = normalizar(nombre);
  return (
    REGIONES_DE[clave] ??
    REGIONES_DE[clave.replace(/es$/, '')] ??
    REGIONES_DE[clave.replace(/s$/, '')] ??
    REGIONES_DE[`${clave}s`] ??
    REGIONES_DE[`${clave}es`]
  );
}

/** Lo que un montón de nombres de músculo encienden en la silueta. */
export function aRegiones(nombres: readonly (string | null | undefined)[]): Set<Region> {
  return clasificar(nombres).regiones;
}

/**
 * Lo mismo, pero diciendo también qué nombres no ha sabido colocar.
 *
 * Antes se descartaban en silencio, y un músculo que falta en esta tabla
 * desaparecía de la pantalla como si el ejercicio no lo trabajase. Devolverlos
 * deja que se sigan nombrando aunque la silueta no sepa pintarlos.
 */
export function clasificar(nombres: readonly (string | null | undefined)[]): {
  regiones: Set<Region>;
  sinMapear: string[];
} {
  const regiones = new Set<Region>();
  const sinMapear: string[] = [];

  for (const nombre of nombres) {
    if (!nombre?.trim()) continue;

    const suyas = regionesDe(nombre);
    if (!suyas) {
      if (!sinMapear.some((otro) => normalizar(otro) === normalizar(nombre))) {
        sinMapear.push(nombre.trim());
      }
      continue;
    }

    for (const region of suyas) regiones.add(region);
  }

  return { regiones, sinMapear };
}
