import { HttpErrorResponse } from '@angular/common/http';

/** Cabeceras que pone la API; deben coincidir con `exposedHeaders` del CORS del backend. */
export const CABECERA_TOKEN_INVALIDO = 'WWW-Authenticate';
export const CABECERA_TOKEN_RENOVADO = 'X-Token-Renovado';

/**
 * Un 401 solo significa "tu token no vale" si la API lo marca así. Sin la marca
 * es un rechazo por otro motivo (código de acceso incorrecto, regla de negocio)
 * y no debe echar a nadie.
 */
export function esTokenRechazado(err: unknown): boolean {
  return (
    err instanceof HttpErrorResponse &&
    err.status === 401 &&
    (err.headers?.get(CABECERA_TOKEN_INVALIDO) ?? '').includes('invalid_token')
  );
}
