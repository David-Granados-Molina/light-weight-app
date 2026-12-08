import { ComponentRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ResumenEntreno, resumenEntrenoTexto } from '../../core/utils/resumen-entreno';
import { ResumenFinal } from './resumen-final';

/** Un resumen cualquiera, con todo relleno salvo lo que cada prueba cambie. */
function resumen(cambios: Partial<ResumenEntreno> = {}): ResumenEntreno {
  return {
    ejercicios: [
      {
        nombre: 'Press banca',
        series: 3,
        detalle: '80 kg×8 · 80 kg×8 · 80 kg×6',
        superserie: null,
      },
      { nombre: 'Remo', series: 2, detalle: '60 kg×10 · 60 kg×10', superserie: null },
    ],
    series: 5,
    repeticiones: 42,
    superseries: [],
    duracion: '1 h 12 min',
    duracionCorta: '1h 12min',
    dia: 'Lunes, 7 de diciembre de 2026',
    hora: '19:42',
    ...cambios,
  };
}

describe('ResumenFinal', () => {
  let fixture: ComponentFixture<ResumenFinal>;
  let ref: ComponentRef<ResumenFinal>;

  // jsdom no implementa <dialog>: sin esto el componente revienta al abrirse y
  // lo que falla es el entorno de pruebas, no la pantalla.
  beforeAll(() => {
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.open = true;
    };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
      this.open = false;
    };
  });

  function montar(datos: ResumenEntreno = resumen()): void {
    fixture = TestBed.createComponent(ResumenFinal);
    ref = fixture.componentRef;
    ref.setInput('resumen', datos);
    fixture.detectChanges();
  }

  afterEach(() => vi.unstubAllGlobals());

  function raiz(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function texto(): string {
    return raiz().textContent ?? '';
  }

  function botonPorTexto(etiqueta: string): HTMLButtonElement {
    const botones = Array.from(raiz().querySelectorAll('button'));
    const encontrado = botones.find((b) => (b.textContent ?? '').trim().startsWith(etiqueta));
    if (!encontrado) throw new Error(`no hay botón "${etiqueta}"`);
    return encontrado as HTMLButtonElement;
  }

  it('enseña el día y la hora del entreno', () => {
    montar();
    expect(texto()).toContain('Lunes, 7 de diciembre de 2026');
    expect(texto()).toContain('19:42');
  });

  it('enseña la duración y los totales', () => {
    montar();
    const leidos = Array.from(raiz().querySelectorAll('.fin-total')).map((t) => [
      t.querySelector('dt')?.textContent?.trim(),
      t.querySelector('dd')?.textContent?.trim(),
    ]);

    expect(leidos).toEqual([
      ['Tiempo', '1h 12min'],
      ['Ejercicios', '2'],
      ['Series', '5'],
      ['Reps', '42'],
    ]);
  });

  it('lista cada ejercicio con sus series', () => {
    montar();
    const filas = Array.from(raiz().querySelectorAll('.fin-ejercicio'));

    expect(filas.length).toBe(2);
    expect(filas[0].textContent).toContain('Press banca');
    expect(filas[0].textContent).toContain('80 kg×8 · 80 kg×8 · 80 kg×6');
  });

  it('sin superseries ninguna fila lleva corchete', () => {
    montar();
    expect(raiz().querySelectorAll('.lw-ss').length).toBe(0);
    expect(raiz().querySelector('.lw-ss-rotulo')).toBeNull();
  });

  it('el corchete abre en el primero del tramo y cierra en el último', () => {
    const datos = resumen();
    datos.ejercicios[0].superserie = { inicio: true, fin: false };
    datos.ejercicios[1].superserie = { inicio: false, fin: true };
    montar(datos);

    const filas = Array.from(raiz().querySelectorAll('.fin-ejercicio'));

    // El primero sigue hacia abajo y no viene de arriba; el último, al revés.
    expect(filas[0].classList.contains('lw-ss')).toBe(true);
    expect(filas[0].classList.contains('sigue-abajo')).toBe(true);
    expect(filas[0].classList.contains('viene-de-arriba')).toBe(false);
    expect(filas[1].classList.contains('sigue-abajo')).toBe(false);
    expect(filas[1].classList.contains('viene-de-arriba')).toBe(true);
  });

  it('el rótulo "Superserie" sale una sola vez, en el primero del tramo', () => {
    const datos = resumen();
    datos.ejercicios[0].superserie = { inicio: true, fin: false };
    datos.ejercicios[1].superserie = { inicio: false, fin: true };
    montar(datos);

    const rotulos = raiz().querySelectorAll('.lw-ss-rotulo');
    expect(rotulos.length).toBe(1);
    expect(raiz().querySelectorAll('.fin-ejercicio')[0].contains(rotulos[0])).toBe(true);
  });

  it('un entreno sin cronometrar no enseña la duración', () => {
    montar(resumen({ duracion: null, duracionCorta: null, hora: null }));
    expect(texto()).not.toContain('Tiempo');
    expect(texto()).not.toContain('19:42');
  });

  it('un entreno de tiempo no enseña repeticiones', () => {
    montar(resumen({ repeticiones: 0 }));
    expect(texto()).not.toContain('Reps');
  });

  it('copia el mismo texto que se comparte', async () => {
    const escrito: string[] = [];
    vi.stubGlobal('navigator', {
      clipboard: { writeText: async (t: string) => void escrito.push(t) },
    });

    const datos = resumen();
    montar(datos);
    botonPorTexto('Copiar').click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(escrito).toEqual([resumenEntrenoTexto(datos)]);
    expect(botonPorTexto('Copiado')).toBeTruthy();
    expect(raiz().querySelector('.lw-sr-only')?.textContent).toBe('Resumen copiado.');
  });

  it('si el portapapeles falla, lo dice en vez de quedarse callado', async () => {
    vi.stubGlobal('navigator', {
      clipboard: {
        writeText: async () => {
          throw new Error('sin permiso');
        },
      },
    });

    montar();
    botonPorTexto('Copiar').click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(texto()).toContain('No se ha podido copiar');
    // Y que lo oiga quien no ve la pantalla, no solo quien la mira.
    expect(raiz().querySelector('.lw-sr-only')?.textContent).toBe(
      'No se ha podido copiar el resumen.',
    );
  });

  it('abre WhatsApp con el resumen en la URL', () => {
    const abiertas: string[] = [];
    vi.stubGlobal('open', (url: string) => void abiertas.push(url));

    const datos = resumen();
    montar(datos);
    botonPorTexto('WhatsApp').click();

    expect(abiertas.length).toBe(1);
    expect(abiertas[0]).toBe(
      `https://wa.me/?text=${encodeURIComponent(resumenEntrenoTexto(datos))}`,
    );
  });

  it('cerrar avisa al padre una sola vez', () => {
    montar();
    let cerrados = 0;
    ref.instance.cerrado.subscribe(() => cerrados++);

    botonPorTexto('Cerrar').click();

    expect(cerrados).toBe(1);
  });

  it('Escape cuenta como cerrar', () => {
    montar();
    let cerrados = 0;
    ref.instance.cerrado.subscribe(() => cerrados++);

    raiz().querySelector('dialog')!.dispatchEvent(new Event('cancel', { cancelable: true }));

    expect(cerrados).toBe(1);
  });
});
