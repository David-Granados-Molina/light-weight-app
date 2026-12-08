import { InputType } from '../models/exercise.model';
import { effectiveInputType, formatSets } from './format';
import { ConSuperserie, marcaDe, MarcaSuperserie, tramoDe } from './superseries';

/** Un ejercicio del entreno, reducido a lo que el resumen cuenta de él. */
export interface EjercicioResumible extends ConSuperserie {
  exercise: { name: string; inputType: InputType };
  inputTypeOverride?: InputType | null;
  sets: { weight?: number | null; reps?: number | null; time?: number | null }[];
}

/** Un ejercicio ya escrito: su nombre y sus series en una línea. */
export interface LineaResumen {
  nombre: string;
  series: number;
  detalle: string;
  /** Dónde cae dentro de su superserie, para el corchete. `null` si va suelto. */
  superserie: MarcaSuperserie | null;
}

export interface ResumenEntreno {
  ejercicios: LineaResumen[];
  series: number;
  /** Repeticiones sumadas. `0` en un entreno que fue todo de tiempo. */
  repeticiones: number;
  /** Los nombres de cada tramo que se alternó. Vacío si no hubo ninguno. */
  superseries: string[][];
  /** "1 h 12 min", para el texto que se comparte. `null` si no se cronometró. */
  duracion: string | null;
  /** Lo mismo apretado, "1h 12min": en la caja del resumen no cabe más. */
  duracionCorta: string | null;
  /** "Lunes, 8 de diciembre de 2026". */
  dia: string;
  /** "19:42". `null` si no se sabe a qué hora se empezó. */
  hora: string | null;
}

export interface EntrenoTerminado {
  ejercicios: readonly EjercicioResumible[];
  /** La fecha con la que se guarda el entreno, en ISO corto. */
  fechaIso: string;
  /** Cuándo se le dio a empezar, en ISO. */
  comenzadoEn: string | null;
  duracionSec: number | null;
}

/** "45 s", "38 min", "1 h", "1 h 12 min". */
export function duracionLarga(entrada: number): string {
  const segundos = Math.max(0, entrada);
  if (segundos < 60) return `${segundos} s`;

  // Los minutos se redondean antes de partirlos en horas: con 3.599 s, sacar
  // primero la hora y redondear el resto daría "0 h 60 min".
  const minutos = Math.round(segundos / 60);
  const horas = Math.floor(minutos / 60);
  const resto = minutos % 60;

  if (!horas) return `${resto} min`;
  return resto ? `${horas} h ${resto} min` : `${horas} h`;
}

/**
 * Lo mismo sin los espacios: "45s", "38min", "1h", "1h 12min".
 *
 * Las cuatro cifras del resumen van en fila y a la duración le toca el mismo
 * ancho que a un "72", así que la versión con espacios se parte en tres líneas.
 */
export function duracionCorta(entrada: number): string {
  return duracionLarga(entrada).replace(/(\d) (h|min|s)/g, '$1$2');
}

