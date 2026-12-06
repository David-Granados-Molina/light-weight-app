import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '../config/api.config';
import {
  BusquedaEjercicios,
  Category,
  Exercise,
  FiltrosCatalogo,
  ExerciseInput,
  ExerciseProfile,
  ExerciseProfileInput,
  FreeExerciseImage,
  PaginaEjercicios,
} from '../models/exercise.model';

@Injectable({ providedIn: 'root' })
export class ExerciseService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${API_BASE_URL}/exercises`;

  getAll(filters?: { category?: Category; q?: string }): Observable<Exercise[]> {
    const params: Record<string, string> = {};
    if (filters?.category) params['category'] = filters.category;
    if (filters?.q) params['q'] = filters.q;
    return this.http.get<Exercise[]>(this.baseUrl, { params });
  }

  /**
   * Una página del catálogo. Con más de mil cuatrocientos ejercicios, pedirlos
   * todos son 1,4 MB por visita: el buscador pide de cincuenta en cincuenta y
   * filtra en el servidor.
   */
  buscar(criterios: BusquedaEjercicios): Observable<PaginaEjercicios> {
    const params: Record<string, string> = {
      limit: String(criterios.limit ?? 50),
      offset: String(criterios.offset ?? 0),
    };

    if (criterios.q?.trim()) params['q'] = criterios.q.trim();
    if (criterios.category) params['category'] = criterios.category;
    if (criterios.type) params['type'] = criterios.type;
    if (criterios.bodyPart) params['bodyPart'] = criterios.bodyPart;
    if (criterios.equipment) params['equipment'] = criterios.equipment;
    if (criterios.soloFavoritos) params['soloFavoritos'] = 'true';
    if (criterios.soloMios) params['soloMios'] = 'true';

    return this.http.get<PaginaEjercicios>(this.baseUrl, { params });
  }

  /** Los valores que de verdad hay, para no enseñar un chip que no da nada. */
  /**
   * Otros ejercicios que trabajan lo mismo, para cambiar de ejercicio sin
   * cambiar de entreno. Lo resuelve el servidor: son mil cuatrocientos, y
   * cruzar dos listas de músculos aquí obligaría a traerlos todos.
   */
  parecidos(exerciseId: string): Observable<Exercise[]> {
    return this.http.get<Exercise[]>(`${this.baseUrl}/${exerciseId}/parecidos`);
  }

  filtros(): Observable<FiltrosCatalogo> {
    return this.http.get<FiltrosCatalogo>(`${this.baseUrl}/filtros`);
  }

  favoritos(): Observable<string[]> {
    return this.http.get<string[]>(`${this.baseUrl}/favoritos`);
  }

  marcarFavorito(exerciseId: string, favorito: boolean): Observable<void> {
    const url = `${this.baseUrl}/${exerciseId}/favorito`;
    return favorito ? this.http.put<void>(url, {}) : this.http.delete<void>(url);
  }

  create(input: ExerciseInput): Observable<Exercise> {
    return this.http.post<Exercise>(this.baseUrl, input);
  }

  update(id: string, input: Partial<ExerciseInput>): Observable<Exercise> {
    return this.http.put<Exercise>(`${this.baseUrl}/${id}`, input);
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }

  /* --- Ficha propia de cada ejercicio -------------------------------------- */

  getProfiles(): Observable<ExerciseProfile[]> {
    return this.http.get<ExerciseProfile[]>(`${API_BASE_URL}/exercise-profiles`);
  }

  saveProfile(exerciseId: string, input: ExerciseProfileInput): Observable<ExerciseProfile> {
    return this.http.put<ExerciseProfile>(`${API_BASE_URL}/exercise-profiles/${exerciseId}`, input);
  }

  clearProfile(exerciseId: string): Observable<void> {
    return this.http.delete<void>(`${API_BASE_URL}/exercise-profiles/${exerciseId}`);
  }

  searchFreeImages(q: string): Observable<FreeExerciseImage[]> {
    return this.http.get<FreeExerciseImage[]>(`${API_BASE_URL}/exercise-images`, { params: { q } });
  }
}
