import { randomUUID } from "node:crypto";
import { and, count, desc, eq, inArray, like, or } from "drizzle-orm";
import { PROJECT_STATUS_LABELS } from "~/lib/domainLabels";
import type { AppDatabase } from "~/server/db/ports";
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
  subscriptions,
  users,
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
  if (existing) {
    await db
      .update(projectBriefs)
      .set({
        siteName,
        sector: sector || null,
        briefJson: JSON.stringify(briefPayload),
        submittedAt: now,
      })
      .where(eq(projectBriefs.id, existing.id));
  } else {
    await db.insert(projectBriefs).values({
      id: randomUUID(),
      projectId: proj.id,
      siteName,
      sector: sector || null,
      briefJson: JSON.stringify(briefPayload),
      submittedAt: now,
    });
  }

  if (proj.status === "brief_pending") {
    await db
      .update(projects)
      .set({ status: "reviewing", updatedAt: now })
      .where(eq(projects.id, proj.id));
    await db.insert(projectStatusHistory).values({
      id: randomUUID(),
      projectId: proj.id,
      fromStatus: "brief_pending",
      toStatus: "reviewing",
      changedByUserId: input.userId,
      note: "Müşteri tasarım briefi gönderdi.",
      createdAt: now,
    });
  }

  await recordAuditLog(db, {
    actorUserId: input.userId,
    actorRole: "customer",
    action: "PROJECT_BRIEF_SUBMITTED",
    targetType: "project",
    targetId: proj.id,
    description: `${proj.projectCode} için tasarım briefi kaydedildi.`,
    request: input.request,
  });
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

  const existingRevs = await db
    .select()
    .from(revisions)
    .where(eq(revisions.projectId, proj.id));

  // Sipariş snapshot'ında revizyon hakkı tanımlıysa sınırı kontrol et
  if (proj.pokOrderId) {
    const items = await db
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, proj.pokOrderId))
      .limit(1);
    if (items[0]) {
      const [snap] = await db
        .select()
        .from(serviceProductSnapshots)
        .where(eq(serviceProductSnapshots.id, items[0].productSnapshotId))
        .limit(1);
      if (snap?.scopeJson) {
        try {
          const scope = JSON.parse(snap.scopeJson) as { revisionLimit?: number | null };
          if (
            typeof scope.revisionLimit === "number" &&
            scope.revisionLimit > 0 &&
            existingRevs.length >= scope.revisionLimit
          ) {
            throw new Error(
              `Bu pakete tanımlı revizyon hakkınız (${scope.revisionLimit}) dolmuştur.`,
            );
          }
        } catch (err) {
          if (err instanceof Error && err.message.includes("revizyon hakkınız")) throw err;
        }
      }
    }
  }

  const nextNo = existingRevs.reduce((max, r) => Math.max(max, r.revisionNo), 0) + 1;
  const now = new Date();
  const revId = randomUUID();

  await db.insert(revisions).values({
    id: revId,
    projectId: proj.id,
    revisionNo: nextNo,
    requestNotes: notes,
    status: "requested",
    createdAt: now,
  });

  await db
    .update(projects)
    .set({ status: "revision_pending", updatedAt: now })
    .where(eq(projects.id, proj.id));

  await db.insert(projectStatusHistory).values({
    id: randomUUID(),
    projectId: proj.id,
    fromStatus: proj.status,
    toStatus: "revision_pending",
    changedByUserId: params.userId,
    note: `Müşteri ${nextNo}. revizyon talebini iletti.`,
    createdAt: now,
  });

  await recordAuditLog(db, {
    actorUserId: params.userId,
    actorRole: "customer",
    action: "PROJECT_REVISION_REQUESTED",
    targetType: "revision",
    targetId: revId,
    description: `${proj.projectCode} #${nextNo} revizyon talebi oluşturuldu.`,
    request: params.request,
  });

  return { revisionId: revId, revisionNo: nextNo };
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

  const now = new Date();
  await db
    .update(revisions)
    .set({
      status: params.status,
      responseNotes: params.responseNotes?.trim() || null,
      completedAt: params.status === "completed" ? now : rev.completedAt,
    })
    .where(eq(revisions.id, rev.id));

  await recordAuditLog(db, {
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    action: "PROJECT_REVISION_UPDATED",
    targetType: "revision",
    targetId: rev.id,
    description: `Revizyon #${rev.revisionNo} durumu '${params.status}' olarak güncellendi.`,
    request: params.request,
  });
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
