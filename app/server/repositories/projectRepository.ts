import { randomUUID } from "node:crypto";
import { and, count, desc, eq, like, or } from "drizzle-orm";
import { PROJECT_STATUS_LABELS } from "~/lib/domainLabels";
import type { AppDatabase } from "~/server/db/ports";
import {
  customers,
  projects,
  projectStatusHistory,
  type AppRoleCode,
  type ProjectStatus,
} from "~/server/db/schema";
import { recordAuditLog } from "~/server/services/security";

export { PROJECT_STATUS_LABELS };

export async function listProjects(
  db: AppDatabase,
  filter: { search?: string; status?: "all" | ProjectStatus } = {},
) {
  const conditions = [];
  if (filter.status && filter.status !== "all") {
    conditions.push(eq(projects.status, filter.status));
  }
  if (filter.search && filter.search.trim().length > 0) {
    const q = `%${filter.search.trim()}%`;
    conditions.push(
      or(
        like(projects.projectCode, q),
        like(projects.title, q),
        like(projects.customerCode, q),
      ),
    );
  }
  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  return db.select().from(projects).where(whereClause).orderBy(desc(projects.createdAt));
}

export async function createProjectRecord(
  db: AppDatabase,
  params: {
    customerId: string;
    orderId?: string | null;
    title: string;
    status?: ProjectStatus;
    notes?: string;
    actorUserId: string;
    actorRole: AppRoleCode;
    request?: Request;
  },
) {
  const [cust] = await db
    .select()
    .from(customers)
    .where(eq(customers.id, params.customerId))
    .limit(1);
  if (!cust) throw new Error("Proje için geçerli müşteri bulunamadı.");

  const [{ total }] = await db.select({ total: count() }).from(projects);
  const year = new Date().getUTCFullYear();
  const projectCode = `PRJ-${year}-${String(total + 1).padStart(4, "0")}-${randomUUID().slice(0, 4).toUpperCase()}`;
  const projectId = randomUUID();
  const initialStatus = params.status ?? "brief_pending";
  const now = new Date();

  await db.insert(projects).values({
    id: projectId,
    projectCode,
    customerId: cust.id,
    customerCode: cust.customerCode,
    orderId: params.orderId ?? null,
    title: params.title.trim(),
    status: initialStatus,
    notes: params.notes?.trim() || null,
    deliveredAt: initialStatus === "delivered" ? now : null,
    createdAt: now,
    updatedAt: now,
  });

  await db.insert(projectStatusHistory).values({
    id: randomUUID(),
    projectId,
    fromStatus: null,
    toStatus: initialStatus,
    changedByUserId: params.actorUserId,
    note: params.notes?.trim() || "Proje kaydı oluşturuldu",
    createdAt: now,
  });

  await recordAuditLog(db, {
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    action: "PROJECT_CREATED",
    targetType: "project",
    targetId: projectId,
    description: `${projectCode} (${cust.customerCode}) oluşturuldu.`,
    request: params.request,
  });

  return { projectId, projectCode };
}

export async function updateProjectStatus(
  db: AppDatabase,
  params: {
    projectId: string;
    toStatus: ProjectStatus;
    note?: string;
    actorUserId: string;
    actorRole: AppRoleCode;
    request?: Request;
  },
) {
  const [existing] = await db
    .select()
    .from(projects)
    .where(eq(projects.id, params.projectId))
    .limit(1);
  if (!existing) throw new Error("Proje bulunamadı.");

  const now = new Date();
  await db
    .update(projects)
    .set({
      status: params.toStatus,
      deliveredAt: params.toStatus === "delivered" ? existing.deliveredAt ?? now : existing.deliveredAt,
      updatedAt: now,
    })
    .where(eq(projects.id, params.projectId));

  await db.insert(projectStatusHistory).values({
    id: randomUUID(),
    projectId: existing.id,
    fromStatus: existing.status,
    toStatus: params.toStatus,
    changedByUserId: params.actorUserId,
    note: params.note?.trim() || null,
    createdAt: now,
  });

  await recordAuditLog(db, {
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    action: "PROJECT_STATUS_CHANGED",
    targetType: "project",
    targetId: existing.id,
    description: `${existing.projectCode}: '${existing.status}' -> '${params.toStatus}'`,
    details: { fromStatus: existing.status, toStatus: params.toStatus },
    request: params.request,
  });
}

export async function getProjectHistory(db: AppDatabase, projectId: string) {
  return db
    .select()
    .from(projectStatusHistory)
    .where(eq(projectStatusHistory.projectId, projectId))
    .orderBy(desc(projectStatusHistory.createdAt));
}
