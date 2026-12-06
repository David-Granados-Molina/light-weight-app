import { computed, effect, Injectable, signal } from '@angular/core';
import { Exercise, InputType } from '../models/exercise.model';

export interface SetEntry {
  weight?: number;
  reps?: number;
  time?: number;
  /**
   * Marcada como hecha durante el entreno guiado. Solo vive en el borrador: es
   * lo que rellena el círculo y arranca el descanso, no un dato del entreno.
   */
  hecha?: boolean;
}

export interface AddedExercise {
  exercise: Exercise;
  sets: SetEntry[];
  /** Lo que manda la rutina: "Plan: 3 × 12" sale de estos tres. */
  targetSets?: number;
  targetRepsMin?: number;
  targetRepsMax?: number;
  targetRIR?: number;
  note?: string;
  /** Si no es null, sustituye al inputType del ejercicio solo para este entreno (ver EMOM puntual). */
  inputTypeOverride?: InputType | null;
  /** Consejos y vídeo que trae la rutina de la que se cargó este ejercicio. */
  description?: string | null;
  videoUrl?: string | null;
  /** Descanso entre series recomendado por la rutina, en segundos. */
  restSeconds?: number | null;
  /**
   * Con quién va en superserie. Los que comparten número y van seguidos se
   * hacen alternando, sin descanso entre medias.
   */
  supersetGroup?: number | null;
  /**
   * Marcado como hecho durante este entreno. Solo vive en el borrador: es una
   * ayuda para no perder el hilo entre series, no un dato del entreno guardado.
   */
  completed?: boolean;
}

interface DraftSnapshot {
  ownerId: string | null;
  selectedDate: string | null;
  added: AddedExercise[];
  selectedRoutineId: string | null;
  editingSessionId: string | null;
  comenzadoEn: string | null;
  indiceActual: number;
  notas: string | null;
  calentamiento: Calentamiento | null;
  calentamientoVisto: boolean;
  descansoFin: number | null;
  descansoPausadoEn: number | null;
  clientId: string | null;
}

/** Lo que la rutina manda hacer antes de empezar. */
export interface Calentamiento {
  texto: string | null;
  videoUrl: string | null;
}

const STORAGE_KEY = 'lw_workout_draft';

/** `randomUUID` necesita HTTPS o localhost; en un `http://` de red local no existe. */
function nuevoClientId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const hex = (n: number) => Math.floor(Math.random() * 16 ** n).toString(16).padStart(n, '0');
  return `${hex(8)}-${hex(4)}-4${hex(3)}-a${hex(3)}-${hex(12)}`;
}

/**
 * Mantiene el entreno que se está registrando para que no se pierda si el
 * usuario navega a otra pantalla (p. ej. a Rutinas para consultar una rutina)
 * y vuelve a Registrar, ni si recarga la página por accidente: cada cambio se
 * persiste en localStorage y se recupera al volver a abrir la app.
 */
@Injectable({ providedIn: 'root' })
export class WorkoutDraftStore {
  readonly selectedDate = signal<string | null>(null);
  readonly added = signal<AddedExercise[]>([]);
  readonly selectedRoutineId = signal<string | null>(null);
  readonly editingSessionId = signal<string | null>(null);

  /**
   * Marca que se quiere editar explícitamente el entreno de esta fecha (puesta
   * por el botón "Editar" de Historial/Inicio). No se persiste: es una señal de
   * un solo uso que Registrar consume y borra al arrancar. Sin ella, visitar
   * Registrar para hoy siempre parte de una pantalla en blanco, aunque ya
   * exista un entreno guardado hoy.
   */
  readonly pendingEditDate = signal<string | null>(null);

  readonly committed = signal(false);

  /**
   * Cuándo empezó el entreno, en ISO. De aquí sale el cronómetro de la pantalla
   * guiada, y se guarda con la sesión. Persistido: si el móvil se bloquea a
   * mitad de entreno, al volver el reloj sigue donde estaba y no en cero.
   */
  readonly comenzadoEn = signal<string | null>(null);

  /** Qué ejercicio se está enseñando en la pantalla guiada. */
  readonly indiceActual = signal(0);

  /** La nota de la sesión entera, la que pide el botón "Añadir nota". */
  readonly notas = signal<string | null>(null);

  /**
   * El calentamiento se copia aquí al cargar la rutina en vez de consultarlo
   * cada vez: si el servidor está dormido justo cuando vas a calentar, el
   * calentamiento tiene que estar igualmente.
   */
  readonly calentamiento = signal<Calentamiento | null>(null);

