-- Reintentar "Terminar" no debe apuntar el mismo entreno dos veces.
ALTER TABLE "WorkoutSession" ADD COLUMN "clientId" TEXT;
CREATE UNIQUE INDEX "WorkoutSession_userId_clientId_key" ON "WorkoutSession"("userId", "clientId");

-- Postgres no indexa las claves ajenas por su cuenta, y "ultima vez" y "mejor
-- marca" buscan justo por estas columnas en cada ejercicio del entreno.
CREATE INDEX "SessionExercise_exerciseId_idx" ON "SessionExercise"("exerciseId");
CREATE INDEX "SessionExercise_sessionId_idx" ON "SessionExercise"("sessionId");
CREATE INDEX "SessionSet_sessionExerciseId_idx" ON "SessionSet"("sessionExerciseId");
