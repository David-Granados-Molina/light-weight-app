import { inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { SessionExercise } from '../models/session.model';
import { AddedExercise, WorkoutDraftStore } from './workout-draft.store';

/**
 * Volver a hacer hoy lo que se hizo otro día.
 *
 * Un entreno libre no deja rutina de la que tirar: para repetirlo había que ir
 * añadiendo los ejercicios uno a uno mirando el historial en otra pantalla.
 * Aquí se copia la forma de aquel día —los ejercicios, en su orden, con tantas
 * series como tuvieron— y se abre el entreno guiado con eso puesto.
 *
 * Los kilos y las repeticiones **no** se copian: se empieza en blanco. Lo que
 * se levantó aquel día ya sale solo en "Última vez" de cada ejercicio, y
 * dejarlos escritos acabaría guardando como hechos unos números que a lo mejor
 * hoy no se han hecho.
 */
@Injectable({ providedIn: 'root' })
export class RepetirEntreno {
  private readonly draft = inject(WorkoutDraftStore);
  private readonly router = inject(Router);

  /** Hay un entreno a medias que repetir otro se llevaría por delante. */
  hayEntrenoAMedias(): boolean {
    return this.draft.added().length > 0;
  }

  /**
   * Pide lo mínimo y no un `WorkoutSession` entero: el resumen de Inicio
   * devuelve los entrenos recortados, con los ejercicios pero sin las notas ni
   * la rutina, y sirven igual para esto.
   */
  repetir(entreno: { exercises: readonly SessionExercise[] }): void {
    const ejercicios: AddedExercise[] = [...entreno.exercises]
      .sort((a, b) => a.order - b.order)
      .map((se) => ({
        exercise: se.exercise,
        sets: se.sets.map(() => ({})),
        inputTypeOverride: se.inputTypeOverride,
        supersetGroup: se.supersetGroup,
        ...planDeAquelDia(se.sets.map((s) => s.reps)),
      }));

    this.draft.reset();
    this.draft.added.set(ejercicios);
    // Aunque saliera de una rutina, hoy es un entreno aparte: encadenarlo a la
    // rutina de entonces lo apuntaría como si se hubiera seguido otra vez.
    this.draft.selectedRoutineId.set(null);
    this.draft.comenzar();
    this.router.navigate(['/entrenar/sesion']);
  }
}

/**
 * El "Plan: 4 × 6" de hoy, deducido de lo que se hizo.
 *
 * Solo cuando todas las series llevaron las mismas repeticiones: con 8, 6 y 5
 * el plan de aquel día no fue un número, fue bajar, y escribir uno cualquiera
 * sería inventárselo.
 */
function planDeAquelDia(reps: (number | null)[]): Partial<AddedExercise> {
  const base = { targetSets: reps.length };
  const primera = reps[0];
  if (primera === null || primera === undefined) return base;
  if (!reps.every((r) => r === primera)) return base;

  return { ...base, targetRepsMin: primera, targetRepsMax: primera };
}
