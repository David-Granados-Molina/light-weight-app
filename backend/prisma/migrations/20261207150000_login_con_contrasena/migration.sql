-- Vuelta al login con contraseña: cada usuario entra con la suya en vez de con
-- un código de un solo uso que había que pasarle a mano.
--
-- La columna nace NULA a propósito. Las tres cuentas que hay se dieron de alta a
-- mano y nadie tiene contraseña todavía: la primera la elige su dueño al entrar,
-- y `passwordHash IS NULL` es justo la señal que dispara esa pantalla.
ALTER TABLE "User" ADD COLUMN "passwordHash" TEXT;

-- Permiso de un solo uso para poner una contraseña nueva sin saber la anterior.
CREATE TABLE "PasswordReset" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PasswordReset_pkey" PRIMARY KEY ("id")
);

-- El enlace del correo se busca por su hash, y solo puede haber una fila por
-- token: el único hace de índice y de garantía a la vez.
CREATE UNIQUE INDEX "PasswordReset_tokenHash_key" ON "PasswordReset"("tokenHash");

-- Para quemar los permisos anteriores de un usuario al pedir uno nuevo.
CREATE INDEX "PasswordReset_userId_createdAt_idx" ON "PasswordReset"("userId", "createdAt");

ALTER TABLE "PasswordReset" ADD CONSTRAINT "PasswordReset_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- DESTRUCTIVA, y a conciencia: los códigos de un solo uso ya no existen. Lo que
-- guardaba esta tabla era desechable por definición —hashes de códigos de diez
-- minutos—, así que no hay nada que conservar ni que migrar a la tabla nueva.
DROP TABLE "LoginCode";
