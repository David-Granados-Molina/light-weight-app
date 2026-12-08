import { InputType } from '../models/exercise.model';
import {
  duracionCorta,
  duracionLarga,
  EjercicioResumible,
  resumenEntrenoTexto,
  resumirEntreno,
} from './resumen-entreno';

type Serie = { weight?: number | null; reps?: number | null; time?: number | null };

function ejercicio(
  name: string,
  sets: Serie[],
  extra: { inputType?: InputType; supersetGroup?: number | null } = {},
): EjercicioResumible {
  return {
    exercise: { name, inputType: extra.inputType ?? 'reps' },
    sets,
    supersetGroup: extra.supersetGroup ?? null,
  };
}

/** Un entreno de lunes a las 19:42, que es la cabecera que esperan las pruebas. */
function entreno(ejercicios: EjercicioResumible[], duracionSec: number | null = 4320) {
  return resumirEntreno({
    ejercicios,
    fechaIso: '2026-12-07',
    comenzadoEn: new Date(2026, 11, 7, 19, 42).toISOString(),
    duracionSec,
  });
}

describe('duracionLarga', () => {
  it('por debajo del minuto cuenta en segundos', () => {
    expect(duracionLarga(45)).toBe('45 s');
  });

  it('entre uno y sesenta minutos no saca la hora', () => {
    expect(duracionLarga(38 * 60)).toBe('38 min');
  });

  it('una hora justa no arrastra "0 min"', () => {
    expect(duracionLarga(3600)).toBe('1 h');
  });

  it('parte en horas y minutos', () => {
    expect(duracionLarga(4320)).toBe('1 h 12 min');
  });

  it('redondea los minutos antes de partir, para no decir "0 h 60 min"', () => {
    expect(duracionLarga(3599)).toBe('1 h');
  });

  it('un tiempo negativo no se escribe en negativo', () => {
    expect(duracionLarga(-5)).toBe('0 s');
  });
});

describe('duracionCorta', () => {
  it('quita los espacios para que quepa en su caja', () => {
    expect(duracionCorta(4320)).toBe('1h 12min');
    expect(duracionCorta(38 * 60)).toBe('38min');
    expect(duracionCorta(3600)).toBe('1h');
    expect(duracionCorta(45)).toBe('45s');
  });
});

describe('resumirEntreno con series en blanco', () => {
  it('no escribe como "0" la serie que nadie tocó', () => {
    const resumen = entreno([
      ejercicio('Press banca', [{ weight: 80, reps: 8 }, { weight: 80, reps: 8 }, {}, {}]),
    ]);

    expect(resumen.ejercicios[0].detalle).toBe('80 kg×8 · 80 kg×8');
    expect(resumen.series).toBe(2);
    expect(resumen.repeticiones).toBe(16);
  });

  it('un ejercicio que se añadió y no se hizo no sale', () => {
    const resumen = entreno([
      ejercicio('Press banca', [{ weight: 80, reps: 8 }]),
      ejercicio('Dominadas', [{}]),
    ]);

    expect(resumen.ejercicios.map((e) => e.nombre)).toEqual(['Press banca']);
    expect(resumen.series).toBe(1);
  });

  it('una superserie a la que le falta la mitad deja de serlo', () => {
    const resumen = entreno([
      ejercicio('Press banca', [{ weight: 80, reps: 8 }], { supersetGroup: 1 }),
      ejercicio('Remo', [{}], { supersetGroup: 1 }),
    ]);

    expect(resumen.superseries).toEqual([]);
  });

  it('un peso de 0 marcado a mano sí cuenta: es peso corporal', () => {
    const resumen = entreno([ejercicio('Fondos', [{ weight: 0, reps: 12 }])]);
    expect(resumen.series).toBe(1);
  });
});

describe('resumirEntreno con el entreno antedatado', () => {
  it('no pone la hora de hoy en un entreno apuntado en otro día', () => {
    const resumen = resumirEntreno({
      ejercicios: [ejercicio('A', [{ reps: 8 }])],
      fechaIso: '2026-12-05',
      comenzadoEn: new Date(2026, 11, 7, 19, 42).toISOString(),
      duracionSec: 600,
    });

    expect(resumen.dia).toBe('Sábado, 5 de diciembre de 2026');
    expect(resumen.hora).toBeNull();
  });
});

