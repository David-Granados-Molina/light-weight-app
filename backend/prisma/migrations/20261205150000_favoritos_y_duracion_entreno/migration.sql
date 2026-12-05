-- Favoritos por usuario y duración de los entrenos. Migración aditiva: los
-- entrenos que ya hay se quedan con las dos columnas nuevas a NULL.
CREATE TABLE "ExerciseFavorite" (
    "userId" TEXT NOT NULL,
    "exerciseId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExerciseFavorite_pkey" PRIMARY KEY ("userId","exerciseId")
);

CREATE INDEX "ExerciseFavorite_exerciseId_idx" ON "ExerciseFavorite"("exerciseId");

ALTER TABLE "ExerciseFavorite" ADD CONSTRAINT "ExerciseFavorite_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ExerciseFavorite" ADD CONSTRAINT "ExerciseFavorite_exerciseId_fkey" FOREIGN KEY ("exerciseId") REFERENCES "Exercise"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "WorkoutSession" ADD COLUMN "startedAt" TIMESTAMP(3),
ADD COLUMN "durationSec" INTEGER;
