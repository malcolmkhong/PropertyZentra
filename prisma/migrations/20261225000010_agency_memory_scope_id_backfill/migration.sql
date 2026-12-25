-- R8: remap legacy free-text agency scope ids to the authoritative Agency id.
UPDATE "AiMemory" AS m
SET "scopeId" = a."id"
FROM "Agency" AS a
WHERE m."scopeType" = 'AGENCY' AND m."scopeId" = a."name";

UPDATE "AiMemoryEvent" AS e
SET "scopeId" = a."id"
FROM "Agency" AS a
WHERE e."scopeType" = 'AGENCY' AND e."scopeId" = a."name";
