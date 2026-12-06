import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { esTokenRechazado } from './sesion.config';

function error(status: number, cabeceras?: Record<string, string>): HttpErrorResponse {
  return new HttpErrorResponse({ status, headers: cabeceras ? new HttpHeaders(cabeceras) : undefined });
}

describe('esTokenRechazado', () => {
  it('cierra la sesión con un 401 marcado como token inválido', () => {
    expect(esTokenRechazado(error(401, { 'WWW-Authenticate': 'Bearer error="invalid_token"' }))).toBe(true);
  });

  it('no cierra la sesión con un 401 pelado, porque un código mal escrito no debe echar a nadie', () => {
    expect(esTokenRechazado(error(401))).toBe(false);
  });

  it('no cierra la sesión con un 401 cuya cabecera dice otra cosa', () => {
    expect(esTokenRechazado(error(401, { 'WWW-Authenticate': 'Bearer realm="api"' }))).toBe(false);
  });

  it('no cierra la sesión con un 403 aunque lleve la cabecera', () => {
    expect(esTokenRechazado(error(403, { 'WWW-Authenticate': 'Bearer error="invalid_token"' }))).toBe(false);
  });

  it('no cierra la sesión con un 500', () => {
    expect(esTokenRechazado(error(500))).toBe(false);
  });

  it('no cierra la sesión cuando la petición no llega al servidor', () => {
    expect(esTokenRechazado(error(0))).toBe(false);
  });

  it('no cierra la sesión con un error que no es de HTTP', () => {
    expect(esTokenRechazado(new Error('boom'))).toBe(false);
    expect(esTokenRechazado(null)).toBe(false);
    expect(esTokenRechazado({ status: 401 })).toBe(false);
  });
});
