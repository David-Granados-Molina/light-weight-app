/**
 * El sexo solo decide qué silueta se dibuja en el mapa muscular. No se pregunta
 * al entrar ni hace falta contestarlo: quien no lo diga ve la de hombre, que era
 * la única que había.
 */
export type Sexo = 'no_indicado' | 'hombre' | 'mujer';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  themeColor: string | null;
  sex: Sexo;
  isAdmin: boolean;
}

export interface UpdateProfileInput {
  name?: string;
  avatarUrl?: string | null;
  themeColor?: string | null;
  sex?: Sexo;
}

export interface AuthResponse {
  token: string;
  user: AuthUser;
}

/**
 * Lo que devuelve `GET /auth/me`. `tokenRenovado` llega cuando al token le
 * queda poco: el servidor lo cambia por uno nuevo sin que nadie tenga que
 * volver a entrar.
 */
export type MeResponse = AuthUser & { tokenRenovado?: string };

/**
 * Respuesta al pedir el enlace para cambiar la contraseña.
 *
 * `entregado` es `false` cuando el correo no le va a llegar al usuario: o no hay
 * dominio verificado y todo se reencamina al buzón del administrador, o no hay
 * correo configurado y el enlace se queda en el log del servidor. La pantalla
 * necesita saberlo para no mandar a nadie a mirar un buzón vacío.
 */
export interface OlvidadaResponse {
  entregado: boolean;
  message: string;
}

export interface CambiarContrasenaInput {
  actual: string;
  nueva: string;
}
