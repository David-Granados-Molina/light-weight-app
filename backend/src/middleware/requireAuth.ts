import { NextFunction, Request, Response } from 'express';
import { tokenDeLaPeticion, verifyToken } from '../lib/auth';

declare global {
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}

/**
 * Única señal que el cliente toma como "este token ya no vale". Un 401 sin ella
 * es otra cosa (un código de acceso incorrecto, una regla de negocio) y no debe
 * cerrar la sesión de nadie.
 */
export const CABECERA_TOKEN_INVALIDO = 'WWW-Authenticate';
export const VALOR_TOKEN_INVALIDO = 'Bearer error="invalid_token"';

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = tokenDeLaPeticion(req.header('authorization'));
  const userId = token ? verifyToken(token) : null;

  if (!userId) {
    res.setHeader(CABECERA_TOKEN_INVALIDO, VALOR_TOKEN_INVALIDO);
    return res.status(401).json({ error: 'No autenticado' });
  }

  req.userId = userId;
  next();
}
