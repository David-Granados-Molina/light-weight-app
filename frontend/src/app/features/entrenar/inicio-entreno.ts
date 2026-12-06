import { ChangeDetectionStrategy, Component, computed, effect, ElementRef, inject, signal, untracked, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { RoutineService } from '../../core/services/routine.service';
import { Routine, RoutineExercise } from '../../core/models/routine.model';
import { SetEntry } from '../../core/services/workout-draft.store';
import { AddedExercise, Calentamiento, WorkoutDraftStore } from '../../core/services/workout-draft.store';
import { CATEGORY_LABEL } from '../../core/models/labels';
import { columnasDe, planDe } from './columnas';

/**
 * Lo que la rutina manda ya escrito en la serie, para que entrar en el entreno
 * y marcar la primera sin tocar nada apunte el plan y no un hueco en blanco.
 * El tiempo no se rellena: una rutina habla de series y repeticiones, y poner
 * segundos a ojo sería inventárselos.
 */
function serieDelPlan(re: RoutineExercise): SetEntry {
  const campos = columnasDe(re.exercise.inputType).map((c) => c.campo);
  const serie: SetEntry = {};

  if (campos.includes('reps')) serie.reps = re.targetRepsMin;
  if (campos.includes('weight')) serie.weight = re.targetWeight ?? 0;

  return serie;
}

/**
 * La puerta de "registrar entreno hoy": o se carga una rutina guardada, o se
 * empieza en blanco. Las dos acaban en la misma pantalla de entreno; lo único
 * que cambia es con qué se entra.
 *
 * Si hay un entreno a medias no se pregunta nada: se sigue donde se dejó. Que
 * la app te ofrezca empezar de cero teniendo series a medio apuntar es la
 * manera más rápida de perderlas.
 */
@Component({
  selector: 'app-inicio-entreno',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './inicio-entreno.html',
  styleUrl: './inicio-entreno.css',
})
export class InicioEntreno {
  private readonly routineService = inject(RoutineService);
  private readonly router = inject(Router);
  private readonly draft = inject(WorkoutDraftStore);

  readonly categoryLabel = CATEGORY_LABEL;
  readonly planDe = planDe;

  readonly rutinas = signal<Routine[]>([]);
  readonly cargando = signal(true);
  readonly eligiendoRutina = signal(false);
  readonly elegida = signal<Routine | null>(null);

  readonly hayEnMarcha = this.draft.hasInProgress;

  private readonly titulo = viewChild<ElementRef<HTMLElement>>('titulo');

  readonly seriesDe = (rutina: Routine) =>
    rutina.exercises.reduce((total, e) => total + e.targetSets, 0);

  readonly resumenElegida = computed(() => {
    const rutina = this.elegida();
    if (!rutina) return '';

    const ejercicios = rutina.exercises.length;
    return `${ejercicios} ${ejercicios === 1 ? 'ejercicio' : 'ejercicios'} · ${this.seriesDe(rutina)} series`;
  });

  constructor() {
    // El botón que se pulsó desaparece al cambiar de paso y el foco caería al
    // <body>; el título ya cambia de texto, así que enfocarlo basta para anunciar.
    let primerPaso = true;
    effect(() => {
      this.eligiendoRutina();
      this.elegida();
      if (primerPaso) {
        primerPaso = false;
        return;
      }
      untracked(() => this.titulo()?.nativeElement.focus());
    });

    if (this.hayEnMarcha()) {
      this.router.navigate(['/entrenar/sesion'], { replaceUrl: true });
      return;
    }

    this.routineService.getAll().subscribe({
      next: (lista) => {
        this.rutinas.set(lista);
        this.cargando.set(false);
      },
      error: () => this.cargando.set(false),
    });
  }

  verRutinas(): void {
    this.eligiendoRutina.set(true);
  }

  volver(): void {
    if (this.elegida()) return this.elegida.set(null);
    this.eligiendoRutina.set(false);
  }

  elegir(rutina: Routine): void {
    this.elegida.set(rutina);
  }

  comenzarRutina(): void {
    const rutina = this.elegida();
    if (!rutina) return;

    const ejercicios: AddedExercise[] = rutina.exercises.map((re) => ({
      exercise: re.exercise,
      sets: Array.from({ length: re.targetSets }, () => serieDelPlan(re)),
      targetSets: re.targetSets,
      targetRepsMin: re.targetRepsMin,
      targetRepsMax: re.targetRepsMax,
      targetRIR: re.targetRIR ?? undefined,
      description: re.description,
      videoUrl: re.videoUrl,
      restSeconds: re.restSeconds,
      supersetGroup: re.supersetGroup,
    }));

    this.arrancar(ejercicios, rutina.id, {
      texto: rutina.warmupDescription?.trim() || null,
      videoUrl: rutina.warmupVideoUrl || null,
    });
  }

  entrenoLibre(): void {
    this.arrancar([], null, null);
  }

  private arrancar(
    ejercicios: AddedExercise[],
    routineId: string | null,
    calentamiento: Calentamiento | null,
  ): void {
    this.draft.reset();
    this.draft.added.set(ejercicios);
    this.draft.selectedRoutineId.set(routineId);
    this.draft.calentamiento.set(calentamiento?.texto || calentamiento?.videoUrl ? calentamiento : null);
    this.draft.comenzar();
    this.router.navigate(['/entrenar/sesion']);
  }
}
