BEGIN;
CREATE TABLE "RevokedSession" (
  "digest" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "expiresAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "RevokedSession_expiresAt_idx" ON "RevokedSession" ("expiresAt");
COMMIT;