  /** Se enseña una vez al empezar; luego queda a un toque, no en medio. */
  readonly calentamientoVisto = signal(false);

  /**
   * Cuándo termina el descanso, en epoch, y desde cuándo está en pausa.
   *
   * Viven aquí y no en la pantalla porque el móvil se bloquea sobre todo
   * durante el descanso —lo dejas en el banco y te sientas—, y al desbloquearlo
   * la barra tiene que seguir donde estaba. Al ser un instante absoluto, el
   * descanso sigue corriendo solo mientras la pantalla está apagada.
   */
  readonly descansoFin = signal<number | null>(null);
  readonly descansoPausadoEn = signal<number | null>(null);

  /**
   * Identifica este entreno antes de que exista en el servidor. Si el POST de
   * Terminar llega pero su respuesta se pierde, volver a darle manda el mismo
   * clientId y el servidor devuelve el entreno que ya guardó, en vez de apuntar
   * dos entrenos el mismo día.
   */
  readonly clientId = signal<string | null>(null);

  /**
   * De quién es el borrador. Lo marca la sesión al entrar: si quien entra es
   * otra persona, el entreno a medias se descarta; si es la misma, se conserva
   * aunque por el camino se haya cerrado la sesión.
   */
  readonly ownerId = signal<string | null>(null);

  /** Hay ejercicios añadidos sin guardar: el registro de un entreno está a medias. */
  readonly hasInProgress = computed(() => this.added().length > 0 && !this.committed());

  constructor() {
    this.hydrate();

    effect(() => {
      this.persist({
        ownerId: this.ownerId(),
        selectedDate: this.selectedDate(),
        added: this.added(),
        selectedRoutineId: this.selectedRoutineId(),
        editingSessionId: this.editingSessionId(),
        comenzadoEn: this.comenzadoEn(),
        indiceActual: this.indiceActual(),
        notas: this.notas(),
        calentamiento: this.calentamiento(),
        calentamientoVisto: this.calentamientoVisto(),
        descansoFin: this.descansoFin(),
        descansoPausadoEn: this.descansoPausadoEn(),
        clientId: this.clientId(),
      });
    });
  }

  adoptar(userId: string): void {
    if (this.ownerId() && this.ownerId() !== userId) this.resetAll();
    this.ownerId.set(userId);
  }

  reset(): void {
    this.added.set([]);
    this.selectedRoutineId.set(null);
    this.editingSessionId.set(null);
    this.committed.set(false);
    this.comenzadoEn.set(null);
    this.indiceActual.set(0);
    this.notas.set(null);
    this.calentamiento.set(null);
    this.calentamientoVisto.set(false);
    this.descansoFin.set(null);
    this.descansoPausadoEn.set(null);
    this.clientId.set(null);
  }

  /** Arranca el cronómetro, si no lo estaba ya: volver a entrar no lo reinicia. */
  comenzar(): void {
    if (!this.comenzadoEn()) this.comenzadoEn.set(new Date().toISOString());
    if (!this.clientId()) this.clientId.set(nuevoClientId());
  }

  resetAll(): void {
    this.reset();
    this.selectedDate.set(null);
    this.pendingEditDate.set(null);
  }

  private hydrate(): void {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const snapshot: DraftSnapshot = JSON.parse(raw);
      this.ownerId.set(snapshot.ownerId ?? null);
      this.selectedDate.set(snapshot.selectedDate ?? null);
      this.added.set(snapshot.added ?? []);
      this.selectedRoutineId.set(snapshot.selectedRoutineId ?? null);
      this.editingSessionId.set(snapshot.editingSessionId ?? null);
      this.comenzadoEn.set(snapshot.comenzadoEn ?? null);
      this.indiceActual.set(snapshot.indiceActual ?? 0);
      this.notas.set(snapshot.notas ?? null);
      this.calentamiento.set(snapshot.calentamiento ?? null);
      this.calentamientoVisto.set(snapshot.calentamientoVisto ?? false);
      this.descansoFin.set(snapshot.descansoFin ?? null);
      this.descansoPausadoEn.set(snapshot.descansoPausadoEn ?? null);
      this.clientId.set(snapshot.clientId ?? null);
    } catch {
      // localStorage no disponible o datos corruptos: se ignora y se parte de cero
    }
  }

  private persist(snapshot: DraftSnapshot): void {
    try {
      if (this.committed() || !snapshot.added.length) {
        localStorage.removeItem(STORAGE_KEY);
        return;
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    } catch {
      // almacenamiento lleno o no disponible: se pierde el borrador, no es crítico
    }
  }
}
