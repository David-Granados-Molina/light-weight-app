import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  OnInit,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, debounceTime, map, merge, of, startWith, Subject, switchMap } from 'rxjs';
import { ExerciseService } from '../../../core/services/exercise.service';
import { BusquedaEjercicios, Category, Exercise, FiltrosCatalogo } from '../../../core/models/exercise.model';
import { CATEGORY_LABEL } from '../../../core/models/labels';
import { enEspanol, EQUIPO, MUSCULO, PARTE_DEL_CUERPO } from '../../../core/models/catalogo-labels';

/** De dónde salen los ejercicios que se enseñan. */
type Fuente = 'todo' | 'favoritos' | 'elegidos' | 'recomendados';

const POR_PAGINA = 40;

/** Cuánto se espera a que deje de teclear antes de preguntar al servidor. */
const ESPERA_TECLEO = 250;

/**
 * El catálogo a pantalla completa para añadir un ejercicio al entreno.
 *
 * Son más de mil cuatrocientos ejercicios: ni se traen todos ni se filtran
 * aquí. Cada cambio de texto o de chip es una consulta al servidor, y el
 * resultado llega por páginas. Por eso el componente no guarda el catálogo,
 * solo la página que está enseñando.
 */
@Component({
  selector: 'app-buscador-ejercicios',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './buscador-ejercicios.html',
  styleUrl: './buscador-ejercicios.css',
})
export class BuscadorEjercicios implements OnInit {
  private readonly exercises = inject(ExerciseService);
  private readonly destroyRef = inject(DestroyRef);

  /** Los que ya están en el entreno: se marcan y alimentan el chip "Elegidos". */
  readonly yaElegidos = input<Exercise[]>([]);

  readonly elegido = output<Exercise>();
  readonly cerrado = output<void>();
  /** Quiere dar de alta uno que no está. El padre abre su formulario. */
  readonly crearPedido = output<void>();
  /** Quien lo abre dentro de un entreno no quiere el formulario de alta ahí en medio. */
  readonly permiteCrear = input(true);

  /**
   * El ejercicio al que hay que buscarle recambio, si se ha entrado por ahí.
   *
   * Con uno puesto, el buscador abre por los que trabajan lo mismo en vez de
   * por el catálogo entero: quien cambia de ejercicio porque la máquina está
   * ocupada no quiere mil cuatrocientos, quiere los cuatro que valen.
   */
  readonly parecidosA = input<Exercise | null>(null);

  readonly recomendados = signal<Exercise[]>([]);
  readonly cargandoRecomendados = signal(false);

  private readonly dialogRef = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  readonly texto = signal('');
  readonly fuente = signal<Fuente>('todo');
  readonly parte = signal<string | null>(null);
  readonly categoria = signal<Category | null>(null);
  readonly equipo = signal<string | null>(null);
  readonly rejilla = signal(false);

  readonly items = signal<Exercise[]>([]);
  readonly total = signal(0);
  readonly cargando = signal(true);
  readonly trayendoMas = signal(false);
  readonly fallo = signal(false);
  readonly anuncio = signal('');

  readonly filtros = signal<FiltrosCatalogo>({ bodyParts: [], equipment: [] });
  readonly favoritos = signal<Set<string>>(new Set());

  readonly parteLabel = (valor: string) => enEspanol(PARTE_DEL_CUERPO, valor);
  readonly equipoLabel = (valor: string) => enEspanol(EQUIPO, valor);
  readonly categoriaLabel = CATEGORY_LABEL;

  /** Cada consulta lleva su offset: 0 sustituye la lista, cualquier otro la continúa. */
  private readonly consultas = new Subject<number>();
  private readonly tecleo = new Subject<void>();

  /** Los elegidos se enseñan tal cual: ya los tiene el padre, no hay que pedirlos. */
  readonly listaVisible = computed(() => {
    if (this.fuente() === 'elegidos') return this.yaElegidos();
    if (this.fuente() === 'recomendados') return this.recomendados();
    return this.items();
  });

  readonly idsElegidos = computed(() => new Set(this.yaElegidos().map((e) => e.id)));

  readonly quedanMas = computed(
    () => this.fuente() !== 'elegidos' && !this.cargando() && this.items().length < this.total(),
  );

  /** El contador del buscador dice sobre cuántos se está buscando de verdad. */
  readonly textoBuscador = computed(() => {
    const n = this.total();
    return n ? `Buscar entre ${n.toLocaleString('es-ES')} ejercicios…` : 'Buscar ejercicio…';
  });

  readonly hayFiltro = computed(
    () => !!this.texto().trim() || !!this.parte() || !!this.categoria() || !!this.equipo() || this.fuente() !== 'todo',
  );

