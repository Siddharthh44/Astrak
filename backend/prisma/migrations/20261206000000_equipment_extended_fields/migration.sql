-- Additive: extended equipment fields from OpenAPI contract.
-- All columns are nullable; existing equipment records remain unchanged.
ALTER TABLE "equipment" ADD COLUMN "type" VARCHAR(80);
ALTER TABLE "equipment" ADD COLUMN "manufacturer" VARCHAR(200);
ALTER TABLE "equipment" ADD COLUMN "make" VARCHAR(200);
ALTER TABLE "equipment" ADD COLUMN "model" VARCHAR(200);
ALTER TABLE "equipment" ADD COLUMN "serial_number" VARCHAR(120);
ALTER TABLE "equipment" ADD COLUMN "asset_tag" VARCHAR(120);
ALTER TABLE "equipment" ADD COLUMN "ownership_type" VARCHAR(40);
ALTER TABLE "equipment" ADD COLUMN "capacity" JSONB;
ALTER TABLE "equipment" ADD COLUMN "specifications" JSONB;
ALTER TABLE "equipment" ADD COLUMN "acquired_on" DATE;
ALTER TABLE "equipment" ADD COLUMN "responsible_department" VARCHAR(200);
ALTER TABLE "equipment" ADD COLUMN "remarks" TEXT;

CREATE UNIQUE INDEX "equipment_serial_number_key" ON "equipment"("serial_number");
CREATE UNIQUE INDEX "equipment_asset_tag_key" ON "equipment"("asset_tag");
