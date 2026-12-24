-- AlterTable
ALTER TABLE "OrderItem" ADD COLUMN     "flashSaleItemId" TEXT;

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "callbackKeyHash" TEXT,
ADD COLUMN     "environment" TEXT NOT NULL DEFAULT 'test',
ADD COLUMN     "installments" INTEGER;

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "isService" BOOLEAN NOT NULL DEFAULT false;
