import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { Observable, map } from 'rxjs';
import { ChartModule } from 'primeng/chart';
import { AdminService } from '../../core/services/admin.service';
import { AuthService } from '../../core/services/auth.service';
import { ProgressService } from '../../core/services/progress.service';
import { RoutineService } from '../../core/services/routine.service';
import { ThemeService } from '../../core/services/theme.service';
import { Routine } from '../../core/models/routine.model';
import {
  ProgressData,
  ProgressPoint,
  ProgressSession,
  ProgressStat,
  RoutineProgressData,
  RoutineProgressItem,
} from '../../core/models/progress.model';
import { Exercise } from '../../core/models/exercise.model';
import { CATEGORY_COLOR, INPUT_TYPE_UNIT } from '../../core/models/labels';
import {
  effectiveInputType,
  formatNumber,
  formatSet,
  relativeDayLabel,
  shortDateLabel,
} from '../../core/utils/format';
import { leerPaleta, PaletaGrafica } from '../../core/utils/paleta-grafica';
import { ExercisePicker } from '../../shared/components/exercise-picker/exercise-picker';
import { RoutineSelect } from '../../shared/components/routine-select/routine-select';

const CHART_FONT = 'Archivo, system-ui, sans-serif';
const CHART_GRADIENT_HEIGHT = 220;

