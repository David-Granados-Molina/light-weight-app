import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { API_BASE_URL } from '../config/api.config';
import { Routine, RoutineInput } from '../models/routine.model';
import { Recurso } from './recurso';

@Injectable({ providedIn: 'root' })
export class RoutineService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${API_BASE_URL}/routines`;

  /** Las rutinas cambian poco y se consultan desde cuatro pantallas. */
  readonly todas = new Recurso<Routine[]>(() => this.http.get<Routine[]>(this.baseUrl));

  getAll(): Observable<Routine[]> {
    return this.todas.observar();
  }

  getOne(id: string): Observable<Routine> {
    return this.http.get<Routine>(`${this.baseUrl}/${id}`);
  }

  create(input: RoutineInput): Observable<Routine> {
    return this.http.post<Routine>(this.baseUrl, input).pipe(tap(() => this.todas.invalidar()));
  }

  update(id: string, input: RoutineInput): Observable<Routine> {
    return this.http
      .put<Routine>(`${this.baseUrl}/${id}`, input)
      .pipe(tap(() => this.todas.invalidar()));
  }

  /**
   * Coloca las rutinas en el orden en que vienen los ids.
   *
   * Manda la lista entera y no "esta va de la 3 a la 1": el servidor reasigna
   * las posiciones de golpe y así no quedan dos rutinas con el mismo número si
   * se mueven varias seguidas sin que haya dado tiempo a contestar.
   */
  reordenar(ids: string[]): Observable<Routine[]> {
    return this.http
      .put<Routine[]>(`${this.baseUrl}/orden`, { ids })
      .pipe(tap((ordenadas) => this.todas.poner(ordenadas)));
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`).pipe(tap(() => this.todas.invalidar()));
  }
}
