import { randomUUID } from "node:crypto";
import { and, count, desc, eq, inArray, like, or } from "drizzle-orm";
import { PROJECT_STATUS_LABELS } from "~/lib/domainLabels";
import type { AppDatabase } from "~/server/db/ports";
import { getAdapterForDb } from "~/server/db/client";
import {
  customers,
  notifications,
  orderItems,
  privateFiles,
  projectBriefs,
  projects,
  projectStatusHistory,
  revisions,
  serviceCategories,
  serviceProducts,
  serviceProductSnapshots,
  shopierOrders,
  subscriptions,
  users,
  type AppRoleCode,
  type ProjectStatus,
} from "~/server/db/schema";
import { hashClientIp } from "~/server/services/security";

export { PROJECT_STATUS_LABELS };

const PROJECT_TRANSITIONS: Record<ProjectStatus, readonly ProjectStatus[]> = {
  brief_pending: ["reviewing", "designing", "cancelled"], reviewing: ["designing", "revision_pending", "cancelled"],
  designing: ["preview_ready", "revision_pending", "approval_pending", "cancelled"], preview_ready: ["revision_pending", "approval_pending", "cancelled"],
  revision_pending: ["revision_in_progress", "preview_ready", "cancelled"], revision_in_progress: ["preview_ready", "cancelled"],
  approval_pending: ["revision_pending", "published", "cancelled"], published: ["delivered", "revision_pending", "cancelled"],
  delivered: [], cancelled: [],
};

function assertProjectTransition(from: ProjectStatus, to: ProjectStatus) {
  if (from !== to && !PROJECT_TRANSITIONS[from].includes(to)) throw new Error(`Geçersiz proje durum geçişi: ${from} -> ${to}.`);
}

function auditSql(id: string, actor: string | null, role: string, action: string, target: string, description: string, request?: Request) {
  return { sql: `INSERT INTO audit_logs (id, actor_user_id, actor_role, action, target_type, target_id, outcome, description, ip_hash, created_at) VALUES (?, ?, ?, ?, 'project', ?, 'success', ?, ?, ?)`, params: [id, actor, role, action, target, description, request ? hashClientIp(request) : null, Date.now()] };
}

