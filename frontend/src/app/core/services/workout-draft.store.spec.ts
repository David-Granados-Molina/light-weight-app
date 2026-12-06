import { isSignal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AddedExercise, WorkoutDraftStore } from './workout-draft.store';

const CLAVE = 'lw_workout_draft';

const EJERCICIO: AddedExercise = {
  exercise: {
    id: 'e1',
    name: 'Press banca',
    category: 'gym',
    type: 'empuje',
    inputType: 'peso',
    muscleGroup: null,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  sets: [{ weight: 60, reps: 8, hecha: true }],
  targetSets: 3,
  targetRepsMin: 8,
  targetRepsMax: 10,
};

// Las que no se guardan a propósito: una es de un solo uso y la otra se deduce del resto.
const NO_PERSISTIDAS = ['pendingEditDate', 'committed'];

function montar(): WorkoutDraftStore {
  TestBed.resetTestingModule();
  return TestBed.inject(WorkoutDraftStore);
}

function volcar(): Record<string, unknown> {
  TestBed.tick();
  return JSON.parse(localStorage.getItem(CLAVE)!);
}

function rellenar(store: WorkoutDraftStore): void {
  store.ownerId.set('u-david');
  store.selectedDate.set('2026-03-14');
  store.added.set([EJERCICIO]);
  store.selectedRoutineId.set('r-1');
  store.editingSessionId.set('s-1');
  store.comenzadoEn.set('2026-03-14T10:00:00.000Z');
  store.indiceActual.set(2);
  store.notas.set('Hombro raro');
  store.calentamiento.set({ texto: 'Bandas', videoUrl: 'https://v.test/1' });
  store.calentamientoVisto.set(true);
  store.descansoFin.set(1_700_000_000_000);
  store.descansoPausadoEn.set(1_699_999_999_000);
  store.clientId.set('cid-1');
}

describe('WorkoutDraftStore: persistencia', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('recupera exactamente lo mismo en una instancia nueva', () => {
    const primero = montar();
    rellenar(primero);
    TestBed.tick();

    const segundo = montar();

    expect(segundo.ownerId()).toBe('u-david');
    expect(segundo.selectedDate()).toBe('2026-03-14');
    expect(segundo.added()).toEqual([EJERCICIO]);
    expect(segundo.selectedRoutineId()).toBe('r-1');
    expect(segundo.editingSessionId()).toBe('s-1');
    expect(segundo.comenzadoEn()).toBe('2026-03-14T10:00:00.000Z');
    expect(segundo.indiceActual()).toBe(2);
    expect(segundo.notas()).toBe('Hombro raro');
    expect(segundo.calentamiento()).toEqual({ texto: 'Bandas', videoUrl: 'https://v.test/1' });
    expect(segundo.calentamientoVisto()).toBe(true);
    expect(segundo.descansoFin()).toBe(1_700_000_000_000);
    expect(segundo.descansoPausadoEn()).toBe(1_699_999_999_000);
    expect(segundo.clientId()).toBe('cid-1');
  });

  it('guarda en el borrador todas las señales que se pueden escribir, menos las deliberadas', () => {
    const store = montar();
    rellenar(store);
    const guardado = Object.keys(volcar()).sort();

    const señales = Object.entries(store)
      .filter(([, valor]) => isSignal(valor) && typeof (valor as WritableSignal<unknown>).set === 'function')
      .map(([nombre]) => nombre)
      .filter((nombre) => !NO_PERSISTIDAS.includes(nombre))
      .sort();

    expect(guardado).toEqual(señales);
  });

  it('borra la clave cuando el entreno ya se guardó', () => {
    const store = montar();
    store.added.set([EJERCICIO]);
    TestBed.tick();
    expect(localStorage.getItem(CLAVE)).not.toBeNull();

    store.committed.set(true);
    TestBed.tick();

    expect(localStorage.getItem(CLAVE)).toBeNull();
  });

  it('borra la clave cuando no quedan ejercicios', () => {
    const store = montar();
    store.added.set([EJERCICIO]);
    TestBed.tick();

    store.added.set([]);
    TestBed.tick();

    expect(localStorage.getItem(CLAVE)).toBeNull();
  });

  it('no deja nada guardado si nunca hubo ejercicios', () => {
    const store = montar();
    store.notas.set('solo una nota');
    TestBed.tick();

    expect(localStorage.getItem(CLAVE)).toBeNull();
  });

  it('parte de cero si el JSON guardado está corrupto', () => {
    localStorage.setItem(CLAVE, '{esto no es json');

    const store = montar();

    expect(store.added()).toEqual([]);
    expect(store.ownerId()).toBeNull();
    expect(store.indiceActual()).toBe(0);
    expect(store.calentamientoVisto()).toBe(false);
  });

  it('rellena con valores por defecto lo que falta en un borrador antiguo', () => {
    localStorage.setItem(CLAVE, JSON.stringify({ added: [EJERCICIO] }));

    const store = montar();

    expect(store.added()).toEqual([EJERCICIO]);
    expect(store.clientId()).toBeNull();
    expect(store.descansoFin()).toBeNull();
    expect(store.calentamientoVisto()).toBe(false);
  });
});

