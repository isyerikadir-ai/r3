import { and, count, desc, eq, inArray } from "drizzle-orm";
import type { AppDatabase } from "~/server/db/ports";
import {
  auditLogs,
  customers,
  projects,
  serviceProducts,
  users,
} from "~/server/db/schema";

export async function getAdminDashboardMetrics(db: AppDatabase) {
  const [{ totalCustomers }] = await db.select({ totalCustomers: count() }).from(customers);
  const [{ activeCustomers }] = await db
    .select({ activeCustomers: count() })
    .from(users)
    .where(and(eq(users.role, "customer"), eq(users.accountStatus, "active")));
  const [{ pendingVerificationUsers }] = await db
    .select({ pendingVerificationUsers: count() })
    .from(users)
    .where(eq(users.accountStatus, "pending_email"));
  const [{ suspendedAccounts }] = await db
    .select({ suspendedAccounts: count() })
    .from(users)
    .where(eq(users.accountStatus, "suspended"));

  const [{ totalProjects }] = await db.select({ totalProjects: count() }).from(projects);
  const [{ inProgressProjects }] = await db
    .select({ inProgressProjects: count() })
    .from(projects)
    .where(
      inArray(projects.status, [
        "brief_pending",
        "reviewing",
        "designing",
        "revision_pending",
        "revision_in_progress",
      ]),
    );
  const [{ readyForDeliveryProjects }] = await db
    .select({ readyForDeliveryProjects: count() })
    .from(projects)
    .where(inArray(projects.status, ["preview_ready", "approval_pending", "published", "delivered"]));

  const [{ activeServicePackages }] = await db
    .select({ activeServicePackages: count() })
    .from(serviceProducts)
    .where(eq(serviceProducts.isActive, true));

  const recentCustomers = await db
    .select({
      userId: users.id,
      name: users.name,
      email: users.email,
      accountStatus: users.accountStatus,
      customerCode: customers.customerCode,
      createdAt: users.createdAt,
    })
    .from(users)
    .leftJoin(customers, eq(customers.userId, users.id))
    .orderBy(desc(users.createdAt))
    .limit(5);

  const recentAuditLogs = await db
    .select()
    .from(auditLogs)
    .orderBy(desc(auditLogs.createdAt))
    .limit(8);

  return {
    totalCustomers,
    activeCustomers,
    pendingVerificationUsers,
    suspendedAccounts,
    totalProjects,
    inProgressProjects,
    readyForDeliveryProjects,
    activeServicePackages,
    recentCustomers,
    recentAuditLogs,
  };
}

export async function listAuditLogs(
  db: AppDatabase,
  options: { actionFilter?: string; limit?: number; limitedSupportView?: boolean } = {},
) {
  const limit = Math.min(100, Math.max(1, options.limit ?? 50));
  const whereClause = options.actionFilter
    ? eq(auditLogs.action, options.actionFilter)
    : undefined;

  const rows = await db
    .select()
    .from(auditLogs)
    .where(whereClause)
    .orderBy(desc(auditLogs.createdAt))
    .limit(limit);

  if (options.limitedSupportView) {
    return rows.map((r) => ({
      ...r,
      ipHash: null,
      detailsJson: null,
    }));
  }
  return rows;
}
