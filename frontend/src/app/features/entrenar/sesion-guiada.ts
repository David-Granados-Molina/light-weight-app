import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChildren,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { Router } from '@angular/router';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { interval } from 'rxjs';
import { Sexo } from '../../core/models/auth.model';
import { Exercise, InputType } from '../../core/models/exercise.model';
import { SessionInput, SessionSet } from '../../core/models/session.model';
import {
  AddedExercise,
  SetEntry,
  WorkoutDraftStore,
} from '../../core/services/workout-draft.store';
import { RecordEjercicio, SessionService } from '../../core/services/session.service';
import { AuthService } from '../../core/services/auth.service';
import { ProgressService } from '../../core/services/progress.service';
import { ProgressData, ProgressSession } from '../../core/models/progress.model';
import { Pitidos } from '../../core/services/pitidos';
import {
  cifra,
  effectiveInputType,
  relativeDayLabel,
  shortDateLabel,
} from '../../core/utils/format';
import { enEspanol, EQUIPO, MUSCULO } from '../../core/models/catalogo-labels';
import { videoEmbedUrl } from '../../core/utils/video';
import { tramoDe } from '../../core/utils/superseries';
import { ResumenEntreno, resumirEntreno } from '../../core/utils/resumen-entreno';
import { BuscadorEjercicios } from '../../shared/components/buscador-ejercicios/buscador-ejercicios';
import { ConfirmDialog } from '../../shared/components/confirm-dialog/confirm-dialog';
import { DatePickerPopover } from '../../shared/components/date-picker-popover/date-picker-popover';
import { HojaInferior } from '../../shared/components/hoja-inferior/hoja-inferior';
import { MapaMuscular } from '../../shared/components/mapa-muscular/mapa-muscular';
import { clasificar, ETIQUETA } from '../../shared/components/mapa-muscular/musculos';
import { Region } from '../../shared/components/mapa-muscular/siluetas';
import { NumberWheel } from '../../shared/components/number-wheel/number-wheel';
import { Columna, columnasDe, formatearValor, planDe, reloj, valorDe } from './columnas';
import { Deslizable } from './deslizable';
import { DeslizaFicha, Rumbo } from './desliza-ficha';
import { ResumenFinal } from './resumen-final';

interface UltimaVez {
  date: string;
  sets: SessionSet[];
  inputTypeOverride: InputType | null;
}

/** Un músculo del entreno y las series que le tocan. */
/** Un músculo que toca el ejercicio, y si lo toca de lleno o de paso. */
interface MusculoSesion {
  clave: string;
  etiqueta: string;
  principal: boolean;
  /** `null` si la silueta no sabe dónde pintarlo, pero el ejercicio lo declara. */
  region: Region | null;
}

/** Una serie del último día, ya escrita, columna por columna. */
interface FilaUltima {
  numero: number;
  valores: string[];
}

/** Uno de los ejercicios que se alternan, tal y como lo pinta la cabecera. */
interface MiembroSuperserie {
  indice: number;
  nombre: string;
  esElDeAhora: boolean;
  hechas: number;
  series: number;
}

interface VistaSuperserie {
  posicion: number;
  total: number;
  miembros: MiembroSuperserie[];
}

/**
 * Todo lo que la ficha enseña de un ejercicio, resuelto de una vez.
 *
 * Junto y no en señales sueltas porque mientras se arrastra hay dos fichas en
 * pantalla, la de ahora y la de al lado, y unas señales que siempre miran al
 * índice actual no pueden servir a las dos a la vez.
 */
interface VistaFicha {
  indice: number;
  ejercicio: AddedExercise;
  columnas: Columna[];
  plan: string | null;
  mejor: string | null;
  video: SafeResourceUrl | null;
  /** La fecha de aquel día, que encabeza el bloque de "Última vez". */
  ultimaTexto: string | null;
  ultimaFilas: FilaUltima[];
  /** La superserie en la que cae, o `null` si el ejercicio va suelto. */
  superserie: VistaSuperserie | null;
}

/** Lo que se descansa cuando ni la rutina ni nadie dice otra cosa. */
const DESCANSO_POR_DEFECTO = 90;

/**
 * El entreno, ejercicio a ejercicio.
 *
 * Toda la pantalla gira alrededor de una idea: con el móvil en la mano, entre
 * serie y serie, solo hay sitio para un ejercicio. Lo demás —los otros
 * ejercicios, el reloj, el descanso— vive en los bordes y no estorba.
 *
 * El estado no es de este componente: vive en el borrador, que se guarda en el
 * navegador en cada cambio. Si el móvil se bloquea, se cierra la pestaña o se
 * cae la sesión a mitad de entreno, al volver está todo donde estaba.
 */
