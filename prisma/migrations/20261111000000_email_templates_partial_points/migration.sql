-- Approving an early check-out can award part of the event's points.
ALTER TABLE "ReviewItem" ADD COLUMN "awardPoints" DOUBLE PRECISION;

-- Committee-edited email templates (defaults live in code).
CREATE TABLE "EmailTemplate" (
    "key" TEXT NOT NULL,
    "subject" TEXT NOT NULL DEFAULT '',
    "body" TEXT NOT NULL,
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmailTemplate_pkey" PRIMARY KEY ("key")
);
