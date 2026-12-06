import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MUSCULO } from '../../../core/models/catalogo-labels';

type Region =
  | 'trapecios' | 'elevador' | 'hombros' | 'pectorales' | 'serratos' | 'abdominales'
  | 'biceps' | 'triceps' | 'antebrazos' | 'cuadriceps' | 'aductores' | 'abductores'
  | 'espalda-alta' | 'dorsales' | 'lumbares' | 'gluteos' | 'isquiotibiales' | 'gemelos';

type Estado = 'principal' | 'secundario' | 'neutro';

interface Forma {
  region: Region;
  d: string;
}

const ETIQUETA: Record<Region, string> = {
  trapecios: 'trapecios',
  elevador: 'elevador de la escápula',
  hombros: 'hombros',
  pectorales: 'pecho',
  serratos: 'serrato anterior',
  abdominales: 'abdominales',
  biceps: 'bíceps',
  triceps: 'tríceps',
  antebrazos: 'antebrazos',
  cuadriceps: 'cuádriceps',
  aductores: 'aductores',
  abductores: 'abductores',
  'espalda-alta': 'espalda alta',
  dorsales: 'dorsales',
  lumbares: 'zona lumbar',
  gluteos: 'glúteos',
  isquiotibiales: 'isquiotibiales',
  gemelos: 'gemelos',
};

const DEL_CATALOGO: Record<string, Region[]> = {
  pectorals: ['pectorales'],
  lats: ['dorsales'],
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
  'upper back': ['espalda-alta'],
  spine: ['lumbares'],
  adductors: ['aductores'],
  abductors: ['abductores'],
  'serratus anterior': ['serratos'],
  'levator scapulae': ['elevador'],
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
  hombro: ['hombros'],
  hombros: ['hombros'],
  pecho: ['pectorales'],
  espalda: ['dorsales', 'espalda-alta'],
  'espalda baja': ['lumbares'],
  'lower back': ['lumbares'],
  'upper arms': ['biceps', 'triceps'],
  'hip flexors': ['cuadriceps'],
  glúteo: ['gluteos'],
  dorsales: ['dorsales'],
  lumbares: ['lumbares'],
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
  return { ...tabla, ...ALIAS };
})();

const BRAZO_BICEPS = 'M72 52 L80 54 L78 78 L71 76 Z';
const ANTEBRAZO = 'M71 80 L78 80 L82 108 L75 108 Z';
const HOMBRO = 'M66 33 L76 36 Q82 42 80 52 L72 50 Q70 42 66 38 Z';
const ABDUCTOR = 'M62 80 L68 84 L66 96 L60 92 Z';

const FRENTE: Forma[] = [
  { region: 'trapecios', d: 'M54 28 L66 33 L62 38 L54 34 Z' },
  { region: 'hombros', d: HOMBRO },
  { region: 'pectorales', d: 'M52 36 L66 39 Q72 45 70 52 L52 54 Z' },
  { region: 'abdominales', d: 'M52 56 L63 56 L62 84 L52 86 Z' },
  { region: 'serratos', d: 'M65 55 L70 55 L68 72 L64 70 Z' },
  { region: 'biceps', d: BRAZO_BICEPS },
  { region: 'antebrazos', d: ANTEBRAZO },
  { region: 'abductores', d: ABDUCTOR },
  { region: 'cuadriceps', d: 'M52 92 L68 90 L65 132 L53 132 Z' },
  { region: 'aductores', d: 'M50 96 L54 98 L54 124 L50 112 Z' },
  { region: 'gemelos', d: 'M54 138 L64 138 L62 178 L56 178 Z' },
];

const ESPALDA: Forma[] = [
  { region: 'elevador', d: 'M52 28 L58 31 L64 35 L50 38 Z' },
  { region: 'trapecios', d: 'M50 40 L64 38 L58 47 L50 56 Z' },
  { region: 'hombros', d: HOMBRO },
  { region: 'espalda-alta', d: 'M50 58 L59 49 L68 52 L66 62 L50 65 Z' },
  { region: 'dorsales', d: 'M56 68 L66 64 L64 80 L56 84 Z' },
  { region: 'lumbares', d: 'M50 67 L55 68 L55 84 L52 88 L50 88 Z' },
  { region: 'triceps', d: BRAZO_BICEPS },
  { region: 'antebrazos', d: ANTEBRAZO },
  { region: 'abductores', d: ABDUCTOR },
  { region: 'gluteos', d: 'M50 90 L66 98 Q70 100 64 107 L50 108 Z' },
  { region: 'isquiotibiales', d: 'M51 110 L66 109 L64 134 L53 134 Z' },
  { region: 'gemelos', d: 'M53 138 L64 138 L62 172 L56 176 Z' },
];

const MANO = 'M74 110 Q80 110 82 116 Q80 124 76 122 Z';
const PIE = 'M54 182 L63 182 L65 190 L54 190 Z';

@Component({
  selector: 'app-mapa-muscular',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './mapa-muscular.html',
  styleUrl: './mapa-muscular.css',
})
export class MapaMuscular {
  musculos = input<string[]>([]);
  secundarios = input<string[]>([]);

  readonly mano = MANO;
  readonly pie = PIE;

  private principales = computed(() => this.aRegiones(this.musculos()));
  private apoyo = computed(() => this.aRegiones(this.secundarios()));

  vistas = computed(() => {
    const estadoDe = (region: Region): Estado =>
      this.principales().has(region) ? 'principal' : this.apoyo().has(region) ? 'secundario' : 'neutro';
    const pinta = (formas: Forma[]) => formas.map((f) => ({ d: f.d, estado: estadoDe(f.region) }));
    return [
      { id: 'frente', x: 0, formas: pinta(FRENTE) },
      { id: 'espalda', x: 100, formas: pinta(ESPALDA) },
    ];
  });

  descripcion = computed(() => {
    const principales = this.etiquetas(this.principales());
    const apoyo = this.etiquetas(
      new Set([...this.apoyo()].filter((r) => !this.principales().has(r))),
    );
    if (!principales.length && !apoyo.length) return 'Silueta humana de frente y de espalda, sin músculos resaltados.';
    const partes = ['Silueta humana de frente y de espalda.'];
    if (principales.length) partes.push(`Músculos principales: ${principales.join(', ')}.`);
    if (apoyo.length) partes.push(`Músculos secundarios: ${apoyo.join(', ')}.`);
    return partes.join(' ');
  });

  private aRegiones(valores: string[]): Set<Region> {
    const regiones = new Set<Region>();
    for (const valor of valores) {
      for (const region of REGIONES_DE[valor.trim().toLowerCase()] ?? []) regiones.add(region);
    }
    return regiones;
  }

  private etiquetas(regiones: Set<Region>): string[] {
    return [...regiones].map((r) => ETIQUETA[r]).sort((a, b) => a.localeCompare(b, 'es'));
  }
}
