import { NextFunction, Request, Response } from 'express';
import { signToken, tocaRenovar, tokenDeLaPeticion } from '../lib/auth';

export const CABECERA_TOKEN_RENOVADO = 'X-Token-Renovado';

/**
 * Va después de `requireAuth`. Renovar solo en `/me` dejaba sin renovar a toda
 * sesión cuyo arranque fallara (servidor dormido, mala cobertura); en cada
 * respuesta autenticada basta con que una sola llegue.
 */
export function renovarToken(req: Request, res: Response, next: NextFunction) {
  const token = tokenDeLaPeticion(req.header('authorization'));

  if (token && req.userId && tocaRenovar(token)) {
    res.setHeader(CABECERA_TOKEN_RENOVADO, signToken(req.userId));
  }

  next();
}
