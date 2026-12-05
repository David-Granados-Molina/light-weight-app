import { HttpErrorResponse, HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, retry, tap, throwError, timer } from 'rxjs';
import { CABECERA_TOKEN_RENOVADO, esTokenRechazado } from '../config/sesion.config';
import { AuthService } from '../services/auth.service';

/**
 * En el gimnasio la cobertura va y viene, y la API gratuita de Render se
 * duerme: un fallo suelto no significa que pase nada malo. Se reintenta lo que
 * se puede repetir sin consecuencias —las lecturas— y solo un 401 que la API
 * marca como token inválido cierra la sesión.
 */
const REINTENTOS = 2;
const ESPERA_BASE_MS = 800;

/** Sin red no hay nada que reintentar: el error es inmediato y verdadero. */
const PASAJEROS = [0, 408, 429, 502, 503, 504];

function esPasajero(err: unknown): boolean {
  if (!navigator.onLine) return false;
  return err instanceof HttpErrorResponse && PASAJEROS.includes(err.status);
}

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const authService = inject(AuthService);
  const token = authService.getToken();

  const authReq = token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;

  return next(authReq).pipe(
    retry({
      count: req.method === 'GET' ? REINTENTOS : 0,
      delay: (err, intento) => (esPasajero(err) ? timer(intento * ESPERA_BASE_MS) : throwError(() => err)),
    }),
    tap((evento) => {
      const renovado = evento instanceof HttpResponse ? evento.headers.get(CABECERA_TOKEN_RENOVADO) : null;
      if (renovado && token) authService.guardarTokenRenovado(token, renovado);
    }),
    catchError((err) => {
      if (esTokenRechazado(err)) authService.cerrarSesion('rechazada');
      return throwError(() => err);
    }),
  );
};
