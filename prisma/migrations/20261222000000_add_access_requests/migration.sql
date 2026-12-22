-- Per-brand notification recipients for access requests
ALTER TABLE "Tenant" ADD COLUMN "notifyEmails" TEXT;

-- Explicit "Request full access" flag on trial users
ALTER TABLE "TenantUser" ADD COLUMN "accessRequested" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "TenantUser" ADD COLUMN "accessRequestedAt" TIMESTAMP(3);
