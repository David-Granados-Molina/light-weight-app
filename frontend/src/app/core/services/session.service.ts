import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable, of, tap } from 'rxjs';
import { API_BASE_URL } from '../config/api.config';
import { Category, InputType } from '../models/exercise.model';
import { SessionInput, SessionSet, WorkoutSession } from '../models/session.model';
import { DashboardService } from './dashboard.service';
import { Recurso } from './recurso';

/** Cuántos entrenos trae la primera página del historial. */
export const PAGINA_RECIENTES = 5;

/** Lo máximo que se ha hecho nunca en un ejercicio. */
export interface RecordEjercicio {
  peso: number | null;
  reps: number | null;
  tiempo: number | null;
}

@Injectable({ providedIn: 'root' })
export class SessionService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${API_BASE_URL}/sessions`;
  private readonly dashboard = inject(DashboardService);

  /**
   * La primera página del historial, sin filtros: lo que se ve al entrar en
   * Historial y lo único de esa pantalla que se repite siempre igual. Las
   * páginas siguientes y las búsquedas van cada una al servidor, porque
   * dependerían de un filtro que cambia a cada tecla.
   */
  readonly recientes = new Recurso<WorkoutSession[]>(() =>
    this.http.get<WorkoutSession[]>(this.baseUrl, {
      params: { limit: String(PAGINA_RECIENTES) },
    }),
  );

  getAll(filters?: {
    category?: Category;
    q?: string;
    exerciseId?: string;
    from?: string;
    to?: string;
    limit?: number;
    offset?: number;
  }): Observable<WorkoutSession[]> {
    const params: Record<string, string> = {};
    if (filters?.category) params['category'] = filters.category;
    if (filters?.q) params['q'] = filters.q;
    if (filters?.exerciseId) params['exerciseId'] = filters.exerciseId;
    if (filters?.from) params['from'] = filters.from;
    if (filters?.to) params['to'] = filters.to;
    if (filters?.limit) params['limit'] = String(filters.limit);
    if (filters?.offset) params['offset'] = String(filters.offset);

    // Esa consulta y no otra es la que se repite en cada visita a Historial.
    const soloLaPrimera =
      Object.keys(params).length === 1 && params['limit'] === String(PAGINA_RECIENTES);
    if (soloLaPrimera) return this.recientes.observar();

    return this.http.get<WorkoutSession[]>(this.baseUrl, { params });
  }

  getOne(id: string): Observable<WorkoutSession> {
    return this.http.get<WorkoutSession>(`${this.baseUrl}/${id}`);
  }

  getByDate(date: string): Observable<WorkoutSession> {
    return this.http.get<WorkoutSession>(`${this.baseUrl}/by-date/${date}`);
  }

  getLastByExercises(
    exerciseIds: string[],
  ): Observable<
    Record<string, { date: string; sets: SessionSet[]; inputTypeOverride: InputType | null } | null>
  > {
    if (!exerciseIds.length) return of({});
    return this.http.get<
      Record<
        string,
        { date: string; sets: SessionSet[]; inputTypeOverride: InputType | null } | null
      >
    >(`${this.baseUrl}/last`, {
      params: { exerciseIds: exerciseIds.join(',') },
    });
  }

  /**
   * El tope de cada ejercicio, para enseñar "Mejor: 7 kg" mientras se entrena.
   * Se calcula en el servidor: bajarse el histórico entero para quedarse con
   * un número no compensa.
   */
  getRecords(exerciseIds: string[]): Observable<Record<string, RecordEjercicio>> {
    if (!exerciseIds.length) return of({});
    return this.http.get<Record<string, RecordEjercicio>>(`${this.baseUrl}/records`, {
      params: { exerciseIds: exerciseIds.join(',') },
    });
  }

  create(input: SessionInput): Observable<WorkoutSession> {
    return this.http
      .post<WorkoutSession>(this.baseUrl, input)
      .pipe(tap(() => this.entrenosCambiaron()));
  }

  update(id: string, input: SessionInput): Observable<WorkoutSession> {
    return this.http
      .put<WorkoutSession>(`${this.baseUrl}/${id}`, input)
      .pipe(tap(() => this.entrenosCambiaron()));
  }

  delete(id: string): Observable<void> {
    return this.http
      .delete<void>(`${this.baseUrl}/${id}`)
      .pipe(tap(() => this.entrenosCambiaron()));
  }

  /**
   * Guardar o borrar un entreno deja viejo todo lo que lo resume.
   *
   * Sin esto, terminar un entreno y volver a Inicio enseñaría el resumen de
   * antes de hacerlo, que es peor que esperar a la red.
   */
  private entrenosCambiaron(): void {
    this.dashboard.resumen.invalidar();
    this.recientes.invalidar();
  }
}
