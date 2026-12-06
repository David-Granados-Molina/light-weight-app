import { computed, signal, Signal } from '@angular/core';
import { Observable, concat, defer, of, shareReplay, tap } from 'rxjs';

/** Cuánto vale lo guardado antes de volver a preguntar al servidor. */
const FRESCO_MS = 2 * 60 * 1000;

/**
 * Un dato que se trae del servidor una vez y se queda.
 *
 * Cada pantalla pedía lo suyo al montarse y lo volvía a pedir cada vez que se
 * entraba, así que ir a Historial y volver a Inicio enseñaba dos veces el mismo
 * hueco vacío esperando a la red. Aquí lo que ya se trajo se devuelve al
 * instante, y solo se vuelve a preguntar si ha pasado un rato o si algo que se
 * ha guardado lo ha dejado viejo.
 *
 * Quien se suscribe recibe uno o dos valores: primero lo guardado, si lo hay, y
 * después lo del servidor cuando toque refrescar. Una pantalla que solo pinta
 * lo último que llega no necesita distinguirlos.
 */
const VIVOS = new Set<Recurso<unknown>>();

/**
 * Todo lo guardado deja de existir.
 *
 * Al cerrar sesión: lo que hay en memoria es de quien acaba de salir, y en
 * esta app se turnan varias personas en el mismo móvil.
 */
export function olvidarTodo(): void {
  for (const recurso of VIVOS) recurso.olvidar();
}

export class Recurso<T> {
  private readonly guardado = signal<T | null>(null);
  private traidoEn = 0;

  /** La petición en curso, para que dos pantallas a la vez no pidan dos veces. */
  private enVuelo: Observable<T> | null = null;

  constructor(private readonly traer: () => Observable<T>) {
    VIVOS.add(this as Recurso<unknown>);
  }

  /** Lo último que se sabe, o `null` si todavía no se ha traído nada. */
  readonly valor: Signal<T | null> = computed(() => this.guardado());

  /** Hay algo que pintar sin esperar a la red. */
  readonly listo: Signal<boolean> = computed(() => this.guardado() !== null);

  observar(): Observable<T> {
    const guardado = this.guardado();
    if (guardado === null) return this.pedir();

    const vigente = Date.now() - this.traidoEn < FRESCO_MS;
    return vigente ? of(guardado) : concat(of(guardado), this.pedir());
  }

  /** Vuelve a preguntar sí o sí, se haya traído hace un segundo o no. */
  refrescar(): Observable<T> {
    this.enVuelo = null;
    return this.pedir();
  }

  /**
   * Guarda un valor que ya se sabe bueno, sin pedirlo.
   *
   * Para cuando el servidor devuelve la lista entera al modificarla: ya está
   * aquí, y volver a pedirla solo para guardarla sería un viaje de más.
   */
  poner(valor: T): void {
    this.guardado.set(valor);
    this.traidoEn = Date.now();
    this.enVuelo = null;
  }

  /**
   * Lo guardado deja de valer, pero no se borra: la pantalla sigue pintando lo
   * de antes mientras llega lo nuevo, en vez de parpadear a vacío.
   */
  invalidar(): void {
    this.traidoEn = 0;
    this.enVuelo = null;
  }

  /** Para cuando se cierra la sesión: lo de uno no se le enseña al siguiente. */
  olvidar(): void {
    this.guardado.set(null);
    this.invalidar();
  }

  private pedir(): Observable<T> {
    this.enVuelo ??= defer(() => this.traer()).pipe(
      tap({
        next: (valor) => {
          this.guardado.set(valor);
          this.traidoEn = Date.now();
          this.enVuelo = null;
        },
        error: () => {
          this.enVuelo = null;
        },
      }),
      shareReplay({ bufferSize: 1, refCount: false }),
    );

    return this.enVuelo;
  }
}
