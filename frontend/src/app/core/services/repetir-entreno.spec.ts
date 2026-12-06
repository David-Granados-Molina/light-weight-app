import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { Exercise } from '../models/exercise.model';
import { SessionExercise } from '../models/session.model';
import { RepetirEntreno } from './repetir-entreno';
import { WorkoutDraftStore } from './workout-draft.store';

function ejercicio(id: string): Exercise {
  return {
    id,
    name: id,
    category: 'gym',
    type: 'empuje',
    inputType: 'peso',
    muscleGroup: 'pecho',
    createdAt: '2026-01-01T00:00:00.000Z',
  } as Exercise;
}

function hecho(id: string, orden: number, reps: (number | null)[]): SessionExercise {
  return {
    id: `se-${id}`,
    exerciseId: id,
    exercise: ejercicio(id),
    note: null,
    order: orden,
    inputTypeOverride: null,
    sets: reps.map((r, i) => ({ id: `s${i}`, setNumber: i + 1, weight: 100, reps: r, time: null })),
  };
}

function montar() {
  const navigate = vi.fn();
  TestBed.configureTestingModule({ providers: [{ provide: Router, useValue: { navigate } }] });
  const servicio = TestBed.inject(RepetirEntreno);
  const draft = TestBed.inject(WorkoutDraftStore);
  draft.resetAll();
  return { servicio, draft, navigate };
}

describe('RepetirEntreno', () => {
  it('coloca los ejercicios de aquel día, en su orden', () => {
    const { servicio, draft } = montar();

    servicio.repetir({ exercises: [hecho('b', 1, [6]), hecho('a', 0, [6])] });

    expect(draft.added().map((e) => e.exercise.id)).toEqual(['a', 'b']);
  });

  it('repite tantas series como hubo, pero en blanco', () => {
    const { servicio, draft } = montar();

    servicio.repetir({ exercises: [hecho('a', 0, [6, 6, 6])] });

    expect(draft.added()[0].sets).toEqual([{}, {}, {}]);
  });

  it('con las mismas repeticiones en todas, deduce el plan', () => {
    const { servicio, draft } = montar();

    servicio.repetir({ exercises: [hecho('a', 0, [8, 8, 8, 8])] });

    expect(draft.added()[0]).toMatchObject({ targetSets: 4, targetRepsMin: 8, targetRepsMax: 8 });
  });

  it('si las repeticiones bajaron, no se inventa un plan', () => {
    const { servicio, draft } = montar();

    servicio.repetir({ exercises: [hecho('a', 0, [8, 6, 5])] });

    expect(draft.added()[0].targetSets).toBe(3);
    expect(draft.added()[0].targetRepsMin).toBeUndefined();
  });

  it('no lo encadena a la rutina de aquel día', () => {
    const { servicio, draft } = montar();
    draft.selectedRoutineId.set('rutina-vieja');

    servicio.repetir({ exercises: [hecho('a', 0, [6])] });

    expect(draft.selectedRoutineId()).toBeNull();
  });

  it('abre el entreno guiado con el cronómetro en marcha', () => {
    const { servicio, draft, navigate } = montar();

    servicio.repetir({ exercises: [hecho('a', 0, [6])] });

    expect(draft.comenzadoEn()).not.toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/entrenar/sesion']);
  });

  it('avisa de que hay un entreno a medias', () => {
    const { servicio, draft } = montar();
    expect(servicio.hayEntrenoAMedias()).toBe(false);

    servicio.repetir({ exercises: [hecho('a', 0, [6])] });

    expect(servicio.hayEntrenoAMedias()).toBe(true);
  });
});
