import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { ResumenEntreno, resumenEntrenoTexto } from '../../core/utils/resumen-entreno';

/** Lo que dura el acuse de "Copiado" antes de volver a ser un botón. */
const ACUSE_MS = 2000;

/**
 * Lo que se acaba de hacer, nada más guardarlo.
 *
 * Aparece una sola vez, cuando el entreno ya está en el servidor: es el único
 * momento en que se puede mandar a alguien sin ir a buscarlo al historial, y
 * cerrar lleva al inicio porque el entreno ya no existe como borrador.
 *
 * Usa el `<dialog>` nativo en modo modal, igual que el resto de diálogos de la
 * app: la trampa de foco, el Escape y el `inert` de la página los pone el
 * navegador.
 */
@Component({
  selector: 'app-resumen-final',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './resumen-final.html',
  styleUrl: './resumen-final.css',
})
export class ResumenFinal {
  readonly resumen = input.required<ResumenEntreno>();
  readonly cerrado = output<void>();

  /** Lo que se copia y lo que se manda: el mismo texto, para que no divergan. */
  readonly texto = computed(() => resumenEntrenoTexto(this.resumen()));

  readonly copiado = signal(false);
  /** El portapapeles no existe sin HTTPS, y ahí hay que decir algo. */
  readonly falloCopiar = signal(false);

  /**
   * Lo que se le cuenta a quien no ve la pantalla.
   *
   * La región vive siempre en el DOM aunque esté vacía: un `role="status"` que
   * nace con su texto no lo anuncia ningún lector, y desde aquí no valen los de
   * la pantalla de atrás, que el diálogo modal deja `inert`.
   */
  readonly anuncio = computed(() => {
    if (this.falloCopiar()) return 'No se ha podido copiar el resumen.';
    return this.copiado() ? 'Resumen copiado.' : '';
  });

  private readonly dialogRef = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private acuse: ReturnType<typeof setTimeout> | null = null;
  /** Se apaga al destruir: `copiar()` espera al portapapeles y vuelve después. */
  private vivo = true;

  constructor() {
    afterNextRender(() => {
      const dialog = this.dialogRef().nativeElement;
      if (!dialog.open) dialog.showModal();
    });

    inject(DestroyRef).onDestroy(() => {
      this.vivo = false;
      if (this.acuse) clearTimeout(this.acuse);
    });
  }

  /**
   * Escape y el gesto nativo de cierre cuentan como cerrar.
   *
   * No hay cancelar que valga: el entreno ya está guardado, así que salir de
   * aquí por donde sea lleva al mismo sitio que el botón. Tocar el velo no
   * cierra, al revés que en los demás diálogos: aquí no equivale a cancelar,
   * sino a perder el único momento en que esto se puede mandar a alguien.
   */
  alCerrar(event: Event): void {
    event.preventDefault();
    this.cerrado.emit();
  }

  async copiar(): Promise<void> {
    this.falloCopiar.set(false);
    if (this.acuse) clearTimeout(this.acuse);

    try {
      await navigator.clipboard.writeText(this.texto());
      // El permiso del portapapeles se pide con un diálogo: para cuando
      // contesta, el resumen puede estar ya cerrado.
      if (!this.vivo) return;

      this.copiado.set(true);
      this.acuse = setTimeout(() => this.copiado.set(false), ACUSE_MS);
    } catch {
      if (!this.vivo) return;

      this.copiado.set(false);
      this.falloCopiar.set(true);
    }
  }

  /*
   * `noopener` porque wa.me redirige a otro dominio y sin él se quedaría con
   * una referencia a esta ventana.
   */
  compartir(): void {
    window.open(`https://wa.me/?text=${encodeURIComponent(this.texto())}`, '_blank', 'noopener');
  }
}