  constructor() {
    // El debounce es solo para el texto: un chip es un toque y va directo. La
    // página en vuelo muere con switchMap al cambiar de filtro, así que nunca
    // se pega a una lista que ya no es la suya.
    merge(this.consultas, this.tecleo.pipe(debounceTime(ESPERA_TECLEO), map(() => 0)))
      .pipe(
        startWith(0),
        switchMap((offset) => {
          if (offset === 0) {
            this.cargando.set(true);
            this.trayendoMas.set(false);
            this.fallo.set(false);
          } else {
            this.trayendoMas.set(true);
          }
          return this.exercises.buscar(this.criterios(offset)).pipe(
            map((pagina) => ({ offset, pagina })),
            catchError(() => of({ offset, pagina: null })),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe(({ offset, pagina }) => {
        if (offset === 0) this.cargando.set(false);
        this.trayendoMas.set(false);

        if (!pagina) {
          if (offset === 0) {
            this.items.set([]);
            this.total.set(0);
            this.fallo.set(true);
          }
          return;
        }

        this.items.update((previos) => (offset === 0 ? pagina.items : [...previos, ...pagina.items]));
        this.total.set(pagina.total);
        this.recordarFavoritos(pagina.items);
      });

    this.exercises
      .filtros()
      .pipe(takeUntilDestroyed())
      .subscribe({ next: (f) => this.filtros.set(f), error: () => undefined });

    afterNextRender(() => {
      const dialog = this.dialogRef().nativeElement;
      if (!dialog.open) dialog.showModal();
    });
  }

  /*
   * Aquí y no en el constructor: cuando se construye el componente, Angular
   * todavía no le ha puesto las entradas, así que `parecidosA()` sería siempre
   * `null` y el buscador abriría por el catálogo entero.
   */
  ngOnInit(): void {
    const parecidosA = this.parecidosA();
    if (!parecidosA) return;

    // Las recomendaciones son una lista corta y cerrada: se piden una vez al
    // abrir y no tienen páginas ni filtros que las vuelvan a consultar.
    this.fuente.set('recomendados');
    this.cargandoRecomendados.set(true);
    this.exercises
      .parecidos(parecidosA.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (lista) => {
          this.recomendados.set(lista);
          this.cargandoRecomendados.set(false);
        },
        error: () => this.cargandoRecomendados.set(false),
      });
  }

  private criterios(offset: number): BusquedaEjercicios {
    return {
      q: this.texto(),
      category: this.categoria() ?? undefined,
      bodyPart: this.parte() ?? undefined,
      equipment: this.equipo() ?? undefined,
      soloFavoritos: this.fuente() === 'favoritos',
      limit: POR_PAGINA,
      offset,
    };
  }

  private recordarFavoritos(items: Exercise[]): void {
    const marcados = new Set(this.favoritos());
    for (const e of items) {
      if (e.favorito) marcados.add(e.id);
      else marcados.delete(e.id);
    }
    this.favoritos.set(marcados);
  }

  buscar(texto: string): void {
    this.texto.set(texto);
    this.tecleo.next();
  }

  elegirFuente(fuente: Fuente): void {
    this.fuente.set(fuente);
    // "Elegidos" y "Recomendados" son listas que ya están en memoria: pedirle
    // otra página al servidor para no enseñarla es trabajo tirado.
    if (fuente !== 'elegidos' && fuente !== 'recomendados') this.consultas.next(0);
  }

  elegirParte(valor: string | null): void {
    this.parte.set(this.parte() === valor ? null : valor);
    this.consultas.next(0);
  }

  elegirCategoria(valor: Category | null): void {
    this.categoria.set(this.categoria() === valor ? null : valor);
    this.consultas.next(0);
  }

  elegirEquipo(valor: string | null): void {
    this.equipo.set(this.equipo() === valor ? null : valor);
    this.consultas.next(0);
  }

  limpiar(): void {
    this.texto.set('');
    this.fuente.set('todo');
    this.parte.set(null);
    this.categoria.set(null);
    this.equipo.set(null);
    this.consultas.next(0);
  }

  /** La siguiente página se añade a la lista; no la sustituye. */
  traerMas(): void {
    if (this.trayendoMas() || !this.quedanMas()) return;
    this.consultas.next(this.items().length);
  }

  anadir(ejercicio: Exercise): void {
    this.elegido.emit(ejercicio);
    const n = this.yaElegidos().length + 1;
    this.anuncio.set(`${ejercicio.name} añadido. ${n} ${n === 1 ? 'ejercicio' : 'ejercicios'} en el entreno.`);
  }

  esFavorito(ejercicio: Exercise): boolean {
    return this.favoritos().has(ejercicio.id);
  }

  /**
   * La estrella se pinta antes de que conteste el servidor: marcar un favorito
   * no puede esperar a una conexión mala. Si falla, se deshace.
   */
  alternarFavorito(ejercicio: Exercise, evento: Event): void {
    evento.stopPropagation();

    const marcado = !this.esFavorito(ejercicio);
    this.pintarFavorito(ejercicio.id, marcado);

    this.exercises.marcarFavorito(ejercicio.id, marcado).subscribe({
      error: () => this.pintarFavorito(ejercicio.id, !marcado),
    });
  }

  private pintarFavorito(id: string, marcado: boolean): void {
    this.favoritos.update((previos) => {
      const copia = new Set(previos);
      if (marcado) copia.add(id);
      else copia.delete(id);
      return copia;
    });

    // Si se está mirando la lista de favoritos, el que se desmarca se va.
    if (!marcado && this.fuente() === 'favoritos') {
      this.items.update((previos) => previos.filter((e) => e.id !== id));
      this.total.update((n) => Math.max(0, n - 1));
    }
  }

  /** El músculo y el material, que es lo que distingue dos ejercicios parecidos. */
  subtitulo(ejercicio: Exercise): string {
    const musculo = enEspanol(MUSCULO, ejercicio.target) || ejercicio.muscleGroup || '';
    const material = enEspanol(EQUIPO, ejercicio.equipment);
    return [musculo, material].filter(Boolean).join(' · ');
  }

  cerrar(): void {
    this.cerrado.emit();
  }

  onCancelEvent(evento: Event): void {
    evento.preventDefault();
    this.cerrar();
  }
}
