import {
  afterNextRender,
  DestroyRef,
  Directive,
  ElementRef,
  inject,
  Injector,
  input,
  output,
} from '@angular/core';

/** Lo que hay que recorrer para que al soltar se cambie de ejercicio. */
const UMBRAL = 72;

/** Antes de esto no se sabe si el gesto es horizontal o es la página bajando. */
const DECIDIR = 10;

/** El aire entre una ficha y la de al lado. Tiene que ser el mismo que en la CSS. */
const HUECO = 16;

/**
 * Cuánto se mueve la ficha cuando no hay ejercicio al que ir.
 *
 * No se queda quieta: un borde que no cede parece la pantalla colgada. Cede
 * poco, que es como se dice "por aquí no hay nada" sin escribirlo.
 */
const RESISTENCIA = 0.3;

/** Tope del recorrido cuando no hay destino, para que no se vacíe la pantalla. */
const TOPE_SIN_DESTINO = 48;

/** Lo que tarda la ficha en acabar de pasar, o en volverse. Igual que `--dur`. */
const ANIMACION = 170;

/**
 * Lo que empieza su propio gesto horizontal y por tanto no es de la ficha.
 *
 * Las filas de series ya se deslizan para borrar y copiar, y los campos de
 * texto mueven el cursor: en todos ellos el dedo ya significa otra cosa.
 */
const AJENO = '[appDeslizable], input, textarea, select, iframe';

/** Hacia qué ejercicio va el gesto: el de después o el de antes. */
export type Rumbo = -1 | 1;

/**
 * Pasar de un ejercicio al siguiente arrastrando, con la ficha de al lado
 * entrando por el borde.
 *
 * Con el móvil en la mano y entre serie y serie, llegar al botón de Siguiente
 * obliga a bajar hasta el final de la ficha. El gesto hace lo mismo desde donde
 * esté el pulgar, y los botones siguen ahí para quien prefiera tocar.
 *
 * Las dos fichas se mueven juntas y pegadas, como dos páginas: la de ahora se
 * va por un borde y la de al lado entra por el otro, de modo que en todo
 * momento se ve a dónde lleva el dedo. La vecina no se monta hasta que el
 * gesto se decide, y se desmonta al acabar: tenerla siempre puesta es pintar
 * dos veces la pantalla más cargada de la aplicación para no enseñarla casi
 * nunca.
 *
 * Solo responde al dedo y al ratón, y solo cuando el arrastre es claramente
 * horizontal: en cuanto manda la vertical suelta el gesto, porque eso es la
 * página desplazándose y robárselo deja la pantalla agarrotada.
 */
@Directive({
  selector: '[appDeslizaFicha]',
  host: {
    '[style.touch-action]': "'pan-y pinch-zoom'",
    '(pointerdown)': 'empezar($event)',
    '(pointermove)': 'mover($event)',
    '(pointerup)': 'soltar($event)',
    '(pointercancel)': 'abortar()',
  },
})
export class DeslizaFicha {
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  /** Si hay ejercicio hacia ese lado. Sin él la ficha cede y vuelve. */
  readonly hayAnterior = input(false);
  readonly haySiguiente = input(false);

  /** Qué ficha hay que montar al lado, o `null` para quitarla. */
  readonly pideVecina = output<Rumbo | null>();

  readonly aAnterior = output<void>();
  readonly aSiguiente = output<void>();

  private inicioX = 0;
  private inicioY = 0;
  private puntero = -1;
  private siguiendo = false;
  /** Ya se sabe que el gesto es horizontal y las fichas van detrás del dedo. */
  private arrastrando = false;
  /** Hubo gesto: el clic que viene detrás no es un toque, es el dedo al soltar. */
  private deslizado = false;
  private rumbo: Rumbo | null = null;
  private reloj: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    // En captura y a mano: en el borboteo el clic ya ha pasado por el botón que
    // haya debajo del dedo, que es justo al que no queremos dejarle llegar.
    const host = this.elemento.nativeElement;
    const tragar = (evento: Event) => this.tragarClic(evento);

