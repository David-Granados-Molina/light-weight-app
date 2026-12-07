import {
  listarEnLinea,
  marcaDe,
  normalizarSuperseries,
  separarDelSiguiente,
  tramoDe,
  unirConElSiguiente,
  vanJuntos,
} from './superseries';

/** Una lista de ejercicios reducida a lo único que mira el módulo. */
function lista(...grupos: (number | null)[]) {
  return grupos.map((supersetGroup, i) => ({ nombre: `e${i}`, supersetGroup }));
}

function grupos(filas: readonly { supersetGroup?: number | null }[]) {
  return filas.map((f) => f.supersetGroup ?? null);
}

describe('normalizarSuperseries', () => {
  it('deja en paz los ejercicios sueltos', () => {
    expect(grupos(normalizarSuperseries(lista(null, null, null)))).toEqual([null, null, null]);
  });

  it('deshace un grupo que se ha quedado con un solo ejercicio', () => {
    expect(grupos(normalizarSuperseries(lista(null, 7, null)))).toEqual([null, null, null]);
  });

  it('renumera desde 1 sin tocar quién va con quién', () => {
    expect(grupos(normalizarSuperseries(lista(9, 9, null, 4, 4, 4)))).toEqual([
      1,
      1,
      null,
      2,
      2,
      2,
    ]);
  });

  it('separa dos tramos que comparten número pero no son seguidos', () => {
    expect(grupos(normalizarSuperseries(lista(3, 3, null, 3, 3)))).toEqual([1, 1, null, 2, 2]);
  });

  it('suelta al que se queda descolgado en medio de los suyos', () => {
    // Lo que deja arrastrar un ejercicio entre una pareja: el 2 ya no alterna
    // con nadie, y los otros dos tampoco están seguidos.
    expect(grupos(normalizarSuperseries(lista(5, null, 5)))).toEqual([null, null, null]);
  });

  it('devuelve la misma fila cuando no hay nada que cambiar', () => {
    const original = lista(1, 1, null);
    const salida = normalizarSuperseries(original);
    expect(salida[0]).toBe(original[0]);
    expect(salida[2]).toBe(original[2]);
  });

  it('entiende el ejercicio sin el campo como uno suelto', () => {
    const filas = [{ supersetGroup: 1 }, {}, { supersetGroup: 1 }];
    expect(grupos(normalizarSuperseries(filas))).toEqual([null, null, null]);
  });
});

describe('tramoDe', () => {
  it('devuelve solo el suyo cuando el ejercicio va suelto', () => {
    expect(tramoDe(lista(null, 1, 1), 0)).toEqual([0]);
  });

  it('devuelve la pareja entera desde cualquiera de los dos', () => {
    const filas = lista(null, 2, 2);
    expect(tramoDe(filas, 1)).toEqual([1, 2]);
    expect(tramoDe(filas, 2)).toEqual([1, 2]);
  });

  it('devuelve la tri-serie entera desde el de en medio, en orden', () => {
    expect(tramoDe(lista(3, 3, 3, null), 1)).toEqual([0, 1, 2]);
  });

  it('no se sale del tramo cuando el número se repite más abajo', () => {
    expect(tramoDe(lista(1, 1, null, 1, 1), 3)).toEqual([3, 4]);
  });
});

describe('vanJuntos', () => {
  it('es verdad solo mirando hacia abajo', () => {
    const filas = lista(1, 1, null);
    expect(vanJuntos(filas, 0)).toBe(true);
    expect(vanJuntos(filas, 1)).toBe(false);
  });

  it('no se cree junto al último de la lista', () => {
    expect(vanJuntos(lista(null, 1, 1), 2)).toBe(false);
  });
});

describe('unirConElSiguiente', () => {
  it('hace una pareja con dos sueltos', () => {
    expect(grupos(unirConElSiguiente(lista(null, null, null), 0))).toEqual([1, 1, null]);
  });

  it('mete al de abajo en la superserie que ya existe arriba', () => {
    expect(grupos(unirConElSiguiente(lista(1, 1, null), 1))).toEqual([1, 1, 1]);
  });

  it('se trae a todos los del de abajo, no solo a la mitad', () => {
    expect(grupos(unirConElSiguiente(lista(null, 1, 1), 0))).toEqual([1, 1, 1]);
  });

  it('junta dos superseries en una sola', () => {
    expect(grupos(unirConElSiguiente(lista(1, 1, 2, 2), 1))).toEqual([1, 1, 1, 1]);
  });

  it('no hace nada con el último de la lista', () => {
    expect(grupos(unirConElSiguiente(lista(null, null), 1))).toEqual([null, null]);
  });
});

describe('separarDelSiguiente', () => {
  it('deshace la pareja entera', () => {
    expect(grupos(separarDelSiguiente(lista(1, 1, null), 0))).toEqual([null, null, null]);
  });

  it('partir una tri-serie por el medio deja una pareja', () => {
    expect(grupos(separarDelSiguiente(lista(1, 1, 1), 0))).toEqual([null, 1, 1]);
    expect(grupos(separarDelSiguiente(lista(1, 1, 1), 1))).toEqual([1, 1, null]);
  });

  it('no toca a los de otros tramos', () => {
    expect(grupos(separarDelSiguiente(lista(1, 1, null, 2, 2), 0))).toEqual([
      null,
      null,
      null,
      1,
      1,
    ]);
  });

  it('no hace nada si el ejercicio no está en superserie', () => {
    expect(grupos(separarDelSiguiente(lista(null, 1, 1), 0))).toEqual([null, 1, 1]);
  });
});

describe('marcaDe', () => {
  it('no marca al que va suelto', () => {
    expect(marcaDe(lista(null, 1, 1), 0)).toBeNull();
  });

  it('dice quién abre y quién cierra la pareja', () => {
    const filas = lista(1, 1);
    expect(marcaDe(filas, 0)).toEqual({ inicio: true, fin: false });
    expect(marcaDe(filas, 1)).toEqual({ inicio: false, fin: true });
  });

  it('el de en medio de una tri-serie no abre ni cierra', () => {
    expect(marcaDe(lista(1, 1, 1), 1)).toEqual({ inicio: false, fin: false });
  });

  it('cada tramo abre y cierra por su cuenta aunque compartan número', () => {
    const filas = lista(1, 1, null, 1, 1);
    expect(marcaDe(filas, 1)).toEqual({ inicio: false, fin: true });
    expect(marcaDe(filas, 3)).toEqual({ inicio: true, fin: false });
  });
});

describe('listarEnLinea', () => {
  const nombre = (f: { nombre: string }) => f.nombre;

  it('separa con puntos los ejercicios sueltos', () => {
    expect(listarEnLinea(lista(null, null), nombre)).toBe('e0 · e1');
  });

  it('pega con «+» los de una superserie', () => {
    expect(listarEnLinea(lista(null, 1, 1, null), nombre)).toBe('e0 · e1 + e2 · e3');
  });

  it('mantiene juntos los tres de una tri-serie', () => {
    expect(listarEnLinea(lista(1, 1, 1), nombre)).toBe('e0 + e1 + e2');
  });

  it('no junta dos tramos que comparten número sin ser seguidos', () => {
    expect(listarEnLinea(lista(1, 1, null, 1, 1), nombre)).toBe('e0 + e1 · e2 · e3 + e4');
  });

  it('con la lista vacía no inventa nada', () => {
    expect(listarEnLinea([], nombre)).toBe('');
  });
});
