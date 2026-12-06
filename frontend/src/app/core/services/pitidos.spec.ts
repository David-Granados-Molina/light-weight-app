import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Pitidos } from './pitidos';

/** Un tono pedido al contexto, con lo que se le dijo que hiciera. */
class TonoFalso {
  type = '';
  readonly frequency = { value: 0 };
  arrancadoEn: number | null = null;
  paradoEn: number | null = null;

  connect(destino: unknown): unknown {
    return destino;
  }

  start(cuando: number): void {
    this.arrancadoEn = cuando;
  }

  stop(cuando: number): void {
    this.paradoEn = cuando;
  }
}

/**
 * Un AudioContext de mentira: apunta los tonos que se le piden y en qué estado
 * estaba al pedírselos, que es lo único que hace falta mirar aquí.
 */
class ContextoFalso {
  static creados = 0;

  state: 'suspended' | 'running' | 'closed' = 'running';
  currentTime = 0;
  readonly destination = {};
  readonly tonos: TonoFalso[] = [];
  reanudado = 0;

  constructor() {
    ContextoFalso.creados++;
  }

  resume(): Promise<void> {
    this.reanudado++;
    this.state = 'running';
    return Promise.resolve();
  }

  createOscillator(): TonoFalso {
    const tono = new TonoFalso();
    this.tonos.push(tono);
    return tono;
  }

  createGain() {
    return {
      gain: {
        setValueAtTime: () => undefined,
        linearRampToValueAtTime: () => undefined,
      },
      connect: (destino: unknown) => destino,
    };
  }
}

describe('Pitidos', () => {
  let original: unknown;
  let pitidos: Pitidos;

  beforeEach(() => {
    original = (window as unknown as Record<string, unknown>)['AudioContext'];
    ContextoFalso.creados = 0;
    (window as unknown as Record<string, unknown>)['AudioContext'] = ContextoFalso;
    TestBed.resetTestingModule();
    pitidos = TestBed.inject(Pitidos);
  });

  afterEach(() => {
    (window as unknown as Record<string, unknown>)['AudioContext'] = original;
    vi.restoreAllMocks();
  });

  /** Lo que el servicio tiene montado dentro, para mirarle los tonos. */
  function contexto(): ContextoFalso {
    return (pitidos as unknown as { contexto: ContextoFalso }).contexto;
  }

  /*
   * El fallo que esto caza: si alguien llama a los pitidos desde el reloj y no
   * desde el gesto que arranca el descanso, el navegador crea el contexto
   * fuera de un gesto y lo deja mudo para el resto de la sesión.
   */
  it('no toca el audio hasta que un gesto lo prepara', () => {
    pitidos.cuentaAtras();
    pitidos.final();

    expect(ContextoFalso.creados).toBe(0);
  });

  it('el primer gesto crea el contexto y los siguientes lo reutilizan', () => {
    pitidos.preparar();
    pitidos.preparar();

    expect(ContextoFalso.creados).toBe(1);
  });

  it('despierta el contexto que el navegador dejó dormido', () => {
    pitidos.preparar();
    const ctx = contexto();
    ctx.state = 'suspended';

    pitidos.preparar();

    expect(ctx.reanudado).toBe(1);
    expect(ctx.state).toBe('running');
  });

  it('la cuenta atrás suena más grave que el final', () => {
    pitidos.preparar();
    pitidos.cuentaAtras();
    pitidos.final();

    const [cuenta, final] = contexto().tonos;
    expect(cuenta.frequency.value).toBeLessThan(final.frequency.value);
  });

  it('el final dura más que un pitido de la cuenta atrás', () => {
    pitidos.preparar();
    pitidos.cuentaAtras();
    pitidos.final();

    const [cuenta, final] = contexto().tonos;
    expect(final.paradoEn!).toBeGreaterThan(cuenta.paradoEn!);
  });

  it('calla mientras el contexto siga dormido', () => {
    pitidos.preparar();
    contexto().state = 'suspended';

    pitidos.cuentaAtras();

    expect(contexto().tonos).toHaveLength(0);
  });

  /* Un navegador sin Web Audio no puede tirar abajo el descanso entero. */
  it('aguanta un navegador sin audio', () => {
    delete (window as unknown as Record<string, unknown>)['AudioContext'];
    TestBed.resetTestingModule();
    const sinAudio = TestBed.inject(Pitidos);

    expect(() => {
      sinAudio.preparar();
      sinAudio.cuentaAtras();
      sinAudio.final();
    }).not.toThrow();
  });
});
