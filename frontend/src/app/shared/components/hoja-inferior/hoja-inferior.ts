import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  output,
  viewChild,
} from '@angular/core';

/**
 * Hoja que sube del fondo de la pantalla, para lo que acompaña a lo que se está
 * haciendo sin sacarte de ahí: una nota, el calentamiento, un mapa.
 *
 * Es un `<dialog>` nativo en modo modal y no un div con velo, por lo mismo que
 * `ConfirmDialog`: la trampa de foco, el cierre con Escape, el `inert` del resto
 * de la página y la capa superior los pone el navegador. Con el velo a mano, el
 * foco se quedaba detrás de la hoja y Escape no hacía nada.
 */
@Component({
  selector: 'app-hoja-inferior',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './hoja-inferior.html',
  styleUrl: './hoja-inferior.css',
})
export class HojaInferior {
  private static siguiente = 0;

  /** Varias hojas pueden convivir en el DOM de una pantalla: el id no se repite. */
  readonly idTitulo = `hoja-titulo-${HojaInferior.siguiente++}`;

  readonly titulo = input.required<string>();
  readonly cerrarTexto = input('Listo');

  readonly cerrada = output<void>();

  private readonly dialogRef = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  constructor() {
    afterNextRender(() => {
      const dialog = this.dialogRef().nativeElement;
      if (!dialog.open) dialog.showModal();
    });
  }

  /** Escape y el gesto de cierre nativo cierran la hoja. */
  alCancelar(evento: Event): void {
    evento.preventDefault();
    this.cerrada.emit();
  }

  /** Un clic sobre el propio <dialog>, y no sobre la hoja, es el velo. */
  alTocarElVelo(evento: MouseEvent): void {
    if (evento.target === this.dialogRef().nativeElement) this.cerrada.emit();
  }
}