    host.addEventListener('click', tragar, true);
    inject(DestroyRef).onDestroy(() => {
      host.removeEventListener('click', tragar, true);
      if (this.reloj !== null) clearTimeout(this.reloj);
    });
  }

  empezar(evento: PointerEvent): void {
    // Antes de cualquier descarte: si no, tocar un campo de texto justo después
    // de un arrastre se come el clic que no era suyo.
    this.deslizado = false;

    if (evento.pointerType === 'pen') return;
    if (this.reloj !== null) return;
    if ((evento.target as Element | null)?.closest(AJENO)) return;

    this.inicioX = evento.clientX;
    this.inicioY = evento.clientY;
    this.puntero = evento.pointerId;
    this.siguiendo = true;
    this.arrastrando = false;
  }

  mover(evento: PointerEvent): void {
    if (!this.siguiendo || evento.pointerId !== this.puntero) return;

    const dx = evento.clientX - this.inicioX;
    const dy = evento.clientY - this.inicioY;

    if (!this.arrastrando) {
      if (Math.abs(dx) < DECIDIR && Math.abs(dy) < DECIDIR) return;
      if (Math.abs(dy) >= Math.abs(dx)) return this.abortar();

      // El puntero se captura al decidir y no antes: hacerlo en cada toque le
      // roba al navegador el foco de los campos y los botones de dentro.
      this.elemento.nativeElement.setPointerCapture?.(evento.pointerId);
      this.arrastrando = true;
    }

    this.apuntarA(dx < 0 ? 1 : -1);
    this.pintar(this.frenado(dx), false);
  }

  soltar(evento: PointerEvent): void {
    if (!this.siguiendo || evento.pointerId !== this.puntero) return;

    const dx = evento.clientX - this.inicioX;
    const arrastraba = this.arrastrando;

    this.siguiendo = false;
    this.arrastrando = false;
    this.puntero = -1;

    if (!arrastraba) return this.abortar();
    if (Math.abs(dx) >= UMBRAL && this.hayDestino()) return this.completar();

    this.pintar(0, true);
    this.alTerminar(() => {
      this.limpiar();
      this.apuntarA(null);
    });
  }

  /** El gesto se deja a medias: todo a su sitio y sin cambiar de ejercicio. */
  abortar(): void {
    this.siguiendo = false;
    this.arrastrando = false;
    this.puntero = -1;
    this.limpiar();
    this.apuntarA(null);
  }

  /**
   * Las dos fichas acaban de pasar, y solo entonces cambia el ejercicio.
   *
   * El índice cambia con la de ahora ya fuera de la pantalla, así que repintarla
   * con el ejercicio nuevo no se ve; lo que se ve en ese momento es la vecina,
   * que ya trae ese mismo ejercicio y está centrada. Solo cuando ese repintado
   * ha ocurrido se devuelve todo a su sitio, y así no hay ni un cuadro con el
   * ejercicio de antes centrado. Se espera a Angular y no a un
   * `requestAnimationFrame`: con la pestaña de fondo el cuadro no llega nunca y
   * la ficha se quedaría fuera de la pantalla.
   */
  private completar(): void {
    const rumbo = this.rumbo;
    this.pintar(rumbo === 1 ? -this.paso() : this.paso(), true);

    this.alTerminar(() => {
      this.deslizado = true;
      if (rumbo === 1) this.aSiguiente.emit();
      else this.aAnterior.emit();

      afterNextRender(
        () => {
          this.limpiar();
          this.apuntarA(null);
        },
        { injector: this.injector },
      );
    });
  }

  /**
   * El clic que el navegador manda al terminar el arrastre, si acabó encima de
   * un botón, no es un toque de nadie: se queda aquí.
   */
  private tragarClic(evento: Event): void {
    if (!this.deslizado) return;

    this.deslizado = false;
    evento.preventDefault();
    evento.stopPropagation();
  }

  private hayDestino(): boolean {
    return this.rumbo === 1 ? this.haySiguiente() : this.rumbo === -1 && this.hayAnterior();
  }

  /** Lo que recorre una ficha para ocupar el sitio de la otra. */
  private paso(): number {
    return this.elemento.nativeElement.clientWidth + HUECO;
  }

  /** Pide montar la ficha de ese lado, o quitarla. Solo cuando cambia. */
  private apuntarA(rumbo: Rumbo | null): void {
    if (rumbo === this.rumbo) return;

    this.rumbo = rumbo;
    this.pideVecina.emit(rumbo !== null && this.hayDestino() ? rumbo : null);
  }

  /** El recorrido, y mucho más corto cuando por ese lado no hay nada. */
  private frenado(dx: number): number {
    if (this.hayDestino()) return dx;

    return Math.max(-TOPE_SIN_DESTINO, Math.min(TOPE_SIN_DESTINO, dx * RESISTENCIA));
  }

  private ficha(): HTMLElement | null {
    return this.elemento.nativeElement.querySelector(':scope > .ficha:not(.ficha-vecina)');
  }

  /**
   * Se busca en cada cuadro porque no está desde el principio: se pide al
   * decidir el gesto y aparece uno o dos repintados después.
   */
  private vecina(): HTMLElement | null {
    return this.elemento.nativeElement.querySelector(':scope > .ficha-vecina');
  }

  private pintar(dx: number, animando: boolean): void {
    const paso = this.paso();
    const descanso = this.rumbo === 1 ? paso : -paso;

    for (const [elemento, base] of [
      [this.ficha(), 0],
      [this.vecina(), descanso],
    ] as const) {
      if (!elemento) continue;
      elemento.style.transform = `translateX(${base + dx}px)`;
      elemento.classList.toggle('esta-pasando', animando);
    }
  }

  private limpiar(): void {
    for (const elemento of [this.ficha(), this.vecina()]) {
      if (!elemento) continue;
      elemento.style.transform = '';
      elemento.classList.remove('esta-pasando');
    }
  }

  private alTerminar(hacer: () => void): void {
    if (this.reloj !== null) clearTimeout(this.reloj);
    this.reloj = setTimeout(() => {
      this.reloj = null;
      hacer();
    }, ANIMACION);
  }
}
