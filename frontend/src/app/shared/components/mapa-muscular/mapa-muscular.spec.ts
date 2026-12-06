import { ComponentRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { MapaMuscular } from './mapa-muscular';

describe('MapaMuscular', () => {
  let fixture: ComponentFixture<MapaMuscular>;
  let ref: ComponentRef<MapaMuscular>;

  beforeEach(() => {
    fixture = TestBed.createComponent(MapaMuscular);
    ref = fixture.componentRef;
  });

  /** Lo que se le cuenta a quien no ve la silueta: ahí se lee qué se encendió. */
  function descripcion(musculos: string[], secundarios: string[] = []): string {
    ref.setInput('musculos', musculos);
    ref.setInput('secundarios', secundarios);
    fixture.detectChanges();
    return fixture.componentInstance.descripcion();
  }

  it('entiende el catálogo en inglés', () => {
    expect(descripcion(['lats'])).toContain('dorsales');
  });

  /*
   * El fallo que esto caza: las fichas propias de la galería guardan el músculo
   * en español, y con la tabla solo en inglés la silueta salía en blanco justo
   * en los ejercicios que uno se había montado.
   */
  it('entiende el mismo músculo escrito en español', () => {
    expect(descripcion(['Dorsal'])).toContain('dorsales');
    expect(descripcion(['Trapecio'])).toContain('trapecios');
    expect(descripcion(['Bíceps'])).toContain('bíceps');
  });

  it('entiende lo que se teclea y no está en el catálogo', () => {
    expect(descripcion(['Core'])).toContain('abdominales');
    expect(descripcion(['Espalda baja'])).toContain('zona lumbar');
    expect(descripcion(['lower back'])).toContain('zona lumbar');
  });

  it('da igual cómo venga escrito de mayúsculas o con espacios', () => {
    expect(descripcion(['  TRAPECIO '])).toContain('trapecios');
  });

  it('separa los principales de los de apoyo', () => {
    const texto = descripcion(['abs'], ['Trapecio']);
    expect(texto).toContain('Músculos principales: abdominales.');
    expect(texto).toContain('Músculos secundarios: trapecios.');
  });

  it('un músculo principal no se repite como secundario', () => {
    const texto = descripcion(['abs'], ['Abdominales']);
    expect(texto).toContain('Músculos principales: abdominales.');
    expect(texto).not.toContain('secundarios');
  });

  it('lo que no conoce no enciende nada', () => {
    expect(descripcion(['tentáculos'])).toBe(
      'Silueta humana de frente y de espalda, sin músculos resaltados.',
    );
  });
});
