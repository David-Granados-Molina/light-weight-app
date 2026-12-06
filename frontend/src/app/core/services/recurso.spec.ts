import { describe, expect, it } from 'vitest';
import { Subject, firstValueFrom, lastValueFrom, of, toArray } from 'rxjs';
import { Recurso, olvidarTodo } from './recurso';

describe('Recurso', () => {
  it('la primera vez pregunta al servidor', async () => {
    let veces = 0;
    const recurso = new Recurso(() => {
      veces++;
      return of('uno');
    });

    expect(await firstValueFrom(recurso.observar())).toBe('uno');
    expect(veces).toBe(1);
  });

  it('la segunda vez no vuelve a preguntar', async () => {
    let veces = 0;
    const recurso = new Recurso(() => {
      veces++;
      return of(veces);
    });

    await firstValueFrom(recurso.observar());
    expect(await firstValueFrom(recurso.observar())).toBe(1);
    expect(veces).toBe(1);
  });

  it('dos pantallas a la vez comparten una sola petición', async () => {
    let veces = 0;
    const fuente = new Subject<string>();
    const recurso = new Recurso(() => {
      veces++;
      return fuente;
    });

    const a = firstValueFrom(recurso.observar());
    const b = firstValueFrom(recurso.observar());
    fuente.next('uno');
    fuente.complete();

    expect([await a, await b]).toEqual(['uno', 'uno']);
    expect(veces).toBe(1);
  });

  it('invalidado, enseña lo viejo y luego lo nuevo', async () => {
    let veces = 0;
    const recurso = new Recurso(() => of(`v${++veces}`));

    await firstValueFrom(recurso.observar());
    recurso.invalidar();

    expect(await lastValueFrom(recurso.observar().pipe(toArray()))).toEqual(['v1', 'v2']);
  });

  it('olvidado, vuelve a empezar de cero', async () => {
    let veces = 0;
    const recurso = new Recurso(() => of(`v${++veces}`));

    await firstValueFrom(recurso.observar());
    olvidarTodo();

    expect(recurso.valor()).toBeNull();
    expect(await lastValueFrom(recurso.observar().pipe(toArray()))).toEqual(['v2']);
  });

  it('si la petición falla, la siguiente lo vuelve a intentar', async () => {
    let veces = 0;
    const recurso = new Recurso<string>(() => {
      veces++;
      return veces === 1 ? new Subject<string>().pipe() : of('bien');
    });

    const primera = new Promise<string>((resolve, reject) => {
      recurso.observar().subscribe({ next: resolve, error: reject });
    });
    void primera.catch(() => undefined);

    recurso.invalidar();
    expect(await firstValueFrom(recurso.observar())).toBe('bien');
  });
});
