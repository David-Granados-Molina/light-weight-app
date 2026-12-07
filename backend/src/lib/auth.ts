import { createHash, randomBytes } from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

/**
 * Sin secreto propio, cualquiera que lea este repositorio —que es público—
 * podría firmar tokens válidos. En producción se prefiere no arrancar a
 * arrancar con la puerta abierta; en local basta con avisar.
 */
const SECRETO_DE_APAÑO = 'dev-secret-change-me';
const JWT_SECRET = process.env.JWT_SECRET || SECRETO_DE_APAÑO;

if (JWT_SECRET === SECRETO_DE_APAÑO) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET no está definido: la API no arranca con el secreto de desarrollo.');
  }
  console.warn('[auth] Sin JWT_SECRET: se usa el secreto de desarrollo. No vale para producción.');
}
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN ?? '365d';

/**
 * Versión del formato de sesión. Va dentro del token y se comprueba al validarlo:
 * subirla invalida de golpe todas las sesiones abiertas y obliga a entrar de nuevo.
 *
 * 1 → email + contraseña (o Google).
 * 2 → código de un solo uso enviado por email.
 *
 * Se queda en 2 al volver a las contraseñas, aunque el sistema de entrada haya
 * cambiado otra vez. El token solo dice quién eres, no por qué puerta entraste, y
 * subirla echaría fuera a los tres de casa sin ganar nada: quien ya está dentro
 * seguirá estándolo y se topará con la contraseña la próxima vez que entre.
 *
 * Se hace aquí y no cambiando `JWT_SECRET` porque no depende de tocar variables de
 * entorno en el despliegue, y no en base de datos porque `requireAuth` no consulta
 * la base: un campo por usuario obligaría a una consulta en cada petición.
 */
export const AUTH_TOKEN_VERSION = 2;

/**
 * Coste del bcrypt de las contraseñas.
 *
 * 12 y no los 10 que usaban los códigos: un código vivía diez minutos y tenía
 * ocho dígitos, una contraseña vive años y la elige una persona. En el servidor
 * más lento esto son unas décimas de segundo, y solo se pagan al entrar.
 */
const COSTE_BCRYPT = 12;

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, COSTE_BCRYPT);
}

export function comparePassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

/**
 * El token que viaja en el enlace de recuperación: 32 bytes de un CSPRNG.
 *
 * `base64url` porque va en una URL y no puede llevar nada que haya que escapar;
 * un cliente de correo que parta el enlace lo deja inservible.
 */
export function generarTokenRestablecer(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * SHA-256 y no bcrypt, al contrario que las contraseñas.
 *
 * Bcrypt es lento a propósito para que no se puedan probar contraseñas de
 * persona, que tienen poca entropía. Aquí no hay nada que probar: son 256 bits
 * aleatorios. Lo único que hace falta es que la tabla no guarde el token en
 * claro, y para eso un hash rápido sirve igual —y permite buscar la fila por su
 * hash en una sola consulta, que con bcrypt sería imposible.
 */
export function hashTokenRestablecer(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function signToken(userId: string, expiresIn: string = JWT_EXPIRES_IN): string {
  return jwt.sign({ sub: userId, v: AUTH_TOKEN_VERSION }, JWT_SECRET, {
    expiresIn,
  } as jwt.SignOptions);
}

/**
 * Un token que no se renueva caduca a la mitad de un entreno, sin aviso y sin
 * forma de volver a entrar sin pedir otro código. Mientras la sesión se use, se
 * renueva sola: pasada la mitad de su vida, cualquier respuesta autenticada
 * lleva uno nuevo (ver `renovarToken`).
 *
 * El margen sale de la vida del propio token y no de una constante, para que
 * cambiar `JWT_EXPIRES_IN` no deje a `/me` renovando en cada petición.
 */
export function tocaRenovar(token: string): boolean {
  try {
    const payload = jwt.decode(token) as jwt.JwtPayload | null;
    if (!payload?.exp || !payload.iat) return false;

    const vidaMs = (payload.exp - payload.iat) * 1000;
    return payload.exp * 1000 - Date.now() < vidaMs / 2;
  } catch {
    return false;
  }
}

export function tokenDeLaPeticion(header: string | undefined): string | null {
  return header?.startsWith('Bearer ') ? header.slice(7) : null;
}

export function verifyToken(token: string): string | null {
  try {
    const payload = jwt.verify(token, JWT_SECRET) as jwt.JwtPayload;

    // Un token del sistema anterior es válido criptográficamente pero ya no vale:
    // no lleva `v`, o lleva una versión vieja.
    if (payload.v !== AUTH_TOKEN_VERSION) {
      console.warn('[auth] Token rechazado: versión de sesión obsoleta');
      return null;
    }

    return typeof payload.sub === 'string' ? payload.sub : null;
  } catch (err) {
    // Solo se registra en el servidor (caducado, firma inválida, mal formado...);
    // al cliente le sigue llegando un genérico "No autenticado" desde requireAuth,
    // para no darle pistas sobre qué falló exactamente en su token.
    const reason = err instanceof Error ? err.message : 'error desconocido';
    console.warn(`[auth] Token rechazado: ${reason}`);
    return null;
  }
}
