import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '../config/api.config';
import { DashboardSummary } from '../models/dashboard.model';
import { Recurso } from './recurso';

@Injectable({ providedIn: 'root' })
export class DashboardService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${API_BASE_URL}/dashboard`;

  /** El resumen de Inicio, que es la pantalla a la que más se vuelve. */
  readonly resumen = new Recurso<DashboardSummary>(() =>
    this.http.get<DashboardSummary>(this.baseUrl),
  );

  getSummary(): Observable<DashboardSummary> {
    return this.resumen.observar();
  }
}