function diaLargo(iso: string): string {
  const fecha = new Date(iso.length > 10 ? iso : `${iso}T00:00:00`);
  const texto = fecha.toLocaleDateString('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/**
 * La hora de empezar, solo si cae en el día con el que se guarda el entreno.
 *
 * Un entreno antedatado se apunta en otro día pero el cronómetro sigue siendo el
 * de hoy: escribir "Domingo, 6 de diciembre · 19:42" con la hora de esta tarde
 * sería inventarse a qué hora se hizo.
 */
function horaYMinutos(comenzadoEn: string, fechaIso: string): string | null {
  const inicio = new Date(comenzadoEn);
  if (inicio.toLocaleDateString('sv-SE') !== fechaIso.slice(0, 10)) return null;

  return inicio.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
}

/** Una serie que nadie tocó: ni peso, ni reps, ni tiempo. */
function vacia(serie: { weight?: number | null; reps?: number | null; time?: number | null }) {
  return serie.weight == null && serie.reps == null && serie.time == null;
}

/**
 * Lo que de verdad se hizo, sin las filas que quedaron en blanco.
 *
 * Un ejercicio nace con una serie vacía y una rutina repetida las trae todas
 * así, de modo que sin este filtro el resumen escribiría "Press banca: 80 kg×8 ·
 * 0 · 0" y contaría esos ceros como series hechas. Un ejercicio al que no le
 * queda ninguna serie es uno que se añadió y no se llegó a hacer, así que
 * tampoco sale: lo que se cuenta son los ejercicios realizados.
 */
function loHecho(ejercicios: readonly EjercicioResumible[]): EjercicioResumible[] {
  return ejercicios
    .map((e) => ({ ...e, sets: e.sets.filter((s) => !vacia(s)) }))
    .filter((e) => e.sets.length > 0);
}

/**
 * Los tramos de dos o más ejercicios que se alternaron.
 *
 * Se leen del orden y del grupo de cada uno, como en el resto de la app: no hay
 * lista aparte de superseries que pudiera decir otra cosa que la hoja.
 */
function superseriesDe(ejercicios: readonly EjercicioResumible[]): string[][] {
  const tramos: string[][] = [];
  let i = 0;

  while (i < ejercicios.length) {
    const tramo = tramoDe(ejercicios, i);
    if (tramo.length > 1) tramos.push(tramo.map((j) => ejercicios[j].exercise.name));
    i = tramo[tramo.length - 1] + 1;
  }

  return tramos;
}

/**
 * Lo que se acaba de hacer, contado.
 *
 * Cuenta las series apuntadas y no solo las marcadas como hechas: la marca es
 * una ayuda del entreno guiado que no se guarda, así que contar por ella
 * dejaría el resumen diciendo una cosa y el historial otra.
 */
export function resumirEntreno(entreno: EntrenoTerminado): ResumenEntreno {
  const ejercicios = loHecho(entreno.ejercicios);

  return {
    ejercicios: ejercicios.map((e, i) => ({
      nombre: e.exercise.name,
      series: e.sets.length,
      detalle: formatSets(e.sets, effectiveInputType(e)),
      superserie: marcaDe(ejercicios, i),
    })),
    series: ejercicios.reduce((total, e) => total + e.sets.length, 0),
    repeticiones: ejercicios.reduce(
      (total, e) => total + e.sets.reduce((suma, s) => suma + (s.reps ?? 0), 0),
      0,
    ),
    superseries: superseriesDe(ejercicios),
    duracion: entreno.duracionSec ? duracionLarga(entreno.duracionSec) : null,
    duracionCorta: entreno.duracionSec ? duracionCorta(entreno.duracionSec) : null,
    dia: diaLargo(entreno.fechaIso),
    hora: entreno.comenzadoEn ? horaYMinutos(entreno.comenzadoEn, entreno.fechaIso) : null,
  };
}

function contar(cantidad: number, singular: string, plural: string): string {
  return `${cantidad} ${cantidad === 1 ? singular : plural}`;
}

/**
 * El resumen en texto, para copiar o mandar por WhatsApp.
 *
 * Lleva emoji, al contrario que la interfaz: va a un chat, donde una línea sin
 * nada que la abra se pierde entre los mensajes de alrededor.
 */
export function resumenEntrenoTexto(resumen: ResumenEntreno): string {
  const cabecera = [resumen.dia, resumen.hora].filter(Boolean).join(' · ');

  const totales = [
    contar(resumen.ejercicios.length, 'ejercicio', 'ejercicios'),
    contar(resumen.series, 'serie', 'series'),
  ];
  if (resumen.repeticiones) {
    totales.push(contar(resumen.repeticiones, 'repetición', 'repeticiones'));
  }

  const bloques = [`💪 Entreno · ${cabecera}`];
  if (resumen.duracion) bloques.push(`⏱ ${resumen.duracion}`);

  bloques.push('', resumen.ejercicios.map((e) => `${e.nombre}: ${e.detalle}`).join('\n'));

  if (resumen.superseries.length) {
    const tramos = resumen.superseries.map((t) => t.join(' + ')).join(' · ');
    bloques.push('', `Superseries: ${tramos}`);
  }

  bloques.push('', totales.join(' · '), '', '— Light Weight');

  return bloques.join('\n');
}
