import { effectiveInputType, formatSet, formatSets } from './format';

describe('formatSet', () => {
  it('en peso escribe los kilos con espacio y las reps', () => {
    expect(formatSet({ weight: 20, reps: 8 }, 'peso')).toBe('20 kg×8');
  });

  it('en peso escribe los decimales con coma', () => {
    expect(formatSet({ weight: 202.5, reps: 3 }, 'peso')).toBe('202,5 kg×3');
  });

  it('en reps sin extra escribe solo las reps', () => {
    expect(formatSet({ reps: 12 }, 'reps')).toBe('12');
  });

  it('en reps con extra lo antepone', () => {
    expect(formatSet({ weight: 10, reps: 6 }, 'reps')).toBe('10 kg×6');
  });

  it('en tiempo escribe los segundos', () => {
    expect(formatSet({ time: 45 }, 'tiempo')).toBe('45s');
  });

  it('en tiempo con peso lo antepone con coma', () => {
    expect(formatSet({ weight: 12.5, time: 30 }, 'tiempo')).toBe('12,5 kg×30s');
  });

  it('en emom escribe minutos y reps', () => {
    expect(formatSet({ time: 8, reps: 4 }, 'emom')).toBe("8' · 4 reps");
  });

  it('en min escribe los minutos', () => {
    expect(formatSet({ time: 30 }, 'min')).toBe('30min');
  });

  it('en min pasa a horas cuando llega a 60', () => {
    expect(formatSet({ time: 60 }, 'min')).toBe('1h');
    expect(formatSet({ time: 90 }, 'min')).toBe('1h 30min');
  });

  it('una serie sin peso no saca 0 kg', () => {
    expect(formatSet({ weight: 0, reps: 10 }, 'peso')).toBe('10');
    expect(formatSet({ weight: null, reps: 10 }, 'peso')).toBe('10');
    expect(formatSet({ reps: 10 })).not.toContain('kg');
  });
});

describe('formatSets', () => {
  it('une las series con un punto medio', () => {
    expect(formatSets([{ weight: 20, reps: 8 }, { weight: 18, reps: 6 }], 'peso')).toBe('20 kg×8 · 18 kg×6');
  });

  it('en emom con varios bloques antepone el total', () => {
    expect(
      formatSets(
        [
          { time: 8, reps: 4 },
          { time: 4, reps: 3 },
        ],
        'emom',
      ),
    ).toBe("12' TOTAL: 8' · 4 reps - 4' · 3 reps");
  });
});

describe('effectiveInputType', () => {
  it('gana el modo puntual de la sesión sobre el del catálogo', () => {
    expect(effectiveInputType({ inputTypeOverride: 'emom', exercise: { inputType: 'peso' } })).toBe('emom');
  });

  it('sin modo puntual vale el del catálogo', () => {
    expect(effectiveInputType({ inputTypeOverride: null, exercise: { inputType: 'peso' } })).toBe('peso');
    expect(effectiveInputType({ exercise: { inputType: 'reps' } })).toBe('reps');
  });
});
