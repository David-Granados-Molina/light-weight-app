import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { DomSanitizer } from '@angular/platform-browser';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { interval } from 'rxjs';
import { Exercise, InputType } from '../../core/models/exercise.model';
import { SessionInput, SessionSet } from '../../core/models/session.model';
import { AddedExercise, SetEntry, WorkoutDraftStore } from '../../core/services/workout-draft.store';
import { RecordEjercicio, SessionService } from '../../core/services/session.service';
import { effectiveInputType, formatSets, relativeDayLabel } from '../../core/utils/format';
import { enEspanol, EQUIPO, MUSCULO } from '../../core/models/catalogo-labels';
import { videoEmbedUrl } from '../../core/utils/video';
import { BuscadorEjercicios } from '../../shared/components/buscador-ejercicios/buscador-ejercicios';
import { ConfirmDialog } from '../../shared/components/confirm-dialog/confirm-dialog';
import { MapaMuscular } from '../../shared/components/mapa-muscular/mapa-muscular';
import { Columna, columnasDe, formatearValor, planDe, reloj, valorDe } from './columnas';
import { Deslizable } from './deslizable';

interface UltimaVez {
  date: string;
  sets: SessionSet[];
  inputTypeOverride: InputType | null;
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
  imports: [BuscadorEjercicios, ConfirmDialog, MapaMuscular, Deslizable],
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
  readonly notaAbierta = signal(false);
  readonly musculosAbiertos = signal(false);
  readonly confirmarFin = signal(false);
  readonly confirmarSalir = signal(false);
  readonly guardando = signal(false);
  readonly falloAlGuardar = signal(false);

  /** Segundos desde que empezó el entreno; lo mueve el tic de cada segundo. */
  private readonly ahora = signal(Date.now());

  readonly descansoFin = signal<number | null>(null);
  readonly descansoPausadoEn = signal<number | null>(null);

  private readonly ultimaVez = signal<Record<string, UltimaVez | null>>({});
  private readonly records = signal<Record<string, RecordEjercicio>>({});

  readonly actual = computed<AddedExercise | null>(() => this.ejercicios()[this.indice()] ?? null);

  readonly columnas = computed<Columna[]>(() => {
    const ejercicio = this.actual();
    return ejercicio ? columnasDe(effectiveInputType(ejercicio)) : [];
  });

  readonly transcurrido = computed(() => {
    const desde = this.draft.comenzadoEn();
    if (!desde) return 0;
    return Math.max(0, Math.floor((this.ahora() - new Date(desde).getTime()) / 1000));
  });

  readonly seriesHechas = computed(() =>
    this.ejercicios().reduce((total, e) => total + e.sets.filter((s) => s.hecha).length, 0),
  );

  readonly seriesTotales = computed(() => this.ejercicios().reduce((total, e) => total + e.sets.length, 0));

  readonly plan = computed(() => {
    const ejercicio = this.actual();
    if (!ejercicio?.targetSets || !ejercicio.targetRepsMin) return null;

    return planDe(ejercicio.targetSets, ejercicio.targetRepsMin, ejercicio.targetRepsMax);
  });

  readonly ultimaVezTexto = computed(() => {
    const ejercicio = this.actual();
    const previa = ejercicio ? this.ultimaVez()[ejercicio.exercise.id] : null;
    if (!ejercicio || !previa?.sets.length) return null;

    const modo = previa.inputTypeOverride ?? ejercicio.exercise.inputType;
    return `${relativeDayLabel(previa.date)}: ${formatSets(previa.sets, modo)}`;
  });

  readonly mejorTexto = computed(() => {
    const ejercicio = this.actual();
    const record = ejercicio ? this.records()[ejercicio.exercise.id] : null;
    if (!ejercicio || !record) return null;

    const modo = effectiveInputType(ejercicio);
    if (modo === 'min' || modo === 'tiempo') return record.tiempo ? `${record.tiempo} s` : null;
    if (record.peso) return `${formatearValor(record.peso, 2)} kg`;
    return record.reps ? `${record.reps} reps` : null;
  });

  /** Lo que trabaja el entreno entero, no solo el ejercicio de la pantalla. */
  readonly musculosDeLaSesion = computed(() =>
    [...new Set(this.ejercicios().map((e) => e.exercise.target).filter((m): m is string => !!m))],
  );

  readonly musculosSecundarios = computed(() => {
    const principales = new Set(this.musculosDeLaSesion());
    const todos = this.ejercicios().flatMap((e) => e.exercise.secondaryMuscles ?? []);
    return [...new Set(todos)].filter((m) => !principales.has(m));
  });

  readonly calentamiento = this.draft.calentamiento;

  readonly videoCalentamiento = computed(() => {
    const embed = videoEmbedUrl(this.calentamiento()?.videoUrl);
    return embed ? this.sanitizer.bypassSecurityTrustResourceUrl(embed) : null;
  });

  readonly videoActual = computed(() => {
    const ejercicio = this.actual();
    const embed = videoEmbedUrl(ejercicio?.videoUrl);
    return embed ? this.sanitizer.bypassSecurityTrustResourceUrl(embed) : null;
  });

