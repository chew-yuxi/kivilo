-- Previously released clients may already hold an offline video for an existing room.
ALTER TABLE "Room" ADD COLUMN "acceptsQueuedVideo" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Room" ALTER COLUMN "acceptsQueuedVideo" SET DEFAULT false;
