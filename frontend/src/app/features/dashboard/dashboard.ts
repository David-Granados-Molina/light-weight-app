import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { DashboardService } from '../../core/services/dashboard.service';
import { SessionService } from '../../core/services/session.service';
import { WorkoutDraftStore } from '../../core/services/workout-draft.store';
import { RepetirEntreno } from '../../core/services/repetir-entreno';
import { DashboardSummary, RecentSession, WeekBar } from '../../core/models/dashboard.model';
import { CategoryTag } from '../../shared/components/category-tag/category-tag';
import { AppAvatar } from '../../shared/components/avatar/avatar';
import { ConfirmDialog } from '../../shared/components/confirm-dialog/confirm-dialog';
import { sessionTypeLabel } from '../../core/models/labels';
import { dayLetter, dayPhrase, effectiveInputType, formatSets, relativeDayLabel, todayLabel } from '../../core/utils/format';
import { marcaDe } from '../../core/utils/superseries';
import { workoutShareText } from '../../core/utils/share';

interface WeekCheckView extends WeekBar {
  letter: string;
}

const TIPS = [
  'Bebe agua antes, durante y después de entrenar.',
  'Calienta siempre antes de empezar, tus músculos te lo agradecerán.',
  'El descanso es donde se construye el músculo. Duerme bien.',
  'La sobrecarga progresiva es la clave del progreso. No te estanques.',
  'La alimentación y el descanso son los pilares de tu rendimiento. Cuídalos.',
  'Estira después de entrenar para mejorar la movilidad.',
  'La constancia es más importante que la intensidad. Entrena regularmente.',
  'Cada entreno cuenta, aunque sea un día flojo.',
  'El dia de descanso también es parte del entrenamiento. No lo subestimes.',
  'El dia que entrenas sin ganas estás ganando contra ti mismo. Eso es fuerza de voluntad.',
  'La técnica correcta antes que el peso. Siempre.',
  'Primero, mejora la técnica, luego aumenta el número de repeticiones y por último, aumenta el peso hasta que te cueste la técnica, en este orden. Así en bucle.',
  'La única persona con la que te tienes que comparar es contigo mismo. No te compares con otros. Cada cuerpo es diferente y cada uno tiene su propio ritmo de progreso.',
  'No siempre estamos al 100%, lo importante es que incluso cuando estés al 80%, 50% o 20% sigas dando lo mejor de ti.',
  '"Cuando tu mente lidera, tu cuerpo te sigue. Si tu mente es fuerte, puedes hacer cualquier cosa. Entrena tu mente primero." - Ronnie Coleman',
  '"No pierdas el tiempo preocupándote por lo que otros piensen de ti. Concéntrate en tu propio camino y sigue adelante." - Ronnie Coleman',
  '"La disciplina es la clave para alcanzar cualquier objetivo." - Ronnie Coleman',
  '"Trabajo duro y dedicación. No hay secretos. Solo entrena duro, come limpio, descansa bien y cree en ti mismo." - Ronnie Coleman',
  'YIEEEEEEEEEEEEEEE BUDDYYYYYYYYYYYYYYYY',
  'LIGHT WEIGHT BABYYYYYYYYYYYYYYYYYY',
];

