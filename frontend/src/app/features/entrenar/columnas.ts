import { InputType } from '../../core/models/exercise.model';
import { SetEntry } from '../../core/services/workout-draft.store';

/** Un campo de la serie, con su rótulo y cuánto sube o baja cada toque. */
export interface Columna {
  campo: 'weight' | 'reps' | 'time';
  etiqueta: string;
  paso: number;
  /** Cifras decimales al enseñarlo: los kilos van de 2,5 en 2,5; las reps no. */
  decimales: number;
}

/**
 * Qué se apunta en cada serie según el modo del ejercicio.
 *
 * En calistenia la columna de peso es "Extra": lo que se añade al cuerpo, que
 * puede ser cero y sigue siendo una serie válida. En gimnasio es el peso a
 * secas. Es la misma columna con dos significados, y llamarla igual en los dos
 * sitios confundiría a quien hace dominadas lastradas.
 */
export function columnasDe(inputType: InputType): Columna[] {
  switch (inputType) {
    case 'peso':
      return [
        { campo: 'weight', etiqueta: 'Peso (kg)', paso: 2.5, decimales: 1 },
        { campo: 'reps', etiqueta: 'Reps', paso: 1, decimales: 0 },
      ];
    case 'reps':
      return [
        { campo: 'weight', etiqueta: 'Extra (kg)', paso: 1.25, decimales: 2 },
        { campo: 'reps', etiqueta: 'Reps', paso: 1, decimales: 0 },
      ];
    case 'tiempo':
      return [
        { campo: 'weight', etiqueta: 'Peso (kg)', paso: 1.25, decimales: 2 },
        { campo: 'time', etiqueta: 'Segundos', paso: 5, decimales: 0 },
      ];
    case 'emom':
      return [
        { campo: 'time', etiqueta: 'Minutos', paso: 1, decimales: 0 },
        { campo: 'reps', etiqueta: 'Reps', paso: 1, decimales: 0 },
      ];
    case 'min':
      return [{ campo: 'time', etiqueta: 'Minutos', paso: 5, decimales: 0 }];
  }
}

/** Lo que vale ese campo en esa serie, o cero si todavía no se ha tocado. */
export function valorDe(serie: SetEntry, campo: Columna['campo']): number {
  return serie[campo] ?? 0;
}

/** "7 kg", "1,25", "12"… sin ceros decimales de adorno. */
export function formatearValor(valor: number, decimales: number): string {
  return valor.toLocaleString('es-ES', { maximumFractionDigits: decimales });
}

/** mm:ss, que es como se lee un cronómetro. */
export function reloj(segundos: number): string {
  const seguro = Math.max(0, Math.floor(segundos));
  const m = Math.floor(seguro / 60);
  const s = seguro % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** "3 × 12" o "3 × 10–12": sin el rango de adorno cuando no hay rango. */
export function planDe(series: number, repsMin: number, repsMax?: number | null): string {
  const reps = repsMax && repsMax !== repsMin ? `${repsMin}–${repsMax}` : `${repsMin}`;
  return `${series} × ${reps}`;
}
