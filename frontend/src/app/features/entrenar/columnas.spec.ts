import { columnasDe, formatearValor, planDe, reloj, valorDe } from './columnas';

const MODOS = ['peso', 'reps', 'tiempo', 'emom', 'min'] as const;

describe('columnasDe', () => {
  it('en peso pide peso y reps', () => {
    expect(columnasDe('peso')).toEqual([
      { campo: 'weight', etiqueta: 'Peso (kg)', paso: 2.5, decimales: 1, max: 500 },
      { campo: 'reps', etiqueta: 'Reps', paso: 1, decimales: 0, max: 200 },
    ]);
  });

  it('en reps la columna de peso se llama Extra, porque es calistenia', () => {
    const [peso, reps] = columnasDe('reps');

    expect(peso.campo).toBe('weight');
    expect(peso.etiqueta).toBe('Extra (kg)');
    expect(peso.etiqueta).not.toContain('Peso');
    expect(peso.paso).toBe(1.25);
    expect(reps).toEqual({ campo: 'reps', etiqueta: 'Reps', paso: 1, decimales: 0, max: 200 });
  });

  it('en tiempo pide peso y segundos', () => {
    expect(columnasDe('tiempo')).toEqual([
      { campo: 'weight', etiqueta: 'Peso (kg)', paso: 1.25, decimales: 2, max: 500 },
      { campo: 'time', etiqueta: 'Segundos', paso: 5, decimales: 0, max: 7200 },
    ]);
  });

  it('en emom pide minutos y reps', () => {
    expect(columnasDe('emom')).toEqual([
      { campo: 'time', etiqueta: 'Minutos', paso: 1, decimales: 0, max: 180 },
      { campo: 'reps', etiqueta: 'Reps', paso: 1, decimales: 0, max: 200 },
    ]);
  });

  it('en min pide solo minutos, de cinco en cinco', () => {
    expect(columnasDe('min')).toEqual([
      { campo: 'time', etiqueta: 'Minutos', paso: 5, decimales: 0, max: 600 },
    ]);
  });

  it('el rótulo lleva la unidad cuando el nombre de la columna no la dice', () => {
    for (const modo of MODOS) {
      for (const columna of columnasDe(modo)) {
        if (columna.campo === 'weight') expect(columna.etiqueta).toContain('(kg)');
        else expect(columna.etiqueta).not.toContain('(');
      }
    }
  });

  it('todas las columnas tienen tope, que es lo que atenúa el "+" de la rueda', () => {
    for (const modo of MODOS) {
      for (const columna of columnasDe(modo)) {
        expect(columna.max).toBeGreaterThan(0);
      }
    }
  });

  it('el tope deja margen de sobra sobre lo que alguien levanta de verdad', () => {
    const [peso] = columnasDe('peso');
    expect(peso.max).toBeGreaterThanOrEqual(300);
  });
});

describe('planDe', () => {
  it('no pone rango cuando no lo hay', () => {
    expect(planDe(3, 12)).toBe('3 × 12');
    expect(planDe(3, 12, null)).toBe('3 × 12');
  });

  it('no pone rango cuando mínimo y máximo coinciden', () => {
    expect(planDe(4, 6, 6)).toBe('4 × 6');
  });

  it('pone el rango cuando mínimo y máximo difieren', () => {
    expect(planDe(3, 10, 12)).toBe('3 × 10–12');
  });
});

describe('reloj', () => {
  it('escribe mm:ss', () => {
    expect(reloj(0)).toBe('0:00');
    expect(reloj(65)).toBe('1:05');
    expect(reloj(3600)).toBe('60:00');
  });

  it('descarta los decimales', () => {
    expect(reloj(65.9)).toBe('1:05');
  });

  it('no saca un reloj absurdo con un negativo', () => {
    expect(reloj(-5)).toBe('0:00');
  });
});

describe('formatearValor', () => {
  it('escribe el cero', () => {
    expect(formatearValor(0, 2)).toBe('0');
  });

  it('no añade ceros decimales de adorno', () => {
    expect(formatearValor(7, 2)).toBe('7');
    expect(formatearValor(12, 0)).toBe('12');
  });

  it('usa la coma española con un decimal', () => {
    expect(formatearValor(202.5, 1)).toBe('202,5');
  });

  it('usa la coma española con dos decimales', () => {
    expect(formatearValor(1.25, 2)).toBe('1,25');
  });

  it('recorta a los decimales que se piden', () => {
    expect(formatearValor(1.5, 0)).not.toContain(',');
  });
});

describe('valorDe', () => {
  it('devuelve el valor de la serie', () => {
    expect(valorDe({ weight: 60, reps: 8 }, 'weight')).toBe(60);
  });

  it('devuelve cero cuando el campo no está puesto', () => {
    expect(valorDe({ reps: 8 }, 'weight')).toBe(0);
    expect(valorDe({}, 'time')).toBe(0);
  });
});
