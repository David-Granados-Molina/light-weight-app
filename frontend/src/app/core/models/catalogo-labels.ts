/**
 * El catálogo importado guarda la clasificación en inglés y en crudo
 * ('upper arms', 'ez barbell', 'lats'). Se guarda así a propósito: traducirla
 * al importar ataría los filtros a un idioma y obligaría a rehacer la base el
 * día que haya otro. Aquí se traduce solo al pintarla.
 *
 * Si llega un valor que no está en estas tablas, se enseña tal cual: es mejor
 * leer "sled machine" una vez que perder el ejercicio de la lista.
 */

export const PARTE_DEL_CUERPO: Record<string, string> = {
  'upper arms': 'Brazos',
  'lower arms': 'Antebrazos',
  'upper legs': 'Piernas',
  'lower legs': 'Gemelos',
  back: 'Espalda',
  chest: 'Pecho',
  shoulders: 'Hombros',
  waist: 'Abdomen',
  neck: 'Cuello',
  cardio: 'Cardio',
};

export const EQUIPO: Record<string, string> = {
  'body weight': 'Peso corporal',
  dumbbell: 'Mancuerna',
  barbell: 'Barra',
  cable: 'Polea',
  'leverage machine': 'Máquina',
  'smith machine': 'Multipower',
  band: 'Banda',
  'resistance band': 'Banda elástica',
  kettlebell: 'Pesa rusa',
  weighted: 'Con lastre',
  'stability ball': 'Fitball',
  'ez barbell': 'Barra Z',
  assisted: 'Asistido',
  'medicine ball': 'Balón medicinal',
  'sled machine': 'Prensa',
  rope: 'Cuerda',
  roller: 'Rodillo',
  'wheel roller': 'Rueda abdominal',
  'bosu ball': 'Bosu',
  'olympic barbell': 'Barra olímpica',
  'trap bar': 'Barra hexagonal',
  tire: 'Rueda de camión',
  hammer: 'Mazo',
  'skierg machine': 'SkiErg',
  'stepmill machine': 'Escaladora',
  'stationary bike': 'Bicicleta estática',
  'elliptical machine': 'Elíptica',
  'upper body ergometer': 'Ergómetro de brazos',
};

export const MUSCULO: Record<string, string> = {
  abs: 'Abdominales',
  pectorals: 'Pectoral',
  biceps: 'Bíceps',
  triceps: 'Tríceps',
  glutes: 'Glúteo',
  delts: 'Deltoides',
  'upper back': 'Espalda alta',
  lats: 'Dorsal',
  calves: 'Gemelos',
  quads: 'Cuádriceps',
  hamstrings: 'Isquiotibiales',
  forearms: 'Antebrazo',
  spine: 'Lumbar',
  traps: 'Trapecio',
  adductors: 'Aductores',
  abductors: 'Abductores',
  'serratus anterior': 'Serrato',
  'levator scapulae': 'Elevador de la escápula',
  'cardiovascular system': 'Cardiovascular',
};

/** Deja el valor en español si lo conocemos, y tal cual si no. */
export function enEspanol(tabla: Record<string, string>, valor: string | null | undefined): string {
  if (!valor) return '';
  return tabla[valor] ?? valor.charAt(0).toUpperCase() + valor.slice(1);
}