function shuffledIndices(length: number): number[] {
  const arr = Array.from({ length }, (_, i) => i);
  for (let i = length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const TIP_DURATION_MS = 10_000;
const TIP_TICK_MS = 100;

@Component({
  selector: 'app-dashboard',
  imports: [RouterLink, CategoryTag, AppAvatar, ConfirmDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.css',
})
export class Dashboard {
  private readonly dashboardService = inject(DashboardService);
  private readonly sessionService = inject(SessionService);
  private readonly authService = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);
  private readonly draft = inject(WorkoutDraftStore);
  private readonly repetirEntreno = inject(RepetirEntreno);

  readonly userName = computed(() => this.authService.currentUser()?.name ?? '');
  readonly avatarId = computed(() => this.authService.currentUser()?.avatarUrl ?? null);
  readonly todayLabel = todayLabel();
  readonly formatSets = formatSets;
  readonly marcaSuperserie = marcaDe;
  readonly effectiveInputType = effectiveInputType;
  readonly relativeDayLabel = relativeDayLabel;

  private readonly summary = signal<DashboardSummary | null>(null);
  readonly loading = signal(true);
  readonly error = signal(false);
  readonly expandedId = signal<string | null>(null);

  readonly deleteTarget = signal<{ id: string; when: string; typeLabel: string } | null>(null);
  readonly deleting = signal(false);
  readonly deleteError = signal(false);

  private tipOrder = shuffledIndices(TIPS.length);
  private tipPos = 0;
  readonly tipIndex = signal(this.tipOrder[0]);
  readonly tipProgress = signal(0);
  readonly currentTip = computed(() => TIPS[this.tipIndex()]);

  readonly hasDraftInProgress = this.draft.hasInProgress;

  readonly ctaLabel = computed(() => {
    const date = this.draft.selectedDate();
    if (!this.hasDraftInProgress()) return 'Registrar entreno de hoy';
    return date ? `Continuar el entreno ${dayPhrase(date)}` : 'Continuar el entreno';
  });

  readonly weekEntrenos = computed(() => this.summary()?.weekEntrenos ?? 0);
  readonly recent = computed(() =>
    (this.summary()?.recent ?? []).map((s) => ({
      ...s,
      typeLabel: sessionTypeLabel(s.exercises.map((e) => e.exercise.type)),
    })),
  );

  readonly weekChecks = computed<WeekCheckView[]>(() =>
    (this.summary()?.weekBars ?? []).map((bar, i) => ({
      ...bar,
      letter: dayLetter(i),
    })),
  );

  readonly repetirTarget = signal<{ id: string; when: string } | null>(null);

  /** Repetir hoy ese entreno; si hay uno a medias, se avisa de lo que se pierde. */
  pedirRepetir(id: string, evento: Event): void {
    evento.preventDefault();
    evento.stopPropagation();

    const entreno = this.recent().find((s) => s.id === id);
    if (!entreno) return;

    if (this.repetirEntreno.hayEntrenoAMedias()) {
      this.repetirTarget.set({ id, when: dayPhrase(entreno.date) });
      return;
    }

    this.repetirEntreno.repetir(entreno);
  }

  confirmarRepetir(): void {
    const target = this.repetirTarget();
    this.repetirTarget.set(null);
    if (!target) return;

    const entreno = this.recent().find((s) => s.id === target.id);
    if (entreno) this.repetirEntreno.repetir(entreno);
  }

  toggleExpand(id: string): void {
    this.expandedId.update((current) => (current === id ? null : id));
  }

  editSession(date: string, event: Event): void {
    event.stopPropagation();
    const iso = date.slice(0, 10);
    this.draft.reset();
    this.draft.selectedDate.set(iso);
    this.draft.pendingEditDate.set(iso);
    this.router.navigate(['/registrar']);
  }

  readonly copiedId = signal<string | null>(null);

  async copySession(session: RecentSession, event: Event): Promise<void> {
    event.stopPropagation();
    try {
      await navigator.clipboard.writeText(workoutShareText(session.date, session.exercises));
      this.copiedId.set(session.id);
      setTimeout(() => this.copiedId.update((id) => (id === session.id ? null : id)), 2000);
    } catch {
      // clipboard no disponible
    }
  }

  askDelete(session: { id: string; date: string; typeLabel: string }, event: Event): void {
    event.stopPropagation();
    this.deleteTarget.set({ id: session.id, when: dayPhrase(session.date), typeLabel: session.typeLabel });
  }

  cancelDelete(): void {
    this.deleteTarget.set(null);
    this.deleteError.set(false);
  }

  confirmDelete(): void {
    const target = this.deleteTarget();
    if (!target) return;
    this.deleteError.set(false);
    this.deleting.set(true);
    this.sessionService.delete(target.id).subscribe({
      next: () => {
        this.dashboardService.getSummary().subscribe({
          next: (summary) => {
            this.summary.set(summary);
            this.deleting.set(false);
            this.deleteTarget.set(null);
          },
          error: () => {
            this.summary.update((current) =>
              current ? { ...current, recent: current.recent.filter((s) => s.id !== target.id) } : current,
            );
            this.deleting.set(false);
            this.deleteTarget.set(null);
          },
        });
      },
      error: () => {
        this.deleting.set(false);
        this.deleteError.set(true);
      },
    });
  }

  constructor() {
    this.dashboardService.getSummary().subscribe({
      next: (summary) => {
        this.summary.set(summary);
        this.loading.set(false);
      },
      error: () => {
        this.error.set(true);
        this.loading.set(false);
      },
    });

    let elapsedMs = 0;
    const tipId = setInterval(() => {
      elapsedMs += TIP_TICK_MS;
      if (elapsedMs >= TIP_DURATION_MS) {
        elapsedMs = 0;
        this.tipPos = (this.tipPos + 1) % TIPS.length;
        if (this.tipPos === 0) this.tipOrder = shuffledIndices(TIPS.length);
        this.tipIndex.set(this.tipOrder[this.tipPos]);
      }
      this.tipProgress.set(elapsedMs / TIP_DURATION_MS);
    }, TIP_TICK_MS);
    this.destroyRef.onDestroy(() => clearInterval(tipId));
  }
}
