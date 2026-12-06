import { Category, Exercise, ExerciseType, InputType } from './exercise.model';

export interface SessionSet {
  id: string;
  setNumber: number;
  weight: number | null;
  reps: number | null;
  time: number | null;
}

export interface SessionExercise {
  id: string;
  exerciseId: string;
  exercise: Exercise;
  note: string | null;
  order: number;
  /** Si no es null, sustituye al inputType del ejercicio solo para este entreno (ver EMOM puntual). */
  inputTypeOverride: InputType | null;
  /**
   * Con quién va en superserie. Los ejercicios que comparten número y van
   * seguidos se hacen alternando, sin descanso entre medias. `null` es un
   * ejercicio suelto, que es lo que son todos salvo que se diga.
   */
  supersetGroup?: number | null;
  sets: SessionSet[];
}

export interface WorkoutSession {
  id: string;
  date: string;
  category: Category;
  type: ExerciseType;
  source: string;
  notes: string | null;
  routineId: string | null;
  startedAt?: string | null;
  durationSec?: number | null;
  createdAt: string;
  exercises: SessionExercise[];
}

export interface SessionSetInput {
  setNumber: number;
  weight?: number | null;
  reps?: number | null;
  time?: number | null;
}

export interface SessionExerciseInput {
  exerciseId: string;
  note?: string | null;
  inputTypeOverride?: InputType | null;
  /**
   * Con quién va en superserie. Los ejercicios que comparten número y van
   * seguidos se hacen alternando, sin descanso entre medias. `null` es un
   * ejercicio suelto, que es lo que son todos salvo que se diga.
   */
  supersetGroup?: number | null;
  sets: SessionSetInput[];
}

export interface SessionInput {
  date?: string;
  category: Category;
  type: ExerciseType;
  notes?: string | null;
  routineId?: string | null;
  /** Cuándo empezó y cuánto duró. Solo los manda el entreno guiado. */
  startedAt?: string | null;
  durationSec?: number | null;
  /**
   * Identifica el entreno antes de que exista en el servidor, para que volver a
   * darle a Terminar tras un fallo de red no lo apunte dos veces.
   */
  clientId?: string | null;
  exercises: SessionExerciseInput[];
}
