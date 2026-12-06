export type Category = 'gym' | 'calistenia';
export type ExerciseType = 'empuje' | 'tiron' | 'pierna' | 'core' | 'cardio';
export type InputType = 'peso' | 'reps' | 'tiempo' | 'emom' | 'min';

export interface Exercise {
  id: string;
  name: string;
  category: Category;
  type: ExerciseType;
  inputType: InputType;
  /** Etiqueta corta heredada ("Pecho/Tríceps"). Los músculos reales van en los arrays. */
  muscleGroup: string | null;
  /* Opcionales a propósito: una API todavía sin migrar no los envía, y la
     interfaz tiene que aguantarlo sin romperse. */
  primaryMuscles?: string[];
  secondaryMuscles?: string[];
  /** Quién lo dio de alta; vacío en los del catálogo base. */
  createdById?: string | null;
  /** Imagen por defecto del catálogo, con su autoría. La ficha personal manda sobre ella. */
  imageUrl?: string | null;
  imageAuthor?: string | null;
  imageLicense?: string | null;
  /** Nombre original en inglés de los importados: el buscador mira los dos. */
  nameEn?: string | null;
  /* Clasificación del catálogo importado, en inglés y en crudo. Se traduce al
     pintarla con las tablas de catalogo-labels.ts. */
  bodyPart?: string | null;
  equipment?: string | null;
  target?: string | null;
  /** Cómo se hace, en español y en pasos. */
  instructions?: string | null;
  /** Si este usuario lo tiene marcado. */
  favorito?: boolean;
  createdAt: string;
}

/** Una página del catálogo. El servidor la devuelve cuando se le pide `limit`. */
export interface PaginaEjercicios {
  items: Exercise[];
  total: number;
  offset: number;
  limit: number;
}

/** Los valores que de verdad hay en el catálogo, para los chips del buscador. */
export interface FiltrosCatalogo {
  bodyParts: { valor: string; total: number }[];
  equipment: { valor: string; total: number }[];
}

/** Lo que se le puede pedir al catálogo. Todo opcional. */
export interface BusquedaEjercicios {
  q?: string;
  category?: Category;
  type?: ExerciseType;
  bodyPart?: string;
  equipment?: string;
  soloFavoritos?: boolean;
  soloMios?: boolean;
  limit?: number;
  offset?: number;
}

export interface ExerciseInput {
  name: string;
  category: Category;
  type: ExerciseType;
  inputType: InputType;
  muscleGroup?: string | null;
  primaryMuscles?: string[];
  secondaryMuscles?: string[];
  imageUrl?: string | null;
  imageAuthor?: string | null;
  imageLicense?: string | null;
}

export type Difficulty = 'iniciacion' | 'intermedio' | 'avanzado';

/** Lo que cada usuario apunta sobre un ejercicio del catálogo compartido. */
export interface ExerciseProfile {
  id: string;
  exerciseId: string;
  /** Imagen subida, como data URL ya reducida en el navegador. */
  imageData: string | null;
  /** Imagen del catálogo libre: se guarda el enlace, no una copia. */
  imageUrl: string | null;
  /** Autoría de esa imagen: las de wger son CC-BY-SA y hay que citarla. */
  imageAuthor: string | null;
  imageLicense: string | null;
  videoUrl: string | null;
  description: string | null;
  tips: string | null;
  equipment: string | null;
  difficulty: Difficulty | null;
}

export type ExerciseProfileInput = Omit<ExerciseProfile, 'id' | 'exerciseId'>;

/** Candidato del catálogo libre de wger, con su autoría. */
export interface FreeExerciseImage {
  id: string;
  name: string;
  nameEn: string | null;
  image: string;
  thumbnail: string;
  author: string | null;
  license: string;
}
