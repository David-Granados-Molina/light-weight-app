import { InputType } from '../../core/models/exercise.model';
import { SetEntry } from '../../core/services/workout-draft.store';
import { cifra } from '../../core/utils/format';

/** Un campo de la serie, con su rótulo y cuánto sube o baja cada toque. */
export interface Columna {
  campo: 'weight' | 'reps' | 'time';
  /** El rótulo de la cabecera de la columna, con su unidad: "Peso (kg)". */
  etiqueta: string;
  paso: number;
  /** Cifras decimales al enseñarlo: los kilos van de 2,5 en 2,5; las reps no. */
  decimales: number;
  /** Tope del campo. Existe para que la rueda sepa cuándo atenuar el "+". */
  max: number;
}

/**
 * Qué se apunta en cada serie según el modo del ejercicio.
 *
 * En calistenia la columna de peso es "Extra": lo que se añade al cuerpo, que
 * puede ser cero y sigue siendo una serie válida. En gimnasio es el peso a
 * secas. Es la misma columna con dos significados, y llamarla igual en los dos
 * sitios confundiría a quien hace dominadas lastradas.
 *
 * La unidad va en el rótulo de la cabecera y no bajo cada valor: la columna la
 * dice una vez, y repetirla en las cinco filas de un ejercicio sube la fila de
 * alto sin añadir nada.
 */
export function columnasDe(inputType: InputType): Columna[] {
  switch (inputType) {
    case 'peso':
      return [
        { campo: 'weight', etiqueta: 'Peso (kg)', paso: 2.5, decimales: 1, max: 500 },
        { campo: 'reps', etiqueta: 'Reps', paso: 1, decimales: 0, max: 200 },
      ];
    case 'reps':
      return [
        { campo: 'weight', etiqueta: 'Extra (kg)', paso: 1.25, decimales: 2, max: 200 },
        { campo: 'reps', etiqueta: 'Reps', paso: 1, decimales: 0, max: 200 },
      ];
    case 'tiempo':
      return [
        { campo: 'weight', etiqueta: 'Peso (kg)', paso: 1.25, decimales: 2, max: 500 },
        { campo: 'time', etiqueta: 'Segundos', paso: 5, decimales: 0, max: 7200 },
      ];
    case 'emom':
      return [
        { campo: 'time', etiqueta: 'Minutos', paso: 1, decimales: 0, max: 180 },
        { campo: 'reps', etiqueta: 'Reps', paso: 1, decimales: 0, max: 200 },
      ];
    case 'min':
      return [{ campo: 'time', etiqueta: 'Minutos', paso: 5, decimales: 0, max: 600 }];
  }
}

export function valorDe(serie: SetEntry, campo: Columna['campo']): number {
  return serie[campo] ?? 0;
}

/** Reexportado para que la hoja y la rueda escriban las cifras igual. */
export const formatearValor = cifra;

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
