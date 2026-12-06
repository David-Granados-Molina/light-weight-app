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

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`).pipe(tap(() => this.todas.invalidar()));
  }
}
