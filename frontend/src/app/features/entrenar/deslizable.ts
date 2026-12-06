import { Directive, ElementRef, inject, output } from '@angular/core';

/** A partir de aquí el gesto cuenta como deslizar y no como un toque torcido. */
const UMBRAL = 72;

/** Más allá de esto la fila no sigue al dedo: ya está decidido. */
const TOPE = 110;

/**
 * Deslizar una fila a un lado o al otro.
 *
 * En la pantalla de entreno hay una fila por serie y muy poco sitio: meter un
 * botón de borrar y otro de copiar en cada una dejaría los números en un
 * rincón. El gesto los sustituye, y debajo de la fila se ve hacia dónde va.
 *
 * Solo responde al dedo y al ratón, nunca al lápiz ni a un gesto que empiece
 * vertical: eso último es la página desplazándose, y robárselo hace que la
 * lista se sienta agarrotada.
 */
@Directive({
  selector: '[appDeslizable]',
  host: {
    '(pointerdown)': 'empezar($event)',
    '(pointermove)': 'mover($event)',
    '(pointerup)': 'soltar($event)',
    '(pointercancel)': 'cancelar()',
  },
})
export class Deslizable {
  private readonly elemento = inject(ElementRef<HTMLElement>);

  readonly haciaIzquierda = output<void>();
  readonly haciaDerecha = output<void>();

  private inicioX = 0;
  private inicioY = 0;
  private siguiendo = false;

  empezar(evento: PointerEvent): void {
    if (evento.pointerType === 'pen') return;

    // El dedo lo captura el navegador por su cuenta, el ratón no: sin esto,
    // arrastrar fuera de la fila y soltar ahí no manda nunca el `pointerup`, y
    // la fila se queda desplazada siguiendo al ratón sin tenerlo pulsado.
    (evento.target as Element | null)?.setPointerCapture?.(evento.pointerId);

    this.inicioX = evento.clientX;
    this.inicioY = evento.clientY;
    this.siguiendo = true;
  }

  mover(evento: PointerEvent): void {
    if (!this.siguiendo) return;

    const dx = evento.clientX - this.inicioX;
    const dy = evento.clientY - this.inicioY;

    // Si el gesto es más vertical que horizontal, es la página: se suelta.
    if (Math.abs(dy) > Math.abs(dx)) return this.cancelar();

    this.pintar(Math.max(-TOPE, Math.min(TOPE, dx)));
  }

  soltar(evento: PointerEvent): void {
    if (!this.siguiendo) return;

    const dx = evento.clientX - this.inicioX;
    this.cancelar();

    if (dx <= -UMBRAL) this.haciaIzquierda.emit();
    else if (dx >= UMBRAL) this.haciaDerecha.emit();
  }

  cancelar(): void {
    this.siguiendo = false;
    this.pintar(0);
  }

  private pintar(dx: number): void {
    const estilo = (this.elemento.nativeElement as HTMLElement).style;
    estilo.transform = dx ? `translateX(${dx}px)` : '';
    estilo.transition = dx ? 'none' : '';
  }
}
