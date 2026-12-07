/*
 * Las superseries, para la rutina que se monta y para el entreno que se hace.
 *
 * Una superserie es un tramo seguido de ejercicios que comparten número. No hay
 * tabla aparte ni identificadores propios: así borrar o reordenar nunca deja
 * nada colgando, y lo que queda mal se arregla volviendo a normalizar.
 */

/** Lo mínimo que hace falta para saber qué va con qué. */
export interface ConSuperserie {
  supersetGroup?: number | null;
}

/** El grupo de una fila, con `null` para la que no está en ninguno. */
function grupo(fila: ConSuperserie | undefined): number | null {
  return fila?.supersetGroup ?? null;
}

/**
 * Deja las superseries en su sitio después de mover o borrar.
 *
 * Dos reglas: una superserie es un tramo seguido, así que quien se separa de
 * los suyos deja de estar en ella —alternar con uno que está tres filas más
 * abajo no es nada—; y un grupo con un solo ejercicio tampoco es una
 * superserie, así que se deshace.
 *
 * De paso renumera desde 1, para que dos tramos que acabaron con el mismo
 * número no se dibujen como si fueran uno.
 */
export function normalizarSuperseries<T extends ConSuperserie>(filas: readonly T[]): T[] {
  const grupos: (number | null)[] = filas.map(() => null);
  let siguiente = 1;
  let i = 0;

  while (i < filas.length) {
    const suyo = grupo(filas[i]);
    if (suyo === null) {
      i++;
      continue;
    }

    let fin = i;
    while (fin + 1 < filas.length && grupo(filas[fin + 1]) === suyo) fin++;
    if (fin > i) {
      const id = siguiente++;
      for (let j = i; j <= fin; j++) grupos[j] = id;
    }
    i = fin + 1;
  }

  return filas.map((fila, j) =>
    grupo(fila) === grupos[j] ? fila : { ...fila, supersetGroup: grupos[j] },
  );
}

/** Un número que no usa ningún grupo todavía. */
export function nuevoGrupo(filas: readonly ConSuperserie[]): number {
  return Math.max(0, ...filas.map((fila) => grupo(fila) ?? 0)) + 1;
}

/**
 * Los índices del tramo al que pertenece un ejercicio, en el orden en que se
 * hacen. Uno suelto devuelve solo el suyo, para que quien lo use no tenga que
 * preguntar antes si hay superserie o no.
 */
export function tramoDe(filas: readonly (ConSuperserie | undefined)[], indice: number): number[] {
  const suyo = grupo(filas[indice]);
  if (suyo === null) return [indice];

  let desde = indice;
  while (desde > 0 && grupo(filas[desde - 1]) === suyo) desde--;

  const indices: number[] = [];
  for (let i = desde; i < filas.length && grupo(filas[i]) === suyo; i++) indices.push(i);
  return indices;
}

/** Este ejercicio y el de debajo comparten superserie. */
export function vanJuntos(filas: readonly (ConSuperserie | undefined)[], indice: number): boolean {
  const suyo = grupo(filas[indice]);
  return suyo !== null && grupo(filas[indice + 1]) === suyo;
}

/** Une un ejercicio con el de debajo. Si el de abajo ya iba con otros, se vienen todos. */
export function unirConElSiguiente<T extends ConSuperserie>(
  filas: readonly T[],
  indice: number,
): T[] {
  if (indice < 0 || indice + 1 >= filas.length) return [...filas];

  const copia = [...filas];
  const deArriba = grupo(copia[indice]);
  const deAbajo = grupo(copia[indice + 1]);
  // Si el de abajo ya arrastraba a los suyos, se vienen todos: unir dos
  // superseries hace una sola, no deja a la mitad fuera.
  const destino = deArriba ?? deAbajo ?? nuevoGrupo(copia);

  for (let i = 0; i < copia.length; i++) {
    if (i === indice || i === indice + 1 || (deAbajo !== null && grupo(copia[i]) === deAbajo)) {
      copia[i] = { ...copia[i], supersetGroup: destino };
    }
  }
  return normalizarSuperseries(copia);
}

/**
 * Corta por debajo de un ejercicio. Lo de abajo sigue junto por su cuenta:
 * partir una tri-serie por el medio deja una pareja, no tres sueltos.
 */
export function separarDelSiguiente<T extends ConSuperserie>(
  filas: readonly T[],
  indice: number,
): T[] {
  const suyo = grupo(filas[indice]);
  if (suyo === null) return [...filas];

  const cola = nuevoGrupo(filas);
  const copia = [...filas];
  for (let i = indice + 1; i < copia.length && grupo(copia[i]) === suyo; i++) {
    copia[i] = { ...copia[i], supersetGroup: cola };
  }
  return normalizarSuperseries(copia);
}

/** Dónde cae un ejercicio dentro de su superserie, o `null` si va suelto. */
export interface MarcaSuperserie {
  /** Es el primero del tramo. */
  inicio: boolean;
  /** Es el último del tramo. */
  fin: boolean;
}

/**
 * Lo que necesita una lista para dibujar la superserie como un bloque: quien
 * no está en ninguna no lleva marca, y los de dentro saben si abren o cierran,
 * que es lo que decide dónde empieza y acaba el corchete.
 */
export function marcaDe(
  filas: readonly (ConSuperserie | undefined)[],
  indice: number,
): MarcaSuperserie | null {
  const tramo = tramoDe(filas, indice);
  if (tramo.length < 2) return null;
  return { inicio: tramo[0] === indice, fin: tramo[tramo.length - 1] === indice };
}

/**
 * La lista de ejercicios en una línea, con los de una superserie pegados con
 * «+». Es la única pista que cabe en una fila cerrada, y se entiende sin
 * leyenda: «Peso muerto + Remo · Jalón».
 */
export function listarEnLinea<T extends ConSuperserie>(
  filas: readonly T[],
  nombre: (fila: T) => string,
): string {
  const partes: string[] = [];
  let i = 0;
  while (i < filas.length) {
    const tramo = tramoDe(filas, i);
    partes.push(tramo.map((j) => nombre(filas[j])).join(' + '));
    i = tramo[tramo.length - 1] + 1;
  }
  return partes.join(' · ');
}
