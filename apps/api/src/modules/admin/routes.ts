import { Router } from "express";
import type { Services } from "../../lib/context";
import { posRoutes } from "../pos/routes";
import { catalogAdminRoutes } from "./catalog";
import { contentRoutes } from "./content";
import { crmRoutes } from "./crm";
import { insightRoutes } from "./insights";
import { inventoryRoutes } from "./inventory";
import { invoiceAdminRoutes } from "./invoices";
import { marketingRoutes } from "./marketing";
import { orderAdminRoutes } from "./orders";
import { repairAdminRoutes } from "./repairs";
import { staffRoutes } from "./staff";

/** Everything staff use: the admin and the till. Each route declares the permission it needs. */
export function adminRoutes(svc: Services) {
  const r = Router();
  r.use(staffRoutes(svc));
  r.use(insightRoutes(svc));
  r.use(catalogAdminRoutes(svc));
  r.use(inventoryRoutes(svc));
  r.use(orderAdminRoutes(svc));
  r.use(repairAdminRoutes(svc));
  r.use(crmRoutes(svc));
  r.use(marketingRoutes(svc));
  r.use(contentRoutes(svc));
  r.use(invoiceAdminRoutes(svc));
  r.use(posRoutes(svc));
  return r;
}
