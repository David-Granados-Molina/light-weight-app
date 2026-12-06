import { inject } from '@angular/core';
import { AuthService } from './auth.service';
import { DashboardService } from './dashboard.service';
import { RoutineService } from './routine.service';
import { SessionService } from './session.service';

/**
 * Lo que se pide nada más entrar, sin que nadie lo esté esperando.
 *
 * Entrar en la app es el único momento en que se sabe que van a hacer falta el
 * resumen de Inicio, las rutinas y los últimos entrenos: son lo que pintan las
 * tres pantallas por las que se pasa siempre. Pedirlos aquí hace que la
 * primera visita a cada una ya tenga con qué pintar.
 *
 * No devuelve nada que bloquee el arranque: si el servidor está dormido, la
 * app entra igual y cada pantalla pedirá lo suyo como hacía antes.
 */
export function precargarDatos(): void {
  const auth = inject(AuthService);
  const dashboard = inject(DashboardService);
  const routines = inject(RoutineService);
  const sessions = inject(SessionService);

  if (!auth.isAuthenticated()) return;

  const callar = { error: () => undefined };
  dashboard.resumen.observar().subscribe(callar);
  routines.todas.observar().subscribe(callar);
  sessions.recientes.observar().subscribe(callar);
}