  readonly descansoRestante = computed(() => {
    const fin = this.descansoFin();
    if (fin === null) return null;

    const pausado = this.descansoPausadoEn();
    return Math.max(0, Math.ceil((fin - (pausado ?? this.ahora())) / 1000));
  });

  readonly yaElegidos = computed(() => this.ejercicios().map((e) => e.exercise));

  constructor() {
    if (!this.draft.comenzadoEn()) this.draft.comenzar();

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
  }

  private traerHistorico(): void {
    const ids = this.ejercicios().map((e) => e.exercise.id);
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

  /* --- Moverse por los ejercicios ---------------------------------------- */

  irA(indice: number): void {
    if (indice < 0 || indice >= this.ejercicios().length) return;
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
      lista.map((ejercicio, i) => (i === indice ? { ...ejercicio, sets: cambio(ejercicio.sets) } : ejercicio)),
    );
  }

  ajustar(indiceSerie: number, columna: Columna, signo: 1 | -1): void {
    this.cambiarSeries((series) =>
      series.map((serie, i) => {
        if (i !== indiceSerie) return serie;

        const actual = serie[columna.campo] ?? 0;
        const nuevo = Math.max(0, Math.round((actual + columna.paso * signo) * 100) / 100);
        return { ...serie, [columna.campo]: nuevo };
      }),
    );
  }

  escribir(indiceSerie: number, columna: Columna, texto: string): void {
    const numero = Number(texto.replace(',', '.'));
    if (Number.isNaN(numero) || numero < 0) return;

    this.cambiarSeries((series) =>
      series.map((serie, i) => (i === indiceSerie ? { ...serie, [columna.campo]: numero } : serie)),
    );
  }

  /**
   * Marcar una serie arranca el descanso; desmarcarla lo corta. Es la señal más
   * clara de que esa serie se acabó, y evita tener que darle a un botón aparte.
   */
  marcar(indiceSerie: number): void {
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

    if (estaba) this.saltarDescanso();
    else this.arrancarDescanso();
  }

  anadirSerie(): void {
    // La nueva parte de la última: en un entreno la serie siguiente casi
    // siempre se parece a la anterior, y repetir los números cansa.
    this.cambiarSeries((series) => {
      const ultima = series[series.length - 1];
      return [...series, ultima ? { ...ultima, hecha: false } : {}];
    });
  }

  borrarSerie(indiceSerie: number): void {
    this.cambiarSeries((series) => (series.length > 1 ? series.filter((_, i) => i !== indiceSerie) : series));
  }

  /** Copiar pega los mismos números en la siguiente, creándola si no la hay. */
  copiarSerie(indiceSerie: number): void {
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
    this.descansoFin.set(Date.now() + segundos * 1000);
  }

  ajustarDescanso(segundos: number): void {
    const fin = this.descansoFin();
    if (fin === null) return;

    this.descansoFin.set(Math.max(Date.now(), fin + segundos * 1000));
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

  /* --- Añadir y quitar ejercicios ----------------------------------------- */

  anadirEjercicio(exercise: Exercise): void {
    if (this.ejercicios().some((e) => e.exercise.id === exercise.id)) return;

    this.ejercicios.update((lista) => [...lista, { exercise, sets: [{}] }]);
    this.indice.set(this.ejercicios().length - 1);
    this.traerHistorico();
  }

  quitarEjercicio(): void {
    this.confirmarQuitar.set(false);
    const indice = this.indice();
    this.ejercicios.update((lista) => lista.filter((_, i) => i !== indice));
    this.indice.set(Math.max(0, Math.min(indice, this.ejercicios().length - 1)));
  }

  guardarNota(texto: string): void {
    this.notas.set(texto.trim() || null);
    this.notaAbierta.set(false);
  }

  /* --- Terminar ----------------------------------------------------------- */

  pedirFin(): void {
    this.confirmarFin.set(true);
  }

  salir(): void {
    this.router.navigate(['/inicio']);
  }

  terminar(): void {
    this.confirmarFin.set(false);

    const ejercicios = this.ejercicios();
    if (!ejercicios.length || this.guardando()) return this.salir();

    const comenzadoEn = this.draft.comenzadoEn();
    const input: SessionInput = {
      category: ejercicios[0].exercise.category,
      type: ejercicios[0].exercise.type,
      routineId: this.draft.selectedRoutineId(),
      notes: this.notas(),
      startedAt: comenzadoEn,
      durationSec: this.transcurrido(),
      exercises: ejercicios.map((e) => ({
        exerciseId: e.exercise.id,
        note: e.note ?? null,
        inputTypeOverride: e.inputTypeOverride ?? null,
        sets: e.sets.map((s, i) => ({
          setNumber: i + 1,
          weight: s.weight ?? null,
          reps: s.reps ?? null,
          time: s.time ?? null,
        })),
      })),
    };

    this.guardando.set(true);
    this.falloAlGuardar.set(false);
    this.sessionService.create(input).subscribe({
      next: () => {
        this.draft.committed.set(true);
        this.draft.reset();
        this.guardando.set(false);
        this.router.navigate(['/inicio']);
      },
      error: () => {
        this.guardando.set(false);
        this.falloAlGuardar.set(true);
      },
    });
  }
}
