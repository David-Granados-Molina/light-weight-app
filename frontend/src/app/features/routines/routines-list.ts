import {
  CdkDrag,
  CdkDragDrop,
  CdkDragHandle,
  CdkDropList,
  moveItemInArray,
} from '@angular/cdk/drag-drop';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { RoutineService } from '../../core/services/routine.service';
import { Routine } from '../../core/models/routine.model';
import { CATEGORY_COLOR, CATEGORY_LABEL } from '../../core/models/labels';
import { listarEnLinea } from '../../core/utils/superseries';
import { routineShareText } from '../../core/utils/share';
import { ConfirmDialog } from '../../shared/components/confirm-dialog/confirm-dialog';
import { RoutineCopyDialog } from '../../shared/components/routine-copy-dialog/routine-copy-dialog';

@Component({
  selector: 'app-routines-list',
  imports: [CdkDrag, CdkDragHandle, CdkDropList, RouterLink, ConfirmDialog, RoutineCopyDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './routines-list.html',
  styleUrl: './routines-list.css',
})
export class RoutinesList {
  private readonly routineService = inject(RoutineService);
  private readonly authService = inject(AuthService);

  readonly categoryColor = CATEGORY_COLOR;
  readonly categoryLabel = CATEGORY_LABEL;

  readonly routines = signal<Routine[]>([]);
  readonly loading = signal(true);
  readonly confirmDeleteId = signal<string | null>(null);

  readonly isAdmin = computed(() => this.authService.currentUser()?.isAdmin ?? false);
  readonly copyTarget = signal<{ id: string; name: string } | null>(null);

  readonly copiedId = signal<string | null>(null);

  /**
   * Mover una rutina de sitio.
   *
   * La lista se reordena en pantalla antes de que conteste el servidor: soltar
   * y ver la fila volver a su hueco mientras viaja la petición se lee como que
   * no ha funcionado. Si falla de verdad, se recarga y vuelve a verse el orden
   * que hay guardado.
   */
  mover(evento: CdkDragDrop<unknown>): void {
    if (evento.previousIndex === evento.currentIndex) return;

    const ordenadas = [...this.routines()];
    moveItemInArray(ordenadas, evento.previousIndex, evento.currentIndex);
    this.routines.set(ordenadas);

    this.routineService.reordenar(ordenadas.map((r) => r.id)).subscribe({
      error: () =>
        this.routineService.todas.refrescar().subscribe({
          next: (guardadas) => this.routines.set(guardadas),
          error: () => undefined,
        }),
    });
  }

  async copyToClipboard(id: string, event: Event): Promise<void> {
    event.preventDefault();
    event.stopPropagation();
    const routine = this.routines().find((r) => r.id === id);
    if (!routine) return;
    try {
      await navigator.clipboard.writeText(routineShareText(routine));
      this.copiedId.set(id);
      setTimeout(() => this.copiedId.update((actual) => (actual === id ? null : actual)), 2000);
    } catch {
      // clipboard no disponible
    }
  }

  askCopy(id: string, name: string, event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.copyTarget.set({ id, name });
  }

  closeCopy(): void {
    this.copyTarget.set(null);
  }

  readonly rows = computed(() =>
    this.routines().map((r) => ({
      id: r.id,
      name: r.name,
      category: r.category,
      exercisesText: listarEnLinea(r.exercises, (e) => e.exercise.name),
      count: r.exercises.length,
    })),
  );

  constructor() {
    this.load();
  }

  askDeleteRoutine(id: string, event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.confirmDeleteId.set(id);
  }

  cancelDeleteRoutine(): void {
    this.confirmDeleteId.set(null);
  }

  confirmDeleteRoutine(): void {
    const id = this.confirmDeleteId();
    if (!id) return;
    this.confirmDeleteId.set(null);
    this.routineService.delete(id).subscribe(() => {
      this.routines.update((list) => list.filter((r) => r.id !== id));
    });
  }

  private load(): void {
    this.loading.set(true);
    this.routineService.getAll().subscribe({
      next: (routines) => {
        this.routines.set(routines);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }
}