export function parseRevisionLimitFromSnapshot(scopeJson: string): number | null {
  let value: unknown;
  try { value = JSON.parse(scopeJson); } catch { throw new Error("Sipariş snapshot'ı okunamadı; yönetici incelemesi gerekiyor."); }
  if (!value || typeof value !== "object" || Array.isArray(value) || !Object.prototype.hasOwnProperty.call(value, "revisionLimit")) {
    throw new Error("Sipariş snapshot'ında revizyon sınırı bulunamadı; yönetici incelemesi gerekiyor.");
  }
  const limit = (value as { revisionLimit: unknown }).revisionLimit;
  if (limit === null) return null;
  if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 0) {
    throw new Error("Sipariş snapshot'ındaki revizyon sınırı geçersiz; yönetici incelemesi gerekiyor.");
  }
  return limit;
}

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

  await getAdapterForDb(db).executeAtomic([
    { sql: `INSERT INTO projects (id, project_code, customer_id, customer_code, order_id, title, status, notes, delivered_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, params: [projectId, projectCode, cust.id, cust.customerCode, params.orderId ?? null, params.title.trim(), initialStatus, params.notes?.trim() || null, initialStatus === "delivered" ? now.getTime() : null, now.getTime(), now.getTime()] },
    { sql: `INSERT INTO project_status_history (id, project_id, from_status, to_status, changed_by_user_id, note, created_at) VALUES (?, ?, NULL, ?, ?, ?, ?)`, params: [randomUUID(), projectId, initialStatus, params.actorUserId, params.notes?.trim() || "Proje kaydı oluşturuldu", now.getTime()] },
    auditSql(randomUUID(), params.actorUserId, params.actorRole, "PROJECT_CREATED", projectId, `${projectCode} (${cust.customerCode}) oluşturuldu.`, params.request),
  ]);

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
  if (params.actorRole !== "admin" && params.actorRole !== "support") throw new Error("Proje durumu değiştirme yetkiniz yok.");
  assertProjectTransition(existing.status, params.toStatus);

  const now = new Date();
  await getAdapterForDb(db).executeAtomic([
    { sql: `UPDATE projects SET status = ?, delivered_at = CASE WHEN ? = 'delivered' THEN COALESCE(delivered_at, ?) ELSE delivered_at END, updated_at = ? WHERE id = ? AND status = ?`, params: [params.toStatus, params.toStatus, now.getTime(), now.getTime(), existing.id, existing.status], minChanges: 1, conflictMessage: "Proje durumu eşzamanlı olarak değişti." },
    { sql: `INSERT INTO project_status_history (id, project_id, from_status, to_status, changed_by_user_id, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`, params: [randomUUID(), existing.id, existing.status, params.toStatus, params.actorUserId, params.note?.trim() || null, now.getTime()] },
    auditSql(randomUUID(), params.actorUserId, params.actorRole, "PROJECT_STATUS_CHANGED", existing.id, `${existing.projectCode}: '${existing.status}' -> '${params.toStatus}'`, params.request),
  ]);
}

export async function getProjectHistory(db: AppDatabase, projectId: string) {
  return db
    .select()
    .from(projectStatusHistory)
    .where(eq(projectStatusHistory.projectId, projectId))
    .orderBy(desc(projectStatusHistory.createdAt));
}

export async function listCustomerProjectsWithDetails(db: AppDatabase, customerId: string) {
  const projRows = await db
    .select()
    .from(projects)
    .where(eq(projects.customerId, customerId))
    .orderBy(desc(projects.createdAt));

  if (projRows.length === 0) return [];

  const projectIds = projRows.map((p) => p.id);
  const [allBriefs, allRevisions, allFiles] = await Promise.all([
    db.select().from(projectBriefs).where(inArray(projectBriefs.projectId, projectIds)),
    db
      .select()
      .from(revisions)
      .where(inArray(revisions.projectId, projectIds))
      .orderBy(desc(revisions.revisionNo)),
    db.select().from(privateFiles).where(eq(privateFiles.ownerCustomerId, customerId)),
  ]);

  const briefByProject = new Map(allBriefs.map((b) => [b.projectId, b]));
  return projRows.map((p) => ({
    project: p,
    brief: briefByProject.get(p.id) ?? null,
    revisions: allRevisions.filter((r) => r.projectId === p.id),
    files: allFiles.filter((f) => f.projectId === p.id),
  }));
}

export interface ProjectBriefInput {
  projectId: string;
  customerId: string;
  userId: string;
  siteName: string;
  sector: string;
  targetAudience?: string;
  requestedPages?: string;
  designNotes?: string;
  hasDomain: boolean;
  domainProvider?: string;
  hasHosting: boolean;
  hostingProvider?: string;
  hasEmail: boolean;
  emailProvider?: string;
  request?: Request;
}

export async function submitCustomerProjectBrief(db: AppDatabase, input: ProjectBriefInput) {
  const [proj] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.id, input.projectId), eq(projects.customerId, input.customerId)))
    .limit(1);

  if (!proj) {
    throw new Error("İlgili proje bulunamadı veya erişim yetkiniz yok.");
  }

  const siteName = input.siteName.trim();
  const sector = input.sector.trim();
  if (siteName.length < 2) {
    throw new Error("Site / marka adı en az 2 karakter olmalıdır.");
  }

  const briefPayload = {
    targetAudience: input.targetAudience?.trim() || null,
    requestedPages: input.requestedPages?.trim() || null,
    designNotes: input.designNotes?.trim() || null,
    hasDomain: input.hasDomain,
    domainProvider: input.domainProvider?.trim() || null,
    hasHosting: input.hasHosting,
    hostingProvider: input.hostingProvider?.trim() || null,
    hasEmail: input.hasEmail,
    emailProvider: input.emailProvider?.trim() || null,
    customerOwnsInfrastructureNote:
      "Alan adı, hosting ve e-posta hesapları müşteri mülkiyetindedir.",
  };

  const [existing] = await db
    .select()
    .from(projectBriefs)
    .where(eq(projectBriefs.projectId, proj.id))
    .limit(1);

  const now = new Date();
  await getAdapterForDb(db).executeAtomic([
    existing
      ? { sql: `UPDATE project_briefs SET site_name = ?, sector = ?, brief_json = ?, submitted_at = ? WHERE id = ?`, params: [siteName, sector || null, JSON.stringify(briefPayload), now.getTime(), existing.id], minChanges: 1 }
      : { sql: `INSERT INTO project_briefs (id, project_id, site_name, sector, brief_json, submitted_at) VALUES (?, ?, ?, ?, ?, ?)`, params: [randomUUID(), proj.id, siteName, sector || null, JSON.stringify(briefPayload), now.getTime()] },
    ...(proj.status === "brief_pending" ? [
      { sql: `UPDATE projects SET status = 'reviewing', updated_at = ? WHERE id = ? AND customer_id = ? AND status = 'brief_pending'`, params: [now.getTime(), proj.id, input.customerId], minChanges: 1 },
      { sql: `INSERT INTO project_status_history (id, project_id, from_status, to_status, changed_by_user_id, note, created_at) VALUES (?, ?, 'brief_pending', 'reviewing', ?, 'Müşteri tasarım briefi gönderdi.', ?)`, params: [randomUUID(), proj.id, input.userId, now.getTime()] },
    ] : []),
    auditSql(randomUUID(), input.userId, "customer", "PROJECT_BRIEF_SUBMITTED", proj.id, `${proj.projectCode} için tasarım briefi kaydedildi.`, input.request),
  ]);
}

export async function requestCustomerProjectRevision(
  db: AppDatabase,
  params: {
    projectId: string;
    customerId: string;
    userId: string;
    requestNotes: string;
    request?: Request;
  },
) {
  const [proj] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.id, params.projectId), eq(projects.customerId, params.customerId)))
    .limit(1);

  if (!proj) {
    throw new Error("İlgili proje bulunamadı veya erişim yetkiniz yok.");
  }

  const notes = params.requestNotes.trim();
  if (notes.length < 10) {
    throw new Error("Revizyon talebi açıklaması en az 10 karakter olmalıdır.");
  }

  let snapshotId: string | null = null;
  if (proj.pokOrderId) {
    const items = await db.select().from(orderItems).where(eq(orderItems.orderId, proj.pokOrderId)).limit(1);
    snapshotId = items[0]?.productSnapshotId ?? null;
  } else if (proj.orderId) {
    const [legacyOrder] = await db.select().from(shopierOrders).where(eq(shopierOrders.id, proj.orderId)).limit(1);
    snapshotId = legacyOrder?.productSnapshotId ?? null;
  }
  if (!snapshotId) throw new Error("Revizyon hakkını doğrulayacak sipariş snapshot'ı bulunamadı; yönetici incelemesi gerekiyor.");
  const [snap] = await db.select().from(serviceProductSnapshots).where(eq(serviceProductSnapshots.id, snapshotId)).limit(1);
  if (!snap?.scopeJson) throw new Error("Sipariş snapshot'ı eksik; yönetici incelemesi gerekiyor.");
  const limit = parseRevisionLimitFromSnapshot(snap.scopeJson);
  const existingRevs = await db.select().from(revisions).where(eq(revisions.projectId, proj.id));
  if (limit === 0 || (typeof limit === "number" && existingRevs.length >= limit)) {
    throw new Error(`Bu pakete tanımlı revizyon hakkınız (${limit}) dolmuştur.`);
  }
  const now = new Date();
  const revId = randomUUID();

  assertProjectTransition(proj.status, "revision_pending");
  await getAdapterForDb(db).executeAtomic([
    { sql: `INSERT INTO revisions (id, project_id, revision_no, request_notes, status, created_at) SELECT ?, ?, COALESCE(MAX(revision_no), 0) + 1, ?, 'requested', ? FROM revisions WHERE project_id = ? HAVING ? IS NULL OR COUNT(*) < ?`, params: [revId, proj.id, notes, now.getTime(), proj.id, limit ?? null, limit ?? null], minChanges: 1, conflictMessage: "Revizyon hakkı doldu veya eşzamanlı başka bir talep işlendi." },
    { sql: `UPDATE projects SET status = 'revision_pending', updated_at = ? WHERE id = ? AND customer_id = ? AND status = ?`, params: [now.getTime(), proj.id, params.customerId, proj.status], minChanges: 1, conflictMessage: "Proje durumu eşzamanlı olarak değişti." },
    { sql: `INSERT INTO project_status_history (id, project_id, from_status, to_status, changed_by_user_id, note, created_at) VALUES (?, ?, ?, 'revision_pending', ?, ?, ?)`, params: [randomUUID(), proj.id, proj.status, params.userId, `Müşteri revizyon talebi iletti.`, now.getTime()] },
    auditSql(randomUUID(), params.userId, "customer", "PROJECT_REVISION_REQUESTED", proj.id, `${proj.projectCode} revizyon talebi oluşturuldu.`, params.request),
  ]);
  const [createdRevision] = await db.select().from(revisions).where(eq(revisions.id, revId)).limit(1);
  if (!createdRevision) throw new Error("Revizyon kaydı atomik işlem sonrası okunamadı.");
  return { revisionId: revId, revisionNo: createdRevision.revisionNo };
}

export async function listBriefsForStaff(db: AppDatabase) {
  return db
    .select({
      brief: projectBriefs,
      projectCode: projects.projectCode,
      projectTitle: projects.title,
      projectStatus: projects.status,
      customerCode: projects.customerCode,
    })
    .from(projectBriefs)
    .innerJoin(projects, eq(projectBriefs.projectId, projects.id))
    .orderBy(desc(projectBriefs.submittedAt));
}

export async function listRevisionsForStaff(db: AppDatabase) {
  return db
    .select({
      revision: revisions,
      projectCode: projects.projectCode,
      projectTitle: projects.title,
      customerCode: projects.customerCode,
    })
    .from(revisions)
    .innerJoin(projects, eq(revisions.projectId, projects.id))
    .orderBy(desc(revisions.createdAt));
}

export async function updateRevisionByStaff(
  db: AppDatabase,
  params: {
    revisionId: string;
    status: "requested" | "in_progress" | "completed" | "rejected";
    responseNotes?: string;
    actorUserId: string;
    actorRole: AppRoleCode;
    request?: Request;
  },
) {
  const [rev] = await db
    .select()
    .from(revisions)
    .where(eq(revisions.id, params.revisionId))
    .limit(1);
  if (!rev) throw new Error("Revizyon kaydı bulunamadı.");
  if (params.actorRole !== "admin" && params.actorRole !== "support") throw new Error("Revizyon yönetme yetkiniz yok.");

  const now = new Date();
  const [project] = await db.select().from(projects).where(eq(projects.id, rev.projectId)).limit(1);
  if (!project) throw new Error("Revizyon projesi bulunamadı.");
  const nextProjectStatus: ProjectStatus | null = params.status === "in_progress"
    ? "revision_in_progress"
    : params.status === "completed"
      ? "preview_ready"
      : null;
  if (nextProjectStatus) assertProjectTransition(project.status, nextProjectStatus);
  await getAdapterForDb(db).executeAtomic([
    { sql: `UPDATE revisions SET status = ?, response_notes = ?, completed_at = CASE WHEN ? = 'completed' THEN COALESCE(completed_at, ?) ELSE completed_at END WHERE id = ?`, params: [params.status, params.responseNotes?.trim() || null, params.status, now.getTime(), rev.id], minChanges: 1 },
    ...(nextProjectStatus ? [
      { sql: `UPDATE projects SET status = ?, updated_at = ? WHERE id = ? AND status = ?`, params: [nextProjectStatus, now.getTime(), project.id, project.status], minChanges: 1 },
      { sql: `INSERT INTO project_status_history (id, project_id, from_status, to_status, changed_by_user_id, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`, params: [randomUUID(), project.id, project.status, nextProjectStatus, params.actorUserId, `Revizyon #${rev.revisionNo} ${params.status}.`, now.getTime()] },
    ] : []),
    { sql: `INSERT INTO audit_logs (id, actor_user_id, actor_role, action, target_type, target_id, outcome, description, ip_hash, created_at) VALUES (?, ?, ?, 'PROJECT_REVISION_UPDATED', 'revision', ?, 'success', ?, ?, ?)`, params: [randomUUID(), params.actorUserId, params.actorRole, rev.id, `Revizyon #${rev.revisionNo} durumu '${params.status}' olarak güncellendi.`, params.request ? hashClientIp(params.request) : null, now.getTime()] },
  ]);
}

export async function listSubscriptionsForStaff(db: AppDatabase) {
  return db
    .select({
      subscription: subscriptions,
      customerCode: customers.customerCode,
      productName: serviceProducts.name,
    })
    .from(subscriptions)
    .innerJoin(customers, eq(subscriptions.customerId, customers.id))
    .innerJoin(serviceProducts, eq(subscriptions.productId, serviceProducts.id))
    .orderBy(desc(subscriptions.createdAt));
}

export async function listNotificationsForStaff(db: AppDatabase) {
  return db
    .select({
      notification: notifications,
      userEmail: users.email,
      userName: users.name,
    })
    .from(notifications)
    .leftJoin(users, eq(notifications.userId, users.id))
    .orderBy(desc(notifications.createdAt))
    .limit(100);
}

export async function listAddonProductsForStaff(db: AppDatabase) {
  return db
    .select({
      product: serviceProducts,
      categoryName: serviceCategories.name,
      categorySlug: serviceCategories.slug,
    })
    .from(serviceProducts)
    .innerJoin(serviceCategories, eq(serviceProducts.categoryId, serviceCategories.id))
    .orderBy(serviceCategories.sortOrder);
}