describe('WorkoutDraftStore: comenzar', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('arranca el cronómetro y crea el identificador', () => {
    const store = montar();

    store.comenzar();

    expect(store.comenzadoEn()).not.toBeNull();
    expect(store.clientId()).toBeTruthy();
  });

  it('es idempotente: volver a entrar no reinicia el cronómetro ni cambia el identificador', () => {
    const store = montar();
    store.comenzar();
    const hora = store.comenzadoEn();
    const id = store.clientId();

    store.comenzar();

    expect(store.comenzadoEn()).toBe(hora);
    expect(store.clientId()).toBe(id);
  });

  it('rellena el identificador que falta aunque ya hubiera hora de inicio', () => {
    const store = montar();
    store.comenzadoEn.set('2026-03-14T10:00:00.000Z');

    store.comenzar();

    expect(store.comenzadoEn()).toBe('2026-03-14T10:00:00.000Z');
    expect(store.clientId()).toBeTruthy();
  });
});

describe('WorkoutDraftStore: adoptar', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('descarta el borrador cuando entra otra persona', () => {
    const store = montar();
    store.ownerId.set('u-david');
    store.added.set([EJERCICIO]);
    store.selectedDate.set('2026-03-14');

    store.adoptar('u-filo');

    expect(store.added()).toEqual([]);
    expect(store.selectedDate()).toBeNull();
    expect(store.ownerId()).toBe('u-filo');
  });

  it('conserva el borrador cuando vuelve la misma persona', () => {
    const store = montar();
    store.ownerId.set('u-david');
    store.added.set([EJERCICIO]);

    store.adoptar('u-david');

    expect(store.added()).toEqual([EJERCICIO]);
    expect(store.ownerId()).toBe('u-david');
  });

  it('se queda con el borrador si todavía no tenía dueño', () => {
    const store = montar();
    store.added.set([EJERCICIO]);

    store.adoptar('u-david');

    expect(store.added()).toEqual([EJERCICIO]);
    expect(store.ownerId()).toBe('u-david');
  });
});

describe('WorkoutDraftStore: reset', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('deja a cero todo lo del entreno', () => {
    const store = montar();
    rellenar(store);
    store.committed.set(true);

    store.reset();

    expect(store.added()).toEqual([]);
    expect(store.selectedRoutineId()).toBeNull();
    expect(store.editingSessionId()).toBeNull();
    expect(store.committed()).toBe(false);
    expect(store.comenzadoEn()).toBeNull();
    expect(store.indiceActual()).toBe(0);
    expect(store.notas()).toBeNull();
    expect(store.calentamiento()).toBeNull();
    expect(store.calentamientoVisto()).toBe(false);
    expect(store.descansoFin()).toBeNull();
    expect(store.descansoPausadoEn()).toBeNull();
    expect(store.clientId()).toBeNull();
  });
});

describe('WorkoutDraftStore: hasInProgress', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('es falso sin ejercicios', () => {
    expect(montar().hasInProgress()).toBe(false);
  });

  it('es cierto con ejercicios sin guardar', () => {
    const store = montar();
    store.added.set([EJERCICIO]);

    expect(store.hasInProgress()).toBe(true);
  });

  it('es falso cuando el entreno ya se guardó', () => {
    const store = montar();
    store.added.set([EJERCICIO]);
    store.committed.set(true);

    expect(store.hasInProgress()).toBe(false);
  });
});
