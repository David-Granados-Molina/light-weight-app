import { ComponentRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { NumberWheel } from './number-wheel';

describe('NumberWheel', () => {
  let fixture: ComponentFixture<NumberWheel>;
  let ref: ComponentRef<NumberWheel>;

  function montar(
    entradas: Partial<Record<'min' | 'max' | 'step' | 'decimals', number>> = {},
  ): void {
    fixture = TestBed.createComponent(NumberWheel);
    ref = fixture.componentRef;
    for (const [nombre, valor] of Object.entries(entradas)) {
      ref.setInput(nombre, valor);
    }
    fixture.detectChanges();
  }

  function input(): HTMLInputElement {
    return (fixture.nativeElement as HTMLElement).querySelector('.wheel-input')!;
  }

  function botones(): HTMLButtonElement[] {
    return Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.wheel-step'));
  }

  function escribir(texto: string): void {
    const campo = input();
    campo.dispatchEvent(new Event('focus'));
    campo.value = texto;
    campo.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function salir(): void {
    input().dispatchEvent(new Event('blur'));
    fixture.detectChanges();
  }

  it('escribe la cifra sin ceros decimales de relleno', () => {
    montar({ decimals: 2 });
    ref.setInput('value', 60);
    fixture.detectChanges();

    expect(input().value).toBe('60');
  });

  it('escribe los decimales que el valor tiene de verdad, con coma', () => {
    montar({ decimals: 2 });
    ref.setInput('value', 62.5);
    fixture.detectChanges();

    expect(input().value).toBe('62,5');
  });

  describe('los botones', () => {
    it('suben y bajan de un paso en un paso', () => {
      montar({ step: 2.5, decimals: 1 });
      ref.setInput('value', 60);
      fixture.detectChanges();

      const [menos, mas] = botones();
      mas.click();
      expect(fixture.componentInstance.value()).toBe(62.5);

      menos.click();
      menos.click();
      expect(fixture.componentInstance.value()).toBe(57.5);
    });

    it('no se pasan del tope ni bajan del mínimo', () => {
      montar({ min: 0, max: 10, step: 4 });
      ref.setInput('value', 8);
      fixture.detectChanges();

      const [menos, mas] = botones();
      mas.click();
      expect(fixture.componentInstance.value()).toBe(10);

      menos.click();
      menos.click();
      menos.click();
      expect(fixture.componentInstance.value()).toBe(0);
    });

    it('se atenúan al llegar al límite, que es lo que avisa de que ahí se acaba', () => {
      montar({ min: 0, max: 10, step: 1 });
      ref.setInput('value', 0);
      fixture.detectChanges();
      expect(botones()[0].disabled).toBe(true);
      expect(botones()[1].disabled).toBe(false);

      ref.setInput('value', 10);
      fixture.detectChanges();
      expect(botones()[0].disabled).toBe(false);
      expect(botones()[1].disabled).toBe(true);
    });

    it('arrancan desde el mínimo cuando el campo está vacío', () => {
      montar({ min: 0, max: 100, step: 5 });
      ref.setInput('value', null);
      fixture.detectChanges();

      botones()[1].click();
      expect(fixture.componentInstance.value()).toBe(0);
    });
  });

  describe('al teclear', () => {
    it('acepta la coma y el punto como separador decimal', () => {
      montar({ step: 0.25, decimals: 2 });

      escribir('1,25');
      salir();
      expect(fixture.componentInstance.value()).toBe(1.25);

      escribir('2.75');
      salir();
      expect(fixture.componentInstance.value()).toBe(2.75);
    });

    it('vacía el campo a nulo en vez de a cero: no es lo mismo no apuntar nada que apuntar un cero', () => {
      montar();
      ref.setInput('value', 40);
      fixture.detectChanges();

      escribir('');
      salir();
      expect(fixture.componentInstance.value()).toBeNull();
    });

    it('recorta al tope al salir del campo', () => {
      montar({ min: 0, max: 300 });

      escribir('9999');
      salir();
      expect(fixture.componentInstance.value()).toBe(300);
    });

    it('redondea al paso del campo', () => {
      montar({ step: 1, decimals: 0 });

      escribir('7,6');
      salir();
      expect(fixture.componentInstance.value()).toBe(8);
    });

    /*
     * El fallo que motivó `target.value = sanitized`: si lo teclado se limpia
     * hasta quedar igual que el valor anterior, el signal no cambia y Angular
     * no reescribe el DOM, así que las letras seguirían a la vista.
     */
    it('borra de la pantalla lo que no es un número, aunque el valor no cambie', () => {
      montar();

      escribir('12');
      escribir('12ab');

      expect(input().value).toBe('12');
    });

    it('deja un solo separador decimal', () => {
      montar({ decimals: 2 });

      escribir('1,2,5');

      expect(input().value).toBe('1,25');
    });

    it('no admite el signo menos cuando el campo no baja de cero', () => {
      montar({ min: 0 });

      escribir('-5');

      expect(input().value).toBe('5');
    });

    it('sí lo admite cuando el campo puede ser negativo', () => {
      montar({ min: -10, max: 10 });

      escribir('-5');
      salir();

      expect(fixture.componentInstance.value()).toBe(-5);
    });

    it('un texto sin número ninguno deja el valor como estaba', () => {
      montar();
      ref.setInput('value', 40);
      fixture.detectChanges();

      escribir(',');
      salir();

      expect(fixture.componentInstance.value()).toBe(40);
      expect(input().value).toBe('40');
    });
  });

  describe('cómo se anuncia', () => {
    it('se nombra con la unidad cuando la unidad está a la vista', () => {
      montar();
      ref.setInput('unit', 'kg');
      fixture.detectChanges();

      expect(input().getAttribute('aria-label')).toBe('kg');
      expect(botones()[0].getAttribute('aria-label')).toBe('Disminuir kg');
      expect(botones()[1].getAttribute('aria-label')).toBe('Aumentar kg');
    });

    /*
     * En la hoja de registro el rótulo vive en la cabecera de la columna y la
     * rueda no enseña unidad. Sin el rótulo, las tres ruedas de una fila se
     * anunciarían todas igual.
     */
    it('el rótulo manda sobre la unidad', () => {
      montar();
      ref.setInput('unit', '');
      ref.setInput('label', 'Peso (kg)');
      fixture.detectChanges();

      expect(input().getAttribute('aria-label')).toBe('Peso (kg)');
      expect(botones()[1].getAttribute('aria-label')).toBe('Aumentar Peso (kg)');
    });

    it('sin unidad ni rótulo sigue teniendo nombre', () => {
      montar();

      expect(input().getAttribute('aria-label')).toBe('valor');
      expect(botones()[0].getAttribute('aria-label')).toBe('Disminuir valor');
    });
  });
});
