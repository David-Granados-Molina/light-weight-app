import { describe, expect, it } from 'vitest';
import { aRegiones, clasificar, ETIQUETA } from './musculos';
import { VISTAS_MUJER } from './siluetas-mujer';
import { Region, Vista, VISTAS_HOMBRE } from './siluetas';

const CUERPOS: [string, readonly Vista[]][] = [
  ['hombre', VISTAS_HOMBRE],
  ['mujer', VISTAS_MUJER],
];

/** Para escribir `expect(…).toEqual(['pectorales'])` sin pelearse con el Set. */
function regiones(...nombres: (string | null | undefined)[]): Region[] {
  return [...aRegiones(nombres)].sort();
}

describe('aRegiones', () => {
  it('entiende el catálogo en inglés', () => {
    expect(regiones('pectorals')).toEqual(['pectorales']);
    expect(regiones('hamstrings')).toEqual(['isquiotibiales']);
  });

  /*
   * El fallo que esto caza: las fichas propias de la galería guardan el músculo
   * en español, y con la tabla solo en inglés la silueta salía en blanco justo
   * en los ejercicios que uno se había montado.
   */
  it('entiende el mismo músculo escrito en español', () => {
    expect(regiones('Trapecio')).toEqual(['trapecios']);
    expect(regiones('Bíceps')).toEqual(['biceps']);
    expect(regiones('Cuádriceps')).toEqual(['cuadriceps']);
  });

  it('entiende lo que se teclea y no está en el catálogo', () => {
    expect(regiones('Core')).toEqual(['abdominales']);
    expect(regiones('Espalda baja')).toEqual(['lumbares']);
    expect(regiones('lower back')).toEqual(['lumbares']);
  });

  /* La silueta no trae una forma propia para los dorsales. */
  it('manda los dorsales a la espalda alta', () => {
    expect(regiones('lats')).toEqual(['espalda-alta']);
    expect(regiones('Dorsal')).toEqual(['espalda-alta']);
  });

  it('da igual cómo venga escrito de mayúsculas o con espacios', () => {
    expect(regiones('  TRAPECIO ')).toEqual(['trapecios']);
  });

  it('un nombre puede encender dos regiones', () => {
    expect(regiones('upper arms')).toEqual(['biceps', 'triceps']);
  });

  it('no repite una región que llegue dos veces escrita distinto', () => {
    expect(regiones('abs', 'Abdominales', 'Core')).toEqual(['abdominales']);
  });

  it('lo que no conoce y lo vacío no encienden nada', () => {
    expect(regiones('tentáculos', null, undefined, '  ')).toEqual([]);
  });
});

describe.each(CUERPOS)('las etiquetas y la silueta de %s', (_sexo, vistas) => {
  /*
   * Si una región de la silueta se queda sin etiqueta, la lista de músculos de
   * la sesión enseñaría "undefined" en una barra.
   */
  it('toda región dibujada tiene nombre', () => {
    const dibujadas = new Set(
      vistas.flatMap((vista) => vista.formas.map((forma) => forma.region)).filter(
        (region): region is Region => region !== null,
      ),
    );

    for (const region of dibujadas) expect(ETIQUETA[region]).toBeTruthy();
    expect(dibujadas.size).toBe(Object.keys(ETIQUETA).length);
  });

  /* Y al revés: una etiqueta sin forma sería una fila que la silueta ignora. */
  it('todo nombre se puede dibujar', () => {
    const dibujadas = new Set(vistas.flatMap((vista) => vista.formas.map((forma) => forma.region)));

    for (const region of Object.keys(ETIQUETA)) expect(dibujadas.has(region as Region)).toBe(true);
  });

  it('cada nombre se resuelve a su propia región', () => {
    for (const [region, etiqueta] of Object.entries(ETIQUETA)) {
      expect(regiones(etiqueta)).toContain(region);
    }
  });
});

describe('el vocabulario de músculos', () => {
  it('entiende "Femoral", que es como se llama al isquiotibial en el gimnasio', () => {
    expect([...aRegiones(['Femoral'])]).toEqual(['isquiotibiales']);
  });

  it('da igual la tilde y el singular', () => {
    expect([...aRegiones(['Gluteo'])]).toEqual(['gluteos']);
    expect([...aRegiones(['Glúteo'])]).toEqual(['gluteos']);
    expect([...aRegiones(['Glúteos'])]).toEqual(['gluteos']);
    expect([...aRegiones(['GEMELO'])]).toEqual(['gemelos']);
  });

  it('coloca el peso muerto entero', () => {
    const { regiones, sinMapear } = clasificar(['Espalda baja', 'Femoral', 'Glúteo']);

    expect([...regiones].sort()).toEqual(['gluteos', 'isquiotibiales', 'lumbares']);
    expect(sinMapear).toEqual([]);
  });

  it('lo que no sabe colocar lo devuelve en vez de tragárselo', () => {
    const { regiones, sinMapear } = clasificar(['Pecho', 'Músculo inventado']);

    expect([...regiones]).toEqual(['pectorales']);
    expect(sinMapear).toEqual(['Músculo inventado']);
  });
});
