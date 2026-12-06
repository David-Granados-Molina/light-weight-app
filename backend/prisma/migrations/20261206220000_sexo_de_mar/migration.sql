-- La cuenta de Mar se llama "Mar <3", así que la migración anterior, que
-- buscaba el nombre exacto, no la encontró. Solo toca a quien siga sin indicar:
-- si alguien ya ha elegido en su perfil, esto no se lo pisa.
UPDATE "User" SET "sex" = 'mujer'
WHERE "sex" = 'no_indicado' AND lower("name") LIKE 'mar <3%';
