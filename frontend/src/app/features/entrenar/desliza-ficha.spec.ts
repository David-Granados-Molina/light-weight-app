import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { DeslizaFicha, Rumbo } from './desliza-ficha';
import { Deslizable } from './deslizable';

@Component({
  imports: [DeslizaFicha, Deslizable],
  template: `
    <div
      class="ficha-pila"
      appDeslizaFicha
      [hayAnterior]="hayAnterior()"
      [haySiguiente]="haySiguiente()"
      (pideVecina)="pedida.set($event)"
      (aAnterior)="idos.push('anterior')"
      (aSiguiente)="idos.push('siguiente')"
    >
      <article class="ficha">
        <button type="button" class="boton" (click)="tocado = tocado + 1">Tocar</button>
        <input class="campo" />
        <div class="serie" appDeslizable (haciaIzquierda)="noop()" (haciaDerecha)="noop()">
          <span class="dentro-serie">8</span>
        </div>
      </article>

      @if (pedida(); as rumbo) {
        <article
          class="ficha ficha-vecina"
          [class.es-siguiente]="rumbo === 1"
          [class.es-anterior]="rumbo === -1"
        ></article>
      }
    </div>
  `,
})
class Anfitrion {
  readonly hayAnterior = signal(true);
  readonly haySiguiente = signal(true);
  readonly pedida = signal<Rumbo | null>(null);
  readonly idos: string[] = [];
  tocado = 0;
  noop(): void {}
}

describe('DeslizaFicha', () => {
  let fixture: ComponentFixture<Anfitrion>;
  let host: Anfitrion;

  beforeEach(() => {
    vi.useFakeTimers();
    fixture = TestBed.createComponent(Anfitrion);
    host = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function el(selector: string): HTMLElement {
    return (fixture.nativeElement as HTMLElement).querySelector(selector)!;
  }

  function ficha(): HTMLElement {
    return el('.ficha:not(.ficha-vecina)');
  }

  function pila(): HTMLElement {
    return el('.ficha-pila');
  }

  const base = { pointerId: 1, bubbles: true, cancelable: true };

  /** Lleva el dedo hasta `dx` sin levantarlo, pasando por el punto que decide. */
  function arrastrar(dx: number, dy = 0, desde = '.boton', pointerType = 'touch'): void {
    const opciones = { ...base, pointerType };

    el(desde).dispatchEvent(
      new PointerEvent('pointerdown', { ...opciones, clientX: 0, clientY: 0 }),
    );
    // En dos tramos: el primero es el que decide si el gesto es horizontal.
    for (const parte of [0.5, 1]) {
      pila().dispatchEvent(
        new PointerEvent('pointermove', {
          ...opciones,
          clientX: dx * parte,
          clientY: dy * parte,
        }),
      );
    }
    fixture.detectChanges();
  }

  /** Un gesto entero, hasta que las fichas han acabado de pasar. */
  function deslizar(dx: number, dy = 0, desde = '.boton', pointerType = 'touch'): void {
    arrastrar(dx, dy, desde, pointerType);
    pila().dispatchEvent(
      new PointerEvent('pointerup', { ...base, pointerType, clientX: dx, clientY: dy }),
    );
    // La animación de salida y los dos repintados que vienen detrás.
    vi.advanceTimersByTime(400);
    fixture.detectChanges();
  }

  it('arrastrar a la izquierda lleva al siguiente', () => {
    deslizar(-120);
    expect(host.idos).toEqual(['siguiente']);
  });

  it('arrastrar a la derecha lleva al anterior', () => {
    deslizar(120);
    expect(host.idos).toEqual(['anterior']);
  });

  it('un arrastre corto no cambia de ejercicio', () => {
    deslizar(-40);
    expect(host.idos).toEqual([]);
  });

  it('un gesto más vertical que horizontal es la página, no la ficha', () => {
    deslizar(-120, -200);
    expect(host.idos).toEqual([]);
  });

  it('en el primer ejercicio, arrastrar a la derecha no hace nada', () => {
    host.hayAnterior.set(false);
    fixture.detectChanges();

    deslizar(120);
    expect(host.idos).toEqual([]);
  });

  it('en el último, arrastrar a la izquierda no hace nada', () => {
    host.haySiguiente.set(false);
    fixture.detectChanges();

    deslizar(-120);
    expect(host.idos).toEqual([]);
  });

  it('el lápiz no desliza: ahí el gesto es escribir', () => {
    deslizar(-120, 0, '.boton', 'pen');
    expect(host.idos).toEqual([]);
  });

  it('no roba el gesto a una fila de serie, que ya tiene el suyo', () => {
    deslizar(-120, 0, '.dentro-serie');
    expect(host.idos).toEqual([]);
  });

  it('no roba el gesto a un campo de texto', () => {
    deslizar(-120, 0, '.campo');
    expect(host.idos).toEqual([]);
  });

  it('la ficha vuelve a su sitio al soltar', () => {
    deslizar(-120);
    expect(ficha().style.transform).toBe('');
  });

  it('mientras se arrastra, la ficha sigue al dedo', () => {
    arrastrar(-40);
    expect(ficha().style.transform).toBe('translateX(-40px)');
  });

  it('sin ejercicio al que ir, la ficha cede poco y no del todo', () => {
    host.haySiguiente.set(false);
    fixture.detectChanges();

    arrastrar(-100);
    expect(ficha().style.transform).toBe('translateX(-30px)');
  });

  it('al decidirse el gesto pide la ficha de ese lado', () => {
    arrastrar(-40);
    expect(host.pedida()).toBe(1);
  });

  it('arrastrando al otro lado pide la de antes', () => {
    arrastrar(40);
    expect(host.pedida()).toBe(-1);
  });

  it('sin ejercicio al que ir no pide ninguna ficha', () => {
    host.haySiguiente.set(false);
    fixture.detectChanges();

    arrastrar(-100);
    expect(host.pedida()).toBeNull();
  });

  it('acabado el gesto, la vecina se quita', () => {
    deslizar(-120);
    expect(host.pedida()).toBeNull();
    expect((fixture.nativeElement as HTMLElement).querySelector('.ficha-vecina')).toBeNull();
  });

  it('la vecina se mueve pegada a la ficha, a un paso de distancia', () => {
    arrastrar(-40);
    // La vecina se pide al decidir el gesto y llega un repintado después, así
    // que no la mueve el dedo hasta el movimiento siguiente.
    pila().dispatchEvent(new PointerEvent('pointermove', { ...base, clientX: -40, clientY: 0 }));

    // Aquí la pila no tiene ancho, así que el paso se queda en el hueco: 16.
    expect(el('.ficha-vecina').style.transform).toBe('translateX(-24px)');
  });

  it('un toque sin arrastre deja pasar el clic del botón', () => {
    deslizar(0);
    el('.boton').click();

    expect(host.tocado).toBe(1);
  });

  it('el clic que viene detrás de un arrastre no cuenta como toque', () => {
    deslizar(-120);
    el('.boton').click();

    expect(host.tocado).toBe(0);
  });

  it('solo se traga un clic, no los siguientes', () => {
    deslizar(-120);
    el('.boton').click();
    el('.boton').click();

    expect(host.tocado).toBe(1);
  });
});
