import { ComponentRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { MapaMuscular } from './mapa-muscular';
import { VISTAS_MUJER } from './siluetas-mujer';
import { Region, VISTAS_HOMBRE } from './siluetas';

describe('MapaMuscular', () => {
  let fixture: ComponentFixture<MapaMuscular>;
  let ref: ComponentRef<MapaMuscular>;

  beforeEach(() => {
    fixture = TestBed.createComponent(MapaMuscular);
    ref = fixture.componentRef;
  });

  function pintar(trabajados: Region[], pendientes: Region[] = []): void {
    ref.setInput('trabajados', trabajados);
    ref.setInput('pendientes', pendientes);
    fixture.detectChanges();
  }

  /** Cuántas formas hay de cada estado, sumando las dos vistas. */
  function cuenta(estado: string): number {
    return fixture.componentInstance
      .vistas()
      .flatMap((vista) => vista.formas)
      .filter((forma) => forma.estado === estado).length;
  }

  it('dibuja el cuerpo de frente y de espalda', () => {
    pintar([]);
    expect(fixture.componentInstance.vistas().map((v) => v.id)).toEqual(['frente', 'espalda']);
  });

  it('sin músculos no enciende nada', () => {
    pintar([]);
    expect(cuenta('trabajado')).toBe(0);
    expect(cuenta('pendiente')).toBe(0);
    expect(fixture.componentInstance.descripcion()).toBe(
      'Silueta humana de frente y de espalda, sin músculos resaltados.',
    );
  });

  it('enciende lo trabajado y lo pendiente por separado', () => {
    pintar(['pectorales'], ['triceps']);
    expect(cuenta('trabajado')).toBeGreaterThan(0);
    expect(cuenta('pendiente')).toBeGreaterThan(0);
  });

  /*
   * Un músculo a medias está en las dos listas. Mandar manda el verde vivo: en
   * cuanto cae una serie deja de estar "por hacer", que es lo que dice la
   * leyenda.
   */
  it('lo empezado se pinta de trabajado, no de pendiente', () => {
    pintar(['pectorales'], ['pectorales']);
    expect(cuenta('pendiente')).toBe(0);
    expect(cuenta('trabajado')).toBeGreaterThan(0);
  });

  it('cuenta lo trabajado y lo que falta en la descripción', () => {
    pintar(['pectorales'], ['triceps', 'pectorales']);
    const texto = fixture.componentInstance.descripcion();
    expect(texto).toContain('Ya trabajado: pecho.');
    expect(texto).toContain('Por hacer: tríceps.');
  });

  it('en miniatura no pone rótulos', () => {
    ref.setInput('compacto', true);
    pintar(['pectorales']);
    expect(fixture.nativeElement.textContent.trim()).toBe('');
  });

  /*
   * El sexo solo cambia el cuerpo que se dibuja, y quien no lo ha dicho sigue
   * viendo el que veía antes de que existiera el campo.
   */
  it.each([
    ['no_indicado', VISTAS_HOMBRE],
    ['hombre', VISTAS_HOMBRE],
    ['mujer', VISTAS_MUJER],
  ])('con sexo %s dibuja su silueta', (sexo, esperadas) => {
    ref.setInput('sexo', sexo);
    pintar([]);
    expect(fixture.componentInstance.vistas().map((v) => v.viewBox)).toEqual(
      esperadas.map((v) => v.viewBox),
    );
  });

  it('con rótulos dice de qué lado es cada silueta', () => {
    pintar(['pectorales']);
    const texto = fixture.nativeElement.textContent;
    expect(texto).toContain('Frente');
    expect(texto).toContain('Espalda');
  });
});
