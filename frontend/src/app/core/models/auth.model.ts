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
 * Respuesta al pedir un código.
 *
 * `delivered` es `false` cuando el servidor no tiene el correo configurado: el
 * código existe, pero está en su log y no en ningún buzón. La pantalla necesita
 * saberlo para no mandar a nadie a mirar su email.
 */
export interface RequestCodeResponse {
  delivered: boolean;
  message: string;
}