@Component({
  selector: 'app-progress',
  imports: [ChartModule, ExercisePicker, RoutineSelect, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './progress.html',
  styleUrl: './progress.css',
})
export class Progress {
  private readonly progressService = inject(ProgressService);
  private readonly routineService = inject(RoutineService);
  private readonly adminService = inject(AdminService);
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthService);
  private readonly document = inject(DOCUMENT);
  private readonly theme = inject(ThemeService);

  /**
   * Los colores de la gráfica, leídos de la hoja de estilos cada vez que cambia
   * el tema o el acento del usuario. CSS ya sabe aclarar el acento en oscuro y
   * oscurecerlo en claro; aquí solo se le pregunta el resultado.
   */
  private readonly paleta = computed<PaletaGrafica>(() => {
    this.theme.resolved();
    this.auth.currentUser()?.themeColor;
    return leerPaleta(this.document);
  });

  readonly targetUserId = toSignal(this.route.paramMap.pipe(map((p) => p.get('userId'))), {
    initialValue: this.route.snapshot.paramMap.get('userId'),
  });
  readonly targetUserName = toSignal(this.route.queryParamMap.pipe(map((p) => p.get('name'))), {
    initialValue: this.route.snapshot.queryParamMap.get('name'),
  });

  readonly categoryColor = CATEGORY_COLOR;

  readonly routines = signal<Routine[]>([]);
  readonly selectedRoutineId = signal<string | null>(null);
  readonly timeRanges = signal<Record<string, '3M' | '1A'>>({});
  readonly data = signal<RoutineProgressData | null>(null);
  readonly loading = signal(true);

  /* --- Progreso de un ejercicio suelto --------------------------------------
     La pantalla nació agrupando por rutina, pero un ejercicio se hace en varias
     rutinas y muchas veces suelto, así que su historia completa no se veía. */

  readonly modo = signal<'rutina' | 'ejercicio'>('rutina');
  readonly trackedExercises = signal<Exercise[]>([]);
  readonly selectedExercise = signal<Exercise | null>(null);
  readonly exerciseData = signal<ProgressData | null>(null);
  readonly loadingExercise = signal(false);
  readonly relativeDayLabel = relativeDayLabel;
  readonly formatSet = formatSet;
  readonly effectiveInputType = effectiveInputType;

  /** Lo que pinta la rejilla: los ejercicios de la rutina, o el ejercicio suelto. */
  readonly items = computed<RoutineProgressItem[]>(() => {
    if (this.modo() === 'rutina') return this.data()?.items ?? [];
    const suelto = this.exerciseData();
    return suelto ? [suelto] : [];
  });

  selectModo(modo: 'rutina' | 'ejercicio'): void {
    if (this.modo() === modo) return;
    this.modo.set(modo);
    if (modo === 'ejercicio' && !this.trackedExercises().length) this.loadTracked();
  }

  private loadTracked(): void {
    this.progressService.getTrackedExercises().subscribe({
      next: (lista) => this.trackedExercises.set(lista),
      error: () => this.trackedExercises.set([]),
    });
  }

  selectExercise(exercise: Exercise): void {
    this.selectedExercise.set(exercise);
    this.loadingExercise.set(true);
    this.exerciseData.set(null);
    this.progressService.getProgress(exercise.id).subscribe({
      next: (data) => {
        this.exerciseData.set(data);
        this.loadingExercise.set(false);
      },
      error: () => this.loadingExercise.set(false),
    });
  }

  /** Series de ese día, ya formateadas: "80kg×8 · 85kg×6". */
  sessionSets(session: ProgressSession): string {
    const exercise = this.selectedExercise();
    if (!exercise) return '';
    const inputType = session.inputTypeOverride ?? exercise.inputType;
    return session.sets.map((s) => formatSet(s, inputType)).join(' · ');
  }

  sessionResumen(session: ProgressSession): string {
    const exercise = this.selectedExercise();
    const inputType = session.inputTypeOverride ?? exercise?.inputType ?? 'peso';
    const partes = [session.series === 1 ? '1 serie' : `${session.series} series`];

    if (inputType === 'peso') {
      if (session.maxWeight) partes.push(`máx ${formatNumber(session.maxWeight)} kg`);
      if (session.totalReps) partes.push(`${session.totalReps} reps`);
      if (session.volume) partes.push(`volumen ${formatNumber(session.volume)} kg`);
    } else if (inputType === 'tiempo' || inputType === 'min' || inputType === 'emom') {
      if (session.totalTime)
        partes.push(`${formatNumber(session.totalTime)} ${inputType === 'min' ? 'min' : 's'}`);
      if (session.totalReps) partes.push(`${session.totalReps} reps`);
    } else {
      if (session.totalReps) partes.push(`${session.totalReps} reps`);
    }

    return partes.join(' · ');
  }

  constructor() {
    effect(() => {
      this.targetUserId();
      untracked(() => this.loadRoutines());
    });
  }

  private loadRoutines(): void {
    this.loading.set(true);
    this.data.set(null);
    const targetUserId = this.targetUserId();
    const routines$ = targetUserId
      ? this.adminService.getRoutines(targetUserId)
      : this.routineService.getAll();
    routines$.subscribe({
      next: (routines) => {
        this.routines.set(routines);
        if (routines.length) {
          this.selectedRoutineId.set(routines[0].id);
          this.loadProgress();
        } else {
          this.selectedRoutineId.set(null);
          this.loading.set(false);
        }
      },
      error: () => this.loading.set(false),
    });
  }

  onRoutineChanged(id: string | null): void {
    if (id) this.selectRoutine(id);
  }

  selectRoutine(id: string): void {
    if (id === this.selectedRoutineId()) return;
    this.selectedRoutineId.set(id);
    this.loadProgress();
  }

  getTimeRange(exerciseId: string): '3M' | '1A' {
    return this.timeRanges()[exerciseId] ?? '1A';
  }

  selectTimeRange(exerciseId: string, range: '3M' | '1A'): void {
    this.timeRanges.update((m) => ({ ...m, [exerciseId]: range }));
  }

  itemMetricLabel(item: RoutineProgressItem): string {
    if (item.exercise.inputType === 'reps') return 'Repeticiones máximas';
    if (item.exercise.inputType === 'tiempo') return 'Tiempo máximo';
    if (item.exercise.inputType === 'min') return 'Tiempo máximo';
    if (item.exercise.inputType === 'emom') return 'Mejor EMOM';
    return 'Peso máximo';
  }

  itemChartTitle(item: RoutineProgressItem): string {
    const unit = INPUT_TYPE_UNIT[item.exercise.inputType];
    return `${item.exercise.name} · ${this.itemMetricLabel(item)} (${unit})`;
  }

  itemPr(item: RoutineProgressItem): string {
    return this.formatStat(item, this.computePr(this.getFilteredPoints(item)));
  }

  itemPrReps(item: RoutineProgressItem): string | null {
    const pr = this.computePr(this.getFilteredPoints(item));
    return pr.reps !== null ? `${pr.reps} reps` : null;
  }

  itemActual(item: RoutineProgressItem): string {
    return this.formatStat(item, this.computeActual(this.getFilteredPoints(item)));
  }

  itemActualReps(item: RoutineProgressItem): string | null {
    const actual = this.computeActual(this.getFilteredPoints(item));
    return actual.reps !== null ? `${actual.reps} reps` : null;
  }

  itemCambio(item: RoutineProgressItem): string {
    return this.formatChange(item, this.computeCambio(this.getFilteredPoints(item)));
  }

  itemCambioPositive(item: RoutineProgressItem): boolean {
    return this.computeCambio(this.getFilteredPoints(item)) >= 0;
  }

  itemChartData(item: RoutineProgressItem) {
    const paleta = this.paleta();
    const [r, g, b] = paleta.acento;
    const color = `rgb(${r}, ${g}, ${b})`;
    const points = this.getFilteredPoints(item);
    return {
      labels: points.map((p) => shortDateLabel(p.date)),
      datasets: [
        {
          data: points.map((p) => p.value),
          borderColor: color,
          backgroundColor: (context: { chart: { ctx: CanvasRenderingContext2D } }) => {
            const ctx = context.chart.ctx;
            const gradient = ctx.createLinearGradient(0, 0, 0, CHART_GRADIENT_HEIGHT);
            gradient.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.28)`);
            gradient.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
            return gradient;
          },
          fill: true,
          tension: 0.35,
          borderWidth: 2,
          pointRadius: 0,
          pointHoverRadius: 5,
          pointHitRadius: 14,
          pointBackgroundColor: color,
          pointBorderColor: paleta.superficie,
          pointBorderWidth: 2,
        },
      ],
    };
  }

  itemChartOptions(item: RoutineProgressItem) {
    const paleta = this.paleta();
    const unit = INPUT_TYPE_UNIT[item.exercise.inputType];
    const points = this.getFilteredPoints(item);
    return {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: paleta.superficieElevada,
          borderColor: paleta.lineaFuerte,
          borderWidth: 1,
          titleColor: paleta.textoSecundario,
          bodyColor: paleta.texto,
          padding: 10,
          cornerRadius: 8,
          displayColors: false,
          titleFont: { family: CHART_FONT, size: 11 },
          bodyFont: { family: CHART_FONT, weight: '600', size: 14 },
          callbacks: {
            label: (context: { dataIndex: number; parsed: { y: number } }) => {
              const value = `${context.parsed.y} ${unit}`;
              const reps = points[context.dataIndex]?.reps;
              return reps !== null && reps !== undefined ? `${value} × ${reps} reps` : value;
            },
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          border: { color: paleta.linea },
          ticks: {
            color: paleta.textoApagado,
            font: { family: CHART_FONT, size: 10 },
            maxRotation: 0,
            autoSkipPadding: 16,
          },
        },
        y: {
          grid: { color: paleta.linea },
          border: { display: false },
          ticks: {
            color: paleta.textoApagado,
            font: { family: CHART_FONT, size: 10 },
            maxTicksLimit: 5,
          },
        },
      },
    };
  }

  private getFilteredPoints(item: RoutineProgressItem): ProgressPoint[] {
    const range = this.getTimeRange(item.exercise.id);
    const ms = range === '3M' ? 91 * 86400000 : 365 * 86400000;
    const cutoff = Date.now() - ms;
    return item.points.filter((p) => new Date(p.date).getTime() >= cutoff);
  }

  private computePr(points: ProgressPoint[]): ProgressStat {
    return points.reduce<ProgressStat>((acc, p) => (p.value > acc.value ? p : acc), {
      value: 0,
      reps: null,
    });
  }

  private computeActual(points: ProgressPoint[]): ProgressStat {
    return points.length ? points[points.length - 1] : { value: 0, reps: null };
  }

  private computeCambio(points: ProgressPoint[]): number {
    const byMonth = new Map<string, number[]>();
    for (const p of points) {
      const key = p.date.slice(0, 7);
      const vals = byMonth.get(key) ?? [];
      vals.push(p.value);
      byMonth.set(key, vals);
    }
    const months = [...byMonth.keys()].sort();
    if (months.length < 2) return 0;
    const cur = Math.max(...byMonth.get(months[months.length - 1])!);
    const prev = Math.max(...byMonth.get(months[months.length - 2])!);
    return cur - prev;
  }

  private loadProgress(): void {
    const id = this.selectedRoutineId();
    if (!id) return;
    this.loading.set(true);
    const targetUserId = this.targetUserId();
    const progress$: Observable<RoutineProgressData> = targetUserId
      ? this.adminService.getRoutineProgress(targetUserId, id)
      : this.progressService.getRoutineProgress(id);
    progress$.subscribe({
      next: (data) => {
        this.data.set(data);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  private formatStat(item: RoutineProgressItem, stat: ProgressStat): string {
    const unit = INPUT_TYPE_UNIT[item.exercise.inputType];
    return `${formatNumber(stat.value)} ${unit}`;
  }

  private formatChange(item: RoutineProgressItem, value: number): string {
    const unit = INPUT_TYPE_UNIT[item.exercise.inputType];
    const formatted = `${formatNumber(Math.abs(value))} ${unit}`;
    if (value > 0) return `+${formatted}`;
    if (value < 0) return `-${formatted}`;
    return formatted;
  }
}
