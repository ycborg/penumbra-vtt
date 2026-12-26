-- AlterTable
ALTER TABLE "table_members" ADD COLUMN     "color" VARCHAR(20);

-- CreateIndex
CREATE UNIQUE INDEX "table_members_tableId_color_key" ON "table_members"("tableId", "color");