describe('resumirEntreno', () => {
  it('cuenta ejercicios, series y repeticiones', () => {
    const resumen = entreno([
      ejercicio('Press banca', [
        { weight: 80, reps: 8 },
        { weight: 80, reps: 8 },
        { weight: 80, reps: 6 },
      ]),
      ejercicio('Remo', [
        { weight: 60, reps: 10 },
        { weight: 60, reps: 10 },
      ]),
    ]);

    expect(resumen.ejercicios.length).toBe(2);
    expect(resumen.series).toBe(5);
    expect(resumen.repeticiones).toBe(42);
  });

  it('escribe cada ejercicio con sus series, como el resto de la app', () => {
    const resumen = entreno([
      ejercicio('Press banca', [
        { weight: 80, reps: 8 },
        { weight: 80, reps: 6 },
      ]),
    ]);

    expect(resumen.ejercicios[0]).toEqual({
      nombre: 'Press banca',
      series: 2,
      detalle: '80 kg×8 · 80 kg×6',
      superserie: null,
    });
  });

  it('un entreno de tiempo no suma repeticiones', () => {
    const resumen = entreno([
      ejercicio('Plancha', [{ time: 60 }, { time: 60 }], { inputType: 'tiempo' }),
    ]);

    expect(resumen.series).toBe(2);
    expect(resumen.repeticiones).toBe(0);
  });

  it('un entreno sin superseries las deja vacías', () => {
    const resumen = entreno([ejercicio('Press banca', [{ reps: 8 }])]);
    expect(resumen.superseries).toEqual([]);
  });

  it('agrupa los que se alternaron y deja fuera a los sueltos', () => {
    const resumen = entreno([
      ejercicio('Press banca', [{ reps: 8 }], { supersetGroup: 1 }),
      ejercicio('Remo', [{ reps: 8 }], { supersetGroup: 1 }),
      ejercicio('Jalón', [{ reps: 10 }]),
    ]);

    expect(resumen.superseries).toEqual([['Press banca', 'Remo']]);
  });

  it('un grupo de tres es una sola superserie de tres', () => {
    const resumen = entreno([
      ejercicio('A', [{ reps: 8 }], { supersetGroup: 2 }),
      ejercicio('B', [{ reps: 8 }], { supersetGroup: 2 }),
      ejercicio('C', [{ reps: 8 }], { supersetGroup: 2 }),
    ]);

    expect(resumen.superseries).toEqual([['A', 'B', 'C']]);
  });

  it('dos tramos separados son dos superseries', () => {
    const resumen = entreno([
      ejercicio('A', [{ reps: 8 }], { supersetGroup: 1 }),
      ejercicio('B', [{ reps: 8 }], { supersetGroup: 1 }),
      ejercicio('C', [{ reps: 8 }]),
      ejercicio('D', [{ reps: 8 }], { supersetGroup: 2 }),
      ejercicio('E', [{ reps: 8 }], { supersetGroup: 2 }),
    ]);

    expect(resumen.superseries).toEqual([
      ['A', 'B'],
      ['D', 'E'],
    ]);
  });

  it('un grupo con un solo ejercicio no es superserie', () => {
    const resumen = entreno([
      ejercicio('A', [{ reps: 8 }], { supersetGroup: 1 }),
      ejercicio('B', [{ reps: 8 }]),
    ]);

    expect(resumen.superseries).toEqual([]);
  });

  it('fecha el entreno con el día entero y la hora de empezar', () => {
    const resumen = entreno([ejercicio('A', [{ reps: 8 }])]);

    expect(resumen.dia).toBe('Lunes, 7 de diciembre de 2026');
    expect(resumen.hora).toBe('19:42');
  });

  it('sin cronómetro ni hora de empezar, no se los inventa', () => {
    const resumen = resumirEntreno({
      ejercicios: [ejercicio('A', [{ reps: 8 }])],
      fechaIso: '2026-12-07',
      comenzadoEn: null,
      duracionSec: null,
    });

    expect(resumen.duracion).toBeNull();
    expect(resumen.hora).toBeNull();
  });
});

describe('resumenEntrenoTexto', () => {
  it('escribe el entreno entero, con superseries y totales', () => {
    const texto = resumenEntrenoTexto(
      entreno([
        ejercicio(
          'Press banca',
          [
            { weight: 80, reps: 8 },
            { weight: 80, reps: 6 },
          ],
          { supersetGroup: 1 },
        ),
        ejercicio('Remo', [{ weight: 60, reps: 10 }], { supersetGroup: 1 }),
      ]),
    );

    expect(texto).toBe(
      [
        '💪 Entreno · Lunes, 7 de diciembre de 2026 · 19:42',
        '⏱ 1 h 12 min',
        '',
        'Press banca: 80 kg×8 · 80 kg×6',
        'Remo: 60 kg×10',
        '',
        'Superseries: Press banca + Remo',
        '',
        '2 ejercicios · 3 series · 24 repeticiones',
        '',
        '— Light Weight',
      ].join('\n'),
    );
  });

  it('sin superseries no deja la línea en blanco de su bloque', () => {
    const texto = resumenEntrenoTexto(entreno([ejercicio('Press banca', [{ reps: 8 }])]));
    expect(texto).not.toContain('Superseries');
  });

  it('un entreno de tiempo no habla de repeticiones', () => {
    const texto = resumenEntrenoTexto(
      entreno([ejercicio('Plancha', [{ time: 60 }], { inputType: 'tiempo' })]),
    );

    expect(texto).toContain('1 ejercicio · 1 serie');
    expect(texto).not.toContain('repetici');
  });

  it('sin cronómetro no escribe la línea del tiempo', () => {
    const texto = resumenEntrenoTexto(entreno([ejercicio('A', [{ reps: 8 }])], null));
    expect(texto).not.toContain('⏱');
  });
});