@Component({
  selector: 'app-sesion-guiada',
  imports: [
    BuscadorEjercicios,
    ConfirmDialog,
    DatePickerPopover,
    Deslizable,
    DeslizaFicha,
    HojaInferior,
    MapaMuscular,
    NgTemplateOutlet,
    NumberWheel,
    ResumenFinal,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './sesion-guiada.html',
  styleUrl: './sesion-guiada.css',
})
export class SesionGuiada {
  private readonly draft = inject(WorkoutDraftStore);
  private readonly sessionService = inject(SessionService);
  private readonly router = inject(Router);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly destroyRef = inject(DestroyRef);
  private readonly pitidos = inject(Pitidos);
  private readonly progressService = inject(ProgressService);
  private readonly authService = inject(AuthService);

  /** Qué silueta dibuja el mapa muscular. */
  readonly sexo = computed<Sexo>(() => this.authService.currentUser()?.sex ?? 'no_indicado');

  readonly reloj = reloj;
  readonly formatearValor = formatearValor;
  readonly valorDe = valorDe;
  readonly musculoLabel = (valor: string | null | undefined) => enEspanol(MUSCULO, valor);
  readonly equipoLabel = (valor: string | null | undefined) => enEspanol(EQUIPO, valor);

  readonly ejercicios = this.draft.added;
  readonly indice = this.draft.indiceActual;
  readonly notas = this.draft.notas;

  readonly buscadorAbierto = signal(false);
  readonly calentamientoAbierto = signal(false);
  readonly confirmarQuitar = signal(false);
  readonly menuEjercicio = signal(false);
  readonly confirmarSustituir = signal(false);
  /** Con el buscador en modo recambio, el ejercicio al que se le busca sitio. */
  readonly sustituyendo = signal<AddedExercise | null>(null);
  readonly historialAbierto = signal(false);
  readonly historial = signal<ProgressData | null>(null);
  readonly cargandoHistorial = signal(false);
  readonly falloHistorial = signal(false);
  readonly notaAbierta = signal(false);
  readonly musculosAbiertos = signal(false);
  /**
   * Si el dibujo del ejercicio se ve o está plegado.
   *
   * Abierto de entrada, porque la primera vez que se hace un ejercicio
   * mirarlo es el motivo de que esté ahí. Se pliega a mano y así sigue
   * mientras dure el entreno: al quinto ejercicio ya nadie mira el dibujo y
   * esos 190 px son los que separan las series del borde de la pantalla.
   * No se guarda en el borrador a propósito: es cómo se está mirando la
   * pantalla ahora, no parte del entreno que se apunta.
   */
  readonly previaAbierta = signal(true);
  readonly confirmarFin = signal(false);
  readonly confirmarDescartar = signal(false);
  readonly confirmarSalir = signal(false);
  readonly calendarioAbierto = signal(false);

  readonly hoyIso = new Date().toLocaleDateString('sv-SE');

  /** Con qué fecha se guardará el entreno: por defecto, la de hoy. */
  readonly fechaSesion = computed(() => this.draft.selectedDate() ?? this.hoyIso);

  readonly fechaLabel = computed(() => {
    const iso = this.fechaSesion();
    if (iso === this.hoyIso) return 'Hoy';

    const texto = new Date(`${iso}T00:00:00`).toLocaleDateString('es-ES', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    });
    return texto.charAt(0).toUpperCase() + texto.slice(1);
  });
  readonly guardando = signal(false);

  /** Qué fila tiene abierto su menú de opciones, si alguna. */
  readonly menuSerie = signal<number | null>(null);

  /** Lo que se cuenta a quien no mira la pantalla. Se lee, no se ve. */
  readonly aviso = signal('');
  readonly avisoUrgente = signal('');
  /** `null` mientras no haya fallado; luego, si se puede reintentar o no. */
  readonly errorAlGuardar = signal<'red' | 'rechazado' | null>(null);

  /**
   * Lo que se acaba de guardar, mientras el resumen final está abierto.
   *
   * Se calcula antes de vaciar el borrador y se queda aquí: el diálogo lo sigue
   * enseñando cuando ya no hay entreno del que sacarlo.
   */
  readonly resumenFinal = signal<ResumenEntreno | null>(null);

  /**
   * El instante que leen todos los relojes de la pantalla. Lo mueve un único
   * tic de un segundo para que el cronómetro de arriba y el descanso de abajo
   * no puedan desacompasarse.
   */
  private readonly ahora = signal(Date.now());

  readonly descansoFin = this.draft.descansoFin;
  readonly descansoPausadoEn = this.draft.descansoPausadoEn;
  private readonly descansoTotal = signal(DESCANSO_POR_DEFECTO);

  private readonly ultimaVez = signal<Record<string, UltimaVez | null>>({});
  private readonly records = signal<Record<string, RecordEjercicio>>({});

  readonly actual = computed<AddedExercise | null>(() => this.ejercicios()[this.indice()] ?? null);

  readonly columnas = computed<Columna[]>(() => {
    const ejercicio = this.actual();
    return ejercicio ? columnasDe(effectiveInputType(ejercicio)) : [];
  });

  /** La ficha que se está haciendo. */
  readonly vista = computed(() => this.vistaDe(this.indice()));

  /**
   * La ficha de al lado mientras dura el arrastre, con el índice congelado.
   *
   * Guardado y no calculado a partir del actual: al completarse el gesto el
   * índice ya ha cambiado, y una vecina relativa pasaría de golpe al ejercicio
   * de después justo en el cuadro en el que se la está mirando.
   */
  private readonly vecina = signal<{ indice: number; rumbo: Rumbo } | null>(null);

  readonly vistaVecina = computed(() => {
    const vecina = this.vecina();
    return vecina ? this.vistaDe(vecina.indice) : null;
  });

  readonly rumboVecina = computed(() => this.vecina()?.rumbo ?? null);

  /** La directiva del arrastre pide montar la ficha de ese lado, o quitarla. */
  pedirVecina(rumbo: Rumbo | null): void {
    this.vecina.set(rumbo === null ? null : { indice: this.indice() + rumbo, rumbo });
  }

  private vistaDe(indice: number): VistaFicha | null {
    const ejercicio = this.ejercicios()[indice];
    if (!ejercicio) return null;

    const columnas = columnasDe(effectiveInputType(ejercicio));
    const previa = this.ultimaVez()[ejercicio.exercise.id];

    return {
      indice,
      ejercicio,
      columnas,
      plan:
        ejercicio.targetSets && ejercicio.targetRepsMin
          ? planDe(ejercicio.targetSets, ejercicio.targetRepsMin, ejercicio.targetRepsMax)
          : null,
      mejor: this.mejorDe(ejercicio),
      video: this.videoDe(ejercicio),
      ultimaTexto: previa?.sets.length ? relativeDayLabel(previa.date) : null,
      ultimaFilas: previa?.sets.length ? this.filasDe(previa.sets, columnas) : [],
      superserie: this.superserieDe(indice),
    };
  }

  readonly transcurrido = computed(() => {
    const desde = this.draft.comenzadoEn();
    if (!desde) return 0;
    return Math.max(0, Math.floor((this.ahora() - new Date(desde).getTime()) / 1000));
  });

  readonly seriesHechas = computed(() =>
    this.ejercicios().reduce((total, e) => total + e.sets.filter((s) => s.hecha).length, 0),
  );

  readonly seriesTotales = computed(() =>
    this.ejercicios().reduce((total, e) => total + e.sets.length, 0),
  );

  /**
   * Lo que lleva hecho el entreno entero, de 0 a 100.
   *
   * Series y no kilos: el entreno de hoy puede ser más ligero que el de ayer y
   * seguir estando a la mitad, y una barra de kilos en un día de técnica o de
   * peso corporal no se movería nunca.
   */
  readonly progreso = computed(() => {
    const totales = this.seriesTotales();
    return totales ? Math.round((this.seriesHechas() / totales) * 100) : 0;
  });

  /**
   * El último registro de este ejercicio, serie a serie.
   *
   * En las mismas columnas que la hoja de hoy y en el mismo orden: así se ve de
   * un vistazo si aquel día se subió peso en la tercera o se cayó de reps en la
   * última. Una línea corrida de "57,5 kg×10 · 57,5 kg×10 · 60 kg×8" dice lo
   * mismo y no se lee: hay que contar separadores para saber de qué serie habla
   * cada número.
   */
  private filasDe(sets: SessionSet[], columnas: Columna[]): FilaUltima[] {
    return sets.map((serie, i) => ({
      numero: i + 1,
      valores: columnas.map((columna) => {
        const valor = serie[columna.campo];
        return valor === null || valor === undefined
          ? '–'
          : formatearValor(valor, columna.decimales);
      }),
    }));
  }

  private mejorDe(ejercicio: AddedExercise): string | null {
    const record = this.records()[ejercicio.exercise.id];
    if (!record) return null;

    const modo = effectiveInputType(ejercicio);
    if (modo === 'min' || modo === 'tiempo') return record.tiempo ? `${record.tiempo} s` : null;
    if (record.peso) return `${formatearValor(record.peso, 2)} kg`;
    return record.reps ? `${record.reps} reps` : null;
  }

  /**
   * Qué músculos toca el ejercicio que se está haciendo, y cuántas series le
   * quedan a cada uno.
   *
   * Solo el de ahora y no el entreno entero: pintada la sesión completa, la
   * silueta salía medio cuerpo en color hiciera uno lo que hiciera, y entre
   * serie y serie lo que se mira es qué se está trabajando en este momento.
   *
   * El principal y los secundarios cuentan igual: la lista contesta a qué
   * toca este ejercicio, no a cuánto.
   */
  readonly musculosSesion = computed<MusculoSesion[]>(() => {
    const ejercicio = this.actual();
    if (!ejercicio) return [];

    const primero = this.principalesDe(ejercicio);
    const luego = this.secundariosDe(ejercicio);

    const fila = (region: Region, principal: boolean): MusculoSesion => ({
      clave: region,
      etiqueta: ETIQUETA[region],
      principal,
      region,
    });
    const suelto = (nombre: string, principal: boolean): MusculoSesion => ({
      clave: `?${nombre}`,
      etiqueta: nombre,
      principal,
      region: null,
    });
    const porNombre = (a: MusculoSesion, b: MusculoSesion) =>
      a.etiqueta.localeCompare(b.etiqueta, 'es');

    const secundarias = [...luego.regiones].filter((r) => !primero.regiones.has(r));
    const sueltosSecundarios = luego.sinMapear.filter((n) => !primero.sinMapear.includes(n));

    return [
      ...[...primero.regiones].map((r) => fila(r, true)).sort(porNombre),
      ...primero.sinMapear.map((n) => suelto(n, true)).sort(porNombre),
      ...secundarias.map((r) => fila(r, false)).sort(porNombre),
      ...sueltosSecundarios.map((n) => suelto(n, false)).sort(porNombre),
    ];
  });

  /** Los que mueve el ejercicio de verdad: a color lleno en la silueta. */
  readonly musculosTrabajados = computed(() =>
    this.musculosSesion()
      .filter((musculo) => musculo.principal && musculo.region)
      .map((musculo) => musculo.region as Region),
  );

  /** Los que acompañan: el mismo color, apagado. */
  readonly musculosPendientes = computed(() =>
    this.musculosSesion()
      .filter((musculo) => !musculo.principal && musculo.region)
      .map((musculo) => musculo.region as Region),
  );

  /**
   * Sin `target` ni `primaryMuscles` no se queda todo en secundario.
   *
   * Las fichas que se crea uno en la galería solo rellenan la lista de
   * músculos, sin decir cuál manda: ahí, lo que haya escrito es lo que trabaja
   * el ejercicio, y pintarlo todo en apagado diría que no trabaja nada.
   */
  private principalesDe(ejercicio: AddedExercise) {
    const { target, primaryMuscles, secondaryMuscles } = ejercicio.exercise;
    const declarados = clasificar([target, ...(primaryMuscles ?? [])]);
    if (declarados.regiones.size || declarados.sinMapear.length) return declarados;

    return clasificar(secondaryMuscles ?? []);
  }

  private secundariosDe(ejercicio: AddedExercise) {
    const { target, primaryMuscles, secondaryMuscles } = ejercicio.exercise;
    const declarados = clasificar([target, ...(primaryMuscles ?? [])]);
    if (!declarados.regiones.size && !declarados.sinMapear.length) {
      return { regiones: new Set<Region>(), sinMapear: [] as string[] };
    }

    return clasificar(secondaryMuscles ?? []);
  }

  readonly calentamiento = this.draft.calentamiento;

  readonly videoCalentamiento = computed(() => {
    const embed = videoEmbedUrl(this.calentamiento()?.videoUrl);
    return embed ? this.sanitizer.bypassSecurityTrustResourceUrl(embed) : null;
  });

  private videoDe(ejercicio: AddedExercise): SafeResourceUrl | null {
    const embed = videoEmbedUrl(ejercicio.videoUrl);
    return embed ? this.sanitizer.bypassSecurityTrustResourceUrl(embed) : null;
  }

  readonly descansoRestante = computed(() => {
    const fin = this.descansoFin();
    if (fin === null) return null;

    const pausado = this.descansoPausadoEn();
    return Math.max(0, Math.ceil((fin - (pausado ?? this.ahora())) / 1000));
  });

  readonly yaElegidos = computed(() => this.ejercicios().map((e) => e.exercise));

  readonly descansoTerminado = computed(() => this.descansoRestante() === 0);

  /**
   * Cuánto queda, de cero a uno, para la línea que cruza la barra.
   *
   * Se guarda el total aparte porque los botones de ±15s mueven el final: sin
   * un techo al que comparar, añadir tiempo encogería la línea en vez de
   * alargarla.
   */
  readonly descansoFraccion = computed(() => {
    const quedan = this.descansoRestante();
    const total = this.descansoTotal();
    return quedan === null || total <= 0 ? 0 : Math.min(1, quedan / total);
  });

  private readonly titulosDeFicha = viewChildren<ElementRef<HTMLElement>>('tituloEjercicio');
  private readonly numerosDeSerie = viewChildren<ElementRef<HTMLButtonElement>>('numSerie');

  /**
   * Los de la ficha de verdad, no los de la vecina.
   *
   * Mientras se arrastra hay dos fichas montadas con los mismos marcadores, y
   * la de al lado es decorado: darle el foco a algo suyo sería mandarlo a un
   * sitio que desaparece en cuanto acaba el gesto.
   */
  private soloDeLaFicha<T extends HTMLElement>(refs: readonly ElementRef<T>[]): T[] {
    return refs.map((ref) => ref.nativeElement).filter((e) => !e.closest('.ficha-vecina'));
  }
  private readonly injector = inject(Injector);

  /** Para devolverle el foco al cerrar lo que se abrió desde él. */
  private abrioElBuscador: HTMLElement | null = null;

  constructor() {
    // Idempotente, y hay que llamarlo siempre: un entreno empezado antes de que
    // existiera el clientId tiene hora pero no identificador, y sin él volver a
    // darle a Terminar tras un fallo de red lo apuntaría dos veces.
    this.draft.comenzar();

    // El calentamiento se enseña solo, y una vez: es lo primero del entreno y
    // dejarlo detrás de un botón es garantizar que nadie lo lea.
    if (this.calentamiento() && !this.draft.calentamientoVisto()) {
      this.calentamientoAbierto.set(true);
      this.draft.calentamientoVisto.set(true);
    }

    // Un solo tic para todo: el cronómetro de arriba y el descanso de abajo
    // leen el mismo instante, así que no pueden ir desacompasados.
    interval(1000)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.ahora.set(Date.now()));

    this.traerHistorico();

    // Que el descanso acabe mirando el móvil es optativo: en un gimnasio el
    // teléfono está en el banco. Se avisa una sola vez al cruzar el cero.
    let yaAvisado = false;
    effect(() => {
      if (!this.descansoTerminado()) {
        yaAvisado = false;
        return;
      }
      if (yaAvisado) return;

      yaAvisado = true;
      this.avisoUrgente.set('Descanso terminado.');
      this.pitidos.final();
      navigator.vibrate?.([120, 60, 120]);
    });

    /*
     * Los tres últimos segundos se oyen antes de que se acaben: con el móvil
     * en el banco, un aviso que llega justo al cero no da tiempo a colocarse.
     * Se guarda el último segundo pitado porque el efecto se vuelve a correr
     * por cualquier señal que lea, no solo por el tic del reloj.
     */
    let ultimoPitado: number | null = null;
    effect(() => {
      const quedan = this.descansoRestante();
      if (quedan === null || this.descansoPausadoEn() !== null) {
        ultimoPitado = null;
        return;
      }
      if (quedan === ultimoPitado) return;

      ultimoPitado = quedan;
      if (quedan > 0 && quedan <= 3) this.pitidos.cuentaAtras();
    });
  }

  /**
   * Sin lista, el histórico de todos los ejercicios del entreno: es lo que hace
   * falta al entrar. Con lista, solo los que se piden, porque añadir el octavo
   * ejercicio no es motivo para volver a consultar los siete que ya están.
   */
  private traerHistorico(soloEstos?: string[]): void {
    const ids = soloEstos ?? this.ejercicios().map((e) => e.exercise.id);
    if (!ids.length) return;

    this.sessionService.getLastByExercises(ids).subscribe({
      next: (previas) => this.ultimaVez.update((previo) => ({ ...previo, ...previas })),
      error: () => undefined,
    });

    this.sessionService.getRecords(ids).subscribe({
      next: (topes) => this.records.update((previo) => ({ ...previo, ...topes })),
      error: () => undefined,
    });
  }

  /* --- Superseries -------------------------------------------------------- */

  private grupoDe(indice: number): number[] {
    return tramoDe(this.ejercicios(), indice);
  }

  /** La superserie en la que cae ese ejercicio, o `null` si va solo. */
  private superserieDe(indice: number): VistaSuperserie | null {
    const indices = this.grupoDe(indice);
    if (indices.length < 2) return null;

    const lista = this.ejercicios();
    return {
      posicion: indices.indexOf(indice) + 1,
      total: indices.length,
      miembros: indices.map((i) => ({
        indice: i,
        nombre: lista[i].exercise.name,
        esElDeAhora: i === indice,
        hechas: this.hechasDe(lista[i]),
        series: lista[i].sets.length,
      })),
    };
  }

  /* --- Moverse por los ejercicios ---------------------------------------- */

  irA(indice: number): void {
    if (indice < 0 || indice >= this.ejercicios().length) return;

    this.menuSerie.set(null);
    this.indice.set(indice);
  }

  anterior(): void {
    this.irA(this.indice() - 1);
  }

  siguiente(): void {
    this.irA(this.indice() + 1);
  }

  hechasDe(ejercicio: AddedExercise): number {
    return ejercicio.sets.filter((s) => s.hecha).length;
  }

  /* --- Las series --------------------------------------------------------- */

  private cambiarSeries(cambio: (series: SetEntry[]) => SetEntry[]): void {
    const indice = this.indice();
    this.ejercicios.update((lista) =>
      lista.map((ejercicio, i) =>
        i === indice ? { ...ejercicio, sets: cambio(ejercicio.sets) } : ejercicio,
      ),
    );
  }

  /** Lo que devuelve la rueda. El objeto de la serie se reconstruye, nunca se toca. */
  fijar(indiceSerie: number, columna: Columna, valor: number | null): void {
    this.cambiarSeries((series) =>
      series.map((serie, i) =>
        i === indiceSerie ? { ...serie, [columna.campo]: valor ?? undefined } : serie,
      ),
    );
  }

  /**
   * Marcar una serie arranca el descanso; desmarcarla lo corta. Es la señal más
   * clara de que esa serie se acabó, y evita tener que darle a un botón aparte.
   */
  marcar(indiceSerie: number): void {
    // El navegador solo deja sonar audio nacido de un gesto, y este es el gesto
    // que arranca el descanso cuyos pitidos van a sonar.
    this.pitidos.preparar();

    const estaba = this.actual()?.sets[indiceSerie]?.hecha ?? false;
    const campos = this.columnas().map((c) => c.campo);

    this.cambiarSeries((series) =>
      series.map((serie, i) => {
        if (i !== indiceSerie) return serie;
        if (estaba) return { ...serie, hecha: false };

        // Lo que se ve en la fila es lo que se guarda: un cero sin tocar es un
        // cero de verdad, no un hueco. Si no, marcar sin teclear no apunta nada.
        const concreta: SetEntry = { ...serie, hecha: true };
        for (const campo of campos) concreta[campo] ??= 0;
        return concreta;
      }),
    );

    if (estaba) return this.saltarDescanso();

    // En superserie no se descansa entre los dos: se pasa al compañero y el
    // descanso espera a que caiga el último de la pareja. Al acabarlo se
    // vuelve al primero, que es por donde sigue la siguiente vuelta.
    const grupo = this.grupoDe(this.indice());
    const posicion = grupo.indexOf(this.indice());
    if (posicion < grupo.length - 1) return this.irA(grupo[posicion + 1]);

    this.arrancarDescanso();
    if (grupo.length > 1) this.irA(grupo[0]);
  }

  anadirSerie(): void {
    // La nueva parte de la última: en un entreno la serie siguiente casi
    // siempre se parece a la anterior, y repetir los números cansa.
    this.cambiarSeries((series) => {
      const ultima = series[series.length - 1];
      return [...series, ultima ? { ...ultima, hecha: false } : {}];
    });
  }

  alternarMenu(indiceSerie: number): void {
    this.menuSerie.update((abierto) => (abierto === indiceSerie ? null : indiceSerie));
  }

  /**
   * Devuelve el foco al número de una fila cuando la lista ya se ha repintado.
   * Sin esto, usar el menú deja el foco en el botón que acaba de desaparecer y
   * el navegador lo manda al principio de la página.
   */
  private enfocarSerie(indiceSerie: number): void {
    afterNextRender(
      () => {
        const botones = this.soloDeLaFicha(this.numerosDeSerie());
        botones[Math.min(indiceSerie, botones.length - 1)]?.focus();
      },
      { injector: this.injector },
    );
  }

  borrarSerie(indiceSerie: number): void {
    if ((this.actual()?.sets.length ?? 0) < 2) return;

    this.menuSerie.set(null);
    this.cambiarSeries((series) => series.filter((_, i) => i !== indiceSerie));
    this.aviso.set(`Serie ${indiceSerie + 1} borrada.`);
    this.enfocarSerie(indiceSerie);
  }

  /** Copiar pega los mismos números en la siguiente, creándola si no la hay. */
  copiarSerie(indiceSerie: number): void {
    this.menuSerie.set(null);
    this.aviso.set(`Serie ${indiceSerie + 1} copiada abajo.`);
    this.enfocarSerie(indiceSerie + 1);

    this.cambiarSeries((series) => {
      const copia = { ...series[indiceSerie], hecha: false };
      const siguiente = indiceSerie + 1;

      if (siguiente >= series.length) return [...series, copia];
      return series.map((serie, i) => (i === siguiente ? copia : serie));
    });
  }

  /* --- Descanso ----------------------------------------------------------- */

  private arrancarDescanso(): void {
    const segundos = this.actual()?.restSeconds || DESCANSO_POR_DEFECTO;
    this.descansoPausadoEn.set(null);
    this.descansoTotal.set(segundos);
    this.descansoFin.set(Date.now() + segundos * 1000);
  }

  ajustarDescanso(segundos: number): void {
    const fin = this.descansoFin();
    if (fin === null) return;

    const nuevo = Math.max(Date.now(), fin + segundos * 1000);
    this.descansoTotal.update((total) => Math.max(total, Math.ceil((nuevo - Date.now()) / 1000)));
    this.descansoFin.set(nuevo);
  }

  alternarPausa(): void {
    const pausado = this.descansoPausadoEn();
    const fin = this.descansoFin();
    if (fin === null) return;

    if (pausado === null) return this.descansoPausadoEn.set(Date.now());

    // Al reanudar se devuelve el tiempo que estuvo parado, que si no se perdería.
    this.descansoFin.set(fin + (Date.now() - pausado));
    this.descansoPausadoEn.set(null);
  }

  saltarDescanso(): void {
    this.descansoFin.set(null);
    this.descansoPausadoEn.set(null);
  }

  /* --- Lo que se abre encima ---------------------------------------------- */

  abrirBuscador(evento: Event): void {
    // El buscador se saca del DOM con `@if`, así que el navegador no devuelve el
    // foco a solas: hay que acordarse de quién lo abrió.
    this.abrioElBuscador = evento.currentTarget as HTMLElement | null;
    this.buscadorAbierto.set(true);
  }

  cerrarBuscador(): void {
    this.buscadorAbierto.set(false);
    this.abrioElBuscador?.focus();
    this.abrioElBuscador = null;
  }

  cerrarMusculos(): void {
    this.musculosAbiertos.set(false);
  }

  alternarPrevia(): void {
    this.previaAbierta.update((abierta) => !abierta);
  }

  cerrarNota(): void {
    this.notaAbierta.set(false);
  }

  cerrarCalentamiento(): void {
    this.calentamientoAbierto.set(false);
  }

  /* --- Añadir y quitar ejercicios ----------------------------------------- */

  anadirEjercicio(exercise: Exercise): void {
    if (this.ejercicios().some((e) => e.exercise.id === exercise.id)) return;

    this.ejercicios.update((lista) => [...lista, { exercise, sets: [{}] }]);
    this.indice.set(this.ejercicios().length - 1);
    this.traerHistorico([exercise.id]);
  }

  /**
   * La línea de progreso del historial, dibujada a mano.
   *
   * Un `<path>` de treinta caracteres en vez de Chart.js: la librería pesa
   * novecientos kilobytes y aquí solo hace falta ver si la línea sube. La
   * pantalla de Progreso, que sí tiene ejes y tooltips, se la sigue quedando.
   */
  readonly lineaProgreso = computed(() => {
    const puntos = this.historial()?.points ?? [];
    if (puntos.length < 2) return null;

    const valores = puntos.map((punto) => punto.value);
    const minimo = Math.min(...valores);
    const maximo = Math.max(...valores);
    // Una línea plana se dibuja en el medio y no pegada al borde de arriba.
    const rango = maximo - minimo || 1;
    const ANCHO = 100;
    const ALTO = 30;

    const d = puntos
      .map((punto, i) => {
        const x = (i / (puntos.length - 1)) * ANCHO;
        const y = ALTO - ((punto.value - minimo) / rango) * ALTO;
        return `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');

    return { d, minimo, maximo };
  });

  /** Los días que se hizo este ejercicio, del más reciente al más antiguo. */
  readonly diasDelHistorial = computed(() => {
    const datos = this.historial();
    if (!datos?.sessions?.length) return [];

    return [...datos.sessions]
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((sesion) => {
        const cuando = relativeDayLabel(sesion.date);
        const fecha = shortDateLabel(sesion.date);
        return {
          id: sesion.sessionId,
          cuando,
          // Un día viejo ya se nombra por su fecha: repetirla debajo en otro
          // formato es la misma información dos veces.
          fecha: fecha === cuando || cuando.includes('/') ? null : fecha,
          detalle: resumirDia(sesion),
        };
      });
  });

  /* --- El menú del ejercicio ---------------------------------------------- */

  /**
   * Cambiar de ejercicio sin cambiar de entreno: la máquina está ocupada, el
   * hombro se queja, da igual. Si ya hay series marcadas se pregunta antes,
   * porque el recambio se las lleva por delante.
   */
  pedirSustituir(): void {
    this.menuEjercicio.set(false);
    const ejercicio = this.actual();
    if (!ejercicio) return;

    if (this.hechasDe(ejercicio) > 0) return this.confirmarSustituir.set(true);
    this.sustituyendo.set(ejercicio);
  }

  empezarSustitucion(): void {
    this.confirmarSustituir.set(false);
    this.sustituyendo.set(this.actual());
  }

  cerrarSustitucion(): void {
    this.sustituyendo.set(null);
  }

  /**
   * El recambio hereda cuántas series tocaban y nada más.
   *
   * Los kilos no se traen: ochenta en press de banca no son ochenta en press
   * inclinado, y arrastrarlos invita a darle a la casilla sin mirar. El plan de
   * la rutina sí se queda —cuatro series siguen siendo cuatro series— y con él
   * el descanso, que es del hueco del entreno y no del movimiento.
   */
  sustituirEjercicio(exercise: Exercise): void {
    const indice = this.indice();
    const anterior = this.ejercicios()[indice];
    this.sustituyendo.set(null);
    if (!anterior) return;

    if (this.ejercicios().some((e, i) => i !== indice && e.exercise.id === exercise.id)) {
      this.aviso.set(`${exercise.name} ya está en el entreno.`);
      return;
    }

    this.ejercicios.update((lista) =>
      lista.map((ejercicio, i) =>
        i === indice
          ? {
              ...ejercicio,
              exercise,
              inputTypeOverride: null,
              note: undefined,
              sets: ejercicio.sets.map(() => ({})),
            }
          : ejercicio,
      ),
    );

    this.menuSerie.set(null);
    this.aviso.set(`${anterior.exercise.name} cambiado por ${exercise.name}.`);
    this.traerHistorico([exercise.id]);
    this.soloDeLaFicha(this.titulosDeFicha())[0]?.focus();
  }

  /* --- El historial del ejercicio ------------------------------------------ */

  abrirHistorial(): void {
    this.menuEjercicio.set(false);
    const ejercicio = this.actual();
    if (!ejercicio) return;

    this.historialAbierto.set(true);
    this.historial.set(null);
    this.falloHistorial.set(false);
    this.cargandoHistorial.set(true);

    this.progressService
      .getProgress(ejercicio.exercise.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (datos) => {
          this.historial.set(datos);
          this.cargandoHistorial.set(false);
        },
        error: () => {
          this.falloHistorial.set(false);
          this.cargandoHistorial.set(false);
          this.falloHistorial.set(true);
        },
      });
  }

  cerrarHistorial(): void {
    this.historialAbierto.set(false);
  }

  pedirQuitar(): void {
    this.menuEjercicio.set(false);
    this.confirmarQuitar.set(true);
  }

  quitarEjercicio(): void {
    this.confirmarQuitar.set(false);
    const indice = this.indice();
    const quitado = this.ejercicios()[indice]?.exercise.name ?? 'El ejercicio';

    this.ejercicios.update((lista) => lista.filter((_, i) => i !== indice));
    this.indice.set(Math.max(0, Math.min(indice, this.ejercicios().length - 1)));
    this.menuSerie.set(null);
    this.aviso.set(`${quitado} quitado del entreno.`);

    // Sin esto el foco se cae al body y hay que volver a recorrer toda la
    // cabecera de la app para llegar a cualquier sitio.
    this.soloDeLaFicha(this.titulosDeFicha())[0]?.focus();
  }

  /**
   * Se llama en cada tecla, no al darle a "Listo": la hoja se cierra tocando
   * fuera, y antes eso borraba media nota escrita. Es además lo que hace el
   * resto de la pantalla, donde cada cambio se persiste al momento.
   */
  escribirNota(texto: string): void {
    this.notas.set(texto.trim() || null);
  }

  /* --- Terminar ----------------------------------------------------------- */

  pedirFin(): void {
    this.confirmarFin.set(true);
  }

  salir(): void {
    this.router.navigate(['/inicio']);
  }

  /** Cerrar el resumen es irse: el entreno ya está guardado y aquí no queda nada. */
  cerrarResumen(): void {
    this.resumenFinal.set(null);
    this.salir();
  }

  /*
   * Tirar el entreno pide su propia confirmación en vez de hacerlo desde la de
   * terminar: lo que se va no se recupera, y los dos botones viven a un dedo de
   * distancia en el mismo diálogo.
   */
  pedirDescartar(): void {
    this.confirmarFin.set(false);
    this.confirmarDescartar.set(true);
  }

  descartar(): void {
    this.confirmarDescartar.set(false);
    this.draft.reset();
    this.router.navigate(['/inicio']);
  }

  elegirDia(iso: string): void {
    this.calendarioAbierto.set(false);
    this.draft.selectedDate.set(iso);
  }

  terminar(): void {
    this.confirmarFin.set(false);

    const ejercicios = this.ejercicios();
    if (!ejercicios.length) return this.salir();
    // Irse con el POST en vuelo deja al usuario sin ver si falló.
    if (this.guardando()) return;

    const comenzadoEn = this.draft.comenzadoEn();
    // El cronómetro sigue corriendo: leído una sola vez, lo que se guarda y lo
    // que dice el resumen no pueden salir con un segundo de diferencia.
    const duracionSec = this.transcurrido();
    const fechaIso = this.fechaSesion();

    const input: SessionInput = {
      date: fechaIso,
      category: masFrecuente(ejercicios.map((e) => e.exercise.category)),
      type: masFrecuente(ejercicios.map((e) => e.exercise.type)),
      routineId: this.draft.selectedRoutineId(),
      notes: this.notas(),
      startedAt: comenzadoEn,
      durationSec: duracionSec,
      clientId: this.draft.clientId(),
      exercises: ejercicios.map((e) => ({
        exerciseId: e.exercise.id,
        note: e.note ?? null,
        inputTypeOverride: e.inputTypeOverride ?? null,
        supersetGroup: e.supersetGroup ?? null,
        sets: e.sets.map((s, i) => ({
          setNumber: i + 1,
          weight: s.weight ?? null,
          reps: s.reps ?? null,
          time: s.time ?? null,
        })),
      })),
    };

    // Armado aquí y no al volver el POST: así `reset()`, que se lleva por
    // delante los ejercicios y el instante de empezar, no puede alcanzarlo por
    // mucho que alguien reordene lo de abajo.
    const resumen = resumirEntreno({ ejercicios, fechaIso, comenzadoEn, duracionSec });

    this.guardando.set(true);
    this.errorAlGuardar.set(null);
    this.sessionService.create(input).subscribe({
      next: () => {
        this.draft.committed.set(true);
        this.draft.reset();
        this.guardando.set(false);
        this.resumenFinal.set(resumen);
      },
      error: (err: unknown) => {
        this.guardando.set(false);
        // Un 400 es un cuerpo que no va a colar nunca: invitar a reintentar deja
        // al usuario dándole a Terminar con un entreno que no se puede guardar.
        this.errorAlGuardar.set(
          err instanceof HttpErrorResponse && err.status === 400 ? 'rechazado' : 'red',
        );
      },
    });
  }
}

/**
 * Lo que se hizo un día, en una línea que se lee.
 *
 * Con las cuatro series iguales se escriben una vez multiplicadas, que es como
 * se dice en voz alta: "cuatro por ciento cinco por ocho". Cuando no lo son, la
 * lista entera sería un rosario de números separados por puntos que hay que
 * contar para entender, así que se resume por el tope, que es lo que se
 * recuerda de aquel día.
 */
function resumirDia(sesion: ProgressSession): string {
  const series = sesion.sets.length;
  if (!series) return 'sin series';

  const primera = sesion.sets[0];
  const todasIguales = sesion.sets.every(
    (serie) =>
      serie.weight === primera.weight && serie.reps === primera.reps && serie.time === primera.time,
  );

  if (todasIguales) {
    const partes = [`${series}`];
    if (primera.weight) partes.push(`${cifra(primera.weight, 2)} kg`);
    if (primera.reps) partes.push(`${primera.reps}`);
    if (primera.time) partes.push(`${primera.time}s`);
    return partes.join(' × ');
  }

  const cola = sesion.maxWeight
    ? `máx ${cifra(sesion.maxWeight, 2)} kg`
    : sesion.totalReps
      ? `${sesion.totalReps} reps`
      : `${sesion.totalTime}s`;
  return `${series} series · ${cola}`;
}

/**
 * De qué va el entreno, según lo que más se ha hecho en él.
 *
 * Antes se cogía del primer ejercicio, y así quitar el press de banca porque la
 * máquina estaba ocupada dejaba el entreno de empuje guardado como el core de
 * la plancha que pasaba a ser la primera.
 */
function masFrecuente<T extends string>(valores: T[]): T {
  const cuenta = new Map<T, number>();
  for (const valor of valores) cuenta.set(valor, (cuenta.get(valor) ?? 0) + 1);

  return [...cuenta.entries()].reduce((mejor, actual) =>
    actual[1] > mejor[1] ? actual : mejor,
  )[0];
}
