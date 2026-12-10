import { and, count, desc, eq, inArray, like, ne, or } from "drizzle-orm";
import { PROJECT_STATUS_LABELS } from "~/lib/domainLabels";
import { getAdapterForDb } from "~/server/db/client";
import type { AppDatabase, AtomicExecutionOptions, AtomicSqlStep } from "~/server/db/ports";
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
import {
  assertProjectTransition,
  assertRevisionTransition,
  BRIEF_EDITABLE_PROJECT_STATUSES,
  parseSnapshotRevisionPolicy,
  REVISION_ELIGIBLE_PROJECT_STATUSES,
  type RevisionStatus,
} from "~/server/domain/projectStateMachine";
import { buildOutboxNotificationStep } from "~/server/services/notificationService";
import { buildAuditLogStep, recordAuditLog } from "~/server/services/security";

export { PROJECT_STATUS_LABELS };

export function parseRevisionLimitFromSnapshot(scopeJson: string | null | undefined): number | null {
  const policy = parseSnapshotRevisionPolicy(scopeJson);
  if (!policy.valid) {
    throw new Error(policy.reason);
  }
  if (policy.kind === "unlimited") return null;
  if (policy.kind === "none") return 0;
  return policy.limit;
}

export async function listProjects(
  db: AppDatabase,
  filter: { search?: string; status?: "all" | ProjectStatus; limit?: number; offset?: number } = {},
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
  const pageLimit = Math.min(Math.max(filter.limit ?? 100, 1), 200);
  const pageOffset = Math.max(filter.offset ?? 0, 0);
  return db
    .select()
    .from(projects)
    .where(whereClause)
    .orderBy(desc(projects.createdAt))
    .limit(pageLimit)
    .offset(pageOffset);
}

export async function createProjectRecord(
  db: AppDatabase,
  params: {
    customerId: string;
    orderId?: string | null;
    pokOrderId?: string | null;
    title: string;
    status?: ProjectStatus;
    notes?: string;
    actorUserId: string;
    actorRole: AppRoleCode;
    request?: Request;
    atomicOptions?: AtomicExecutionOptions;
  },
) {
  const [cust] = await db
    .select()
    .from(customers)
    .where(eq(customers.id, params.customerId))
    .limit(1);
  if (!cust) throw new Error("Proje için geçerli müşteri bulunamadı.");

  const title = params.title.trim();
  if (title.length < 2) {
    throw new Error("Proje başlığı en az 2 karakter olmalıdır.");
  }

  const [{ total }] = await db.select({ total: count() }).from(projects);
  const nowMs = Date.now();
  const year = new Date(nowMs).getUTCFullYear();
  const projectCode = `PRJ-${year}-${String(total + 1).padStart(4, "0")}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`;
  const projectId = crypto.randomUUID();
  const initialStatus: ProjectStatus = params.status ?? "brief_pending";
  const deliveredAtMs = initialStatus === "delivered" ? nowMs : null;

  const adapter = getAdapterForDb(db);
  await adapter.executeAtomic(
    [
      {
        sql: `INSERT INTO projects
              (id, project_code, customer_id, customer_code, order_id, pok_order_id, title, status, notes, delivered_at, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params: [
          projectId,
          projectCode,
          cust.id,
          cust.customerCode,
          params.orderId ?? null,
          params.pokOrderId ?? null,
          title,
          initialStatus,
          params.notes?.trim() || null,
          deliveredAtMs,
          nowMs,
          nowMs,
        ],
      },
      {
        sql: `INSERT INTO project_status_history
              (id, project_id, from_status, to_status, changed_by_user_id, note, created_at)
              VALUES (?, ?, NULL, ?, ?, ?, ?)`,
        params: [
          crypto.randomUUID(),
          projectId,
          initialStatus,
          params.actorUserId,
          params.notes?.trim() || "Proje kaydı oluşturuldu",
          nowMs,
        ],
      },
      buildOutboxNotificationStep({
        userId: cust.userId,
        channel: "internal_panel",
        templateKey: "project_created",
        eventKey: `project:created:${projectId}`,
        payload: { projectId, projectCode, initialStatus },
        nowMs,
      }),
      buildAuditLogStep({
        actorUserId: params.actorUserId,
        actorRole: params.actorRole,
        action: "PROJECT_CREATED",
        targetType: "project",
        targetId: projectId,
        description: `${projectCode} (${cust.customerCode}) oluşturuldu.`,
        request: params.request,
        nowMs,
      }),
    ],
    params.atomicOptions,
  );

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
    atomicOptions?: AtomicExecutionOptions;
  },
) {
  const [existing] = await db
    .select()
    .from(projects)
    .where(eq(projects.id, params.projectId))
    .limit(1);
  if (!existing) throw new Error("Proje bulunamadı.");

  assertProjectTransition(existing.status, params.toStatus);

  const [cust] = await db
    .select({ userId: customers.userId })
    .from(customers)
    .where(eq(customers.id, existing.customerId))
    .limit(1);

  const nowMs = Date.now();
  const nextDeliveredAt =
    params.toStatus === "delivered"
      ? existing.deliveredAt?.getTime() ?? nowMs
      : existing.deliveredAt?.getTime() ?? null;

  const adapter = getAdapterForDb(db);
  await adapter.executeAtomic(
    [
      {
        sql: `INSERT INTO project_status_history
              (id, project_id, from_status, to_status, changed_by_user_id, note, created_at)
              VALUES (
                ?,
                (SELECT id FROM projects WHERE id = ? AND status = ?),
                ?, ?, ?, ?, ?
              )`,
        params: [
          crypto.randomUUID(),
          existing.id,
          existing.status,
          existing.status,
          params.toStatus,
          params.actorUserId,
          params.note?.trim() || null,
          nowMs,
        ],
      },
      {
        sql: `UPDATE projects
              SET status = ?, delivered_at = ?, updated_at = ?
              WHERE id = ? AND status = ?`,
        params: [params.toStatus, nextDeliveredAt, nowMs, existing.id, existing.status],
        minChanges: 1,
        conflictMessage: "Proje durumu eşzamanlı bir işlemle değiştirildi; lütfen yenileyin.",
      },
      buildOutboxNotificationStep({
        userId: cust?.userId ?? null,
        channel: "internal_panel",
        templateKey: "project_status_changed",
        eventKey: `project:status:${existing.id}:${existing.status}:${params.toStatus}:${nowMs}`,
        payload: {
          projectId: existing.id,
          projectCode: existing.projectCode,
          fromStatus: existing.status,
          toStatus: params.toStatus,
        },
        nowMs,
      }),
      buildAuditLogStep({
        actorUserId: params.actorUserId,
        actorRole: params.actorRole,
        action: "PROJECT_STATUS_CHANGED",
        targetType: "project",
        targetId: existing.id,
        description: `${existing.projectCode}: '${existing.status}' -> '${params.toStatus}'`,
        details: { fromStatus: existing.status, toStatus: params.toStatus },
        request: params.request,
        nowMs,
      }),
    ],
    params.atomicOptions,
  );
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
    .orderBy(desc(projects.createdAt))
    .limit(100);

  if (projRows.length === 0) return [];

  const projectIds = projRows.map((p) => p.id);
  const [allBriefs, allRevisions, allFiles] = await Promise.all([
    db.select().from(projectBriefs).where(inArray(projectBriefs.projectId, projectIds)),
    db
      .select()
      .from(revisions)
      .where(inArray(revisions.projectId, projectIds))
      .orderBy(desc(revisions.revisionNo)),
    db
      .select()
      .from(privateFiles)
      .where(
        and(
          eq(privateFiles.ownerCustomerId, customerId),
          eq(privateFiles.deleteStatus, "active"),
          ne(privateFiles.scope, "admin_internal"),
        ),
      ),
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
  atomicOptions?: AtomicExecutionOptions;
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
  if (!BRIEF_EDITABLE_PROJECT_STATUSES.includes(proj.status)) {
    throw new Error(
      `Proje şu anda '${PROJECT_STATUS_LABELS[proj.status]}' durumunda olduğu için tasarım briefi güncellenemez.`,
    );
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

  const nowMs = Date.now();
  const briefJson = JSON.stringify(briefPayload);
  const steps: AtomicSqlStep[] = [
    {
      sql: `INSERT INTO project_briefs (id, project_id, site_name, sector, brief_json, submitted_at)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(project_id) DO UPDATE SET
              site_name = excluded.site_name,
              sector = excluded.sector,
              brief_json = excluded.brief_json,
              submitted_at = excluded.submitted_at`,
      params: [crypto.randomUUID(), proj.id, siteName, sector || null, briefJson, nowMs],
    },
  ];

  if (proj.status === "brief_pending") {
    assertProjectTransition("brief_pending", "reviewing");
    steps.push(
      {
        sql: `INSERT INTO project_status_history
              (id, project_id, from_status, to_status, changed_by_user_id, note, created_at)
              VALUES (
                ?,
                (SELECT id FROM projects WHERE id = ? AND customer_id = ? AND status = 'brief_pending'),
                'brief_pending', 'reviewing', ?, 'Müşteri tasarım briefi gönderdi.', ?
              )`,
        params: [crypto.randomUUID(), proj.id, input.customerId, input.userId, nowMs],
      },
      {
        sql: `UPDATE projects
              SET status = 'reviewing', updated_at = ?
              WHERE id = ? AND customer_id = ? AND status = 'brief_pending'`,
        params: [nowMs, proj.id, input.customerId],
        minChanges: 1,
        conflictMessage: "Proje durumu eşzamanlı değiştiği için brief güncellenemedi.",
      },
    );
  }

  steps.push(
    buildOutboxNotificationStep({
      userId: input.userId,
      channel: "internal_panel",
      templateKey: "project_brief_submitted",
      eventKey: `brief:submitted:${proj.id}:${nowMs}`,
      payload: { projectId: proj.id, projectCode: proj.projectCode },
      nowMs,
    }),
    buildAuditLogStep({
      actorUserId: input.userId,
      actorRole: "customer",
      action: "PROJECT_BRIEF_SUBMITTED",
      targetType: "project",
      targetId: proj.id,
      description: `${proj.projectCode} için tasarım briefi kaydedildi.`,
      request: input.request,
      nowMs,
    }),
  );

  const adapter = getAdapterForDb(db);
  await adapter.executeAtomic(steps, input.atomicOptions);
}

async function resolveProjectRevisionLimit(
  db: AppDatabase,
  proj: typeof projects.$inferSelect,
  actorUserId: string,
  request?: Request,
): Promise<number | null> {
  let snapshotScopeJson: string | null | undefined;
  let hasOrderLink = false;

  if (proj.pokOrderId) {
    hasOrderLink = true;
    const [item] = await db
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, proj.pokOrderId))
      .limit(1);
    if (item) {
      const [snap] = await db
        .select()
        .from(serviceProductSnapshots)
        .where(eq(serviceProductSnapshots.id, item.productSnapshotId))
        .limit(1);
      snapshotScopeJson = snap?.scopeJson;
    }
  } else if (proj.orderId) {
    hasOrderLink = true;
    const [bridgeOrder] = await db
      .select()
      .from(shopierOrders)
      .where(eq(shopierOrders.id, proj.orderId))
      .limit(1);
    if (bridgeOrder) {
      const [snap] = await db
        .select()
        .from(serviceProductSnapshots)
        .where(eq(serviceProductSnapshots.id, bridgeOrder.productSnapshotId))
        .limit(1);
      snapshotScopeJson = snap?.scopeJson;
    }
  }

  // Sipariş / snapshot bağlantısı olmayan projelerde sınırsız hak varsayımı yapılmaz; güvenli başarısız olur.
  if (!hasOrderLink) {
    await recordAuditLog(db, {
      actorUserId,
      actorRole: "customer",
      action: "PROJECT_REVISION_BLOCKED_MISSING_SNAPSHOT",
      targetType: "project",
      targetId: proj.id,
      outcome: "denied",
      description: `${proj.projectCode}: Sipariş snapshot bağlantısı bulunamadığı için revizyon reddedildi.`,
      request,
    });
    throw new Error(
      "Bu proje için sipariş ürün snapshot kaydı bulunmadığından otomatik revizyon hakkı doğrulanamadı; kaydınız yönetici incelemesine yönlendirilmelidir.",
    );
  }

  const policy = parseSnapshotRevisionPolicy(snapshotScopeJson);
  if (!policy.valid) {
    await recordAuditLog(db, {
      actorUserId,
      actorRole: "customer",
      action: "PROJECT_REVISION_BLOCKED_CORRUPT_SNAPSHOT",
      targetType: "project",
      targetId: proj.id,
      outcome: "denied",
      description: `${proj.projectCode}: ${policy.reason}`,
      request,
    });
    throw new Error(policy.reason);
  }

  if (policy.kind === "none") {
    throw new Error(
      "Bu hizmet paketine dahil revizyon hakkı bulunmamaktadır (0 revizyon). Ek revizyon için destek talebi oluşturabilirsiniz.",
    );
  }

  return policy.kind === "unlimited" ? null : policy.limit;
}

export async function requestCustomerProjectRevision(
  db: AppDatabase,
  params: {
    projectId: string;
    customerId: string;
    userId: string;
    requestNotes: string;
    request?: Request;
    atomicOptions?: AtomicExecutionOptions;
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

  if (!REVISION_ELIGIBLE_PROJECT_STATUSES.includes(proj.status)) {
    throw new Error(
      `Proje '${PROJECT_STATUS_LABELS[proj.status]}' durumunda olduğu için yeni revizyon talebi açılamaz.`,
    );
  }
  if (proj.status !== "revision_pending") {
    assertProjectTransition(proj.status, "revision_pending");
  }

  const notes = params.requestNotes.trim();
  if (notes.length < 10) {
    throw new Error("Revizyon talebi açıklaması en az 10 karakter olmalıdır.");
  }

  const limitOrNull = await resolveProjectRevisionLimit(db, proj, params.userId, params.request);

  const nowMs = Date.now();
  const revId = crypto.randomUUID();
  const eligibleStatusesSql = REVISION_ELIGIBLE_PROJECT_STATUSES.map((s) => `'${s}'`).join(", ");

  const adapter = getAdapterForDb(db);
  try {
    await adapter.executeAtomic(
      [
        {
          sql: `INSERT INTO revisions (id, project_id, revision_no, request_notes, status, created_at)
                VALUES (
                  ?,
                  (
                    SELECT p.id FROM projects p
                    WHERE p.id = ?
                      AND p.customer_id = ?
                      AND p.status IN (${eligibleStatusesSql})
                      AND (? IS NULL OR (SELECT COUNT(*) FROM revisions r WHERE r.project_id = p.id) < ?)
                  ),
                  COALESCE((SELECT MAX(r2.revision_no) FROM revisions r2 WHERE r2.project_id = ?), 0) + 1,
                  ?,
                  'requested',
                  ?
                )`,
          params: [
            revId,
            proj.id,
            params.customerId,
            limitOrNull,
            limitOrNull,
            proj.id,
            notes,
            nowMs,
          ],
          minChanges: 1,
          conflictMessage:
            limitOrNull !== null
              ? `Bu pakete tanımlı revizyon hakkınız (${limitOrNull}) dolmuştur.`
              : "Revizyon talebi proje durumu nedeniyle açılamadı.",
        },
        {
          sql: `INSERT INTO project_status_history
                (id, project_id, from_status, to_status, changed_by_user_id, note, created_at)
                VALUES (?, ?, ?, 'revision_pending', ?, 'Müşteri yeni revizyon talebi iletti.', ?)`,
          params: [crypto.randomUUID(), proj.id, proj.status, params.userId, nowMs],
        },
        {
          sql: `UPDATE projects
                SET status = 'revision_pending', updated_at = ?
                WHERE id = ? AND customer_id = ?`,
          params: [nowMs, proj.id, params.customerId],
          minChanges: 1,
        },
        buildOutboxNotificationStep({
          userId: params.userId,
          channel: "internal_panel",
          templateKey: "project_revision_requested",
          eventKey: `revision:requested:${revId}`,
          payload: { projectId: proj.id, revisionId: revId },
          nowMs,
        }),
        buildAuditLogStep({
          actorUserId: params.userId,
          actorRole: "customer",
          action: "PROJECT_REVISION_REQUESTED",
          targetType: "revision",
          targetId: revId,
          description: `${proj.projectCode} için revizyon talebi oluşturuldu.`,
          request: params.request,
          nowMs,
        }),
      ],
      params.atomicOptions,
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (
      limitOrNull !== null &&
      (msg.includes("NOT NULL") || msg.includes("revisions.project_id") || msg.includes("SQLITE_CONSTRAINT"))
    ) {
      throw new Error(`Bu pakete tanımlı revizyon hakkınız (${limitOrNull}) dolmuştur.`, {
        cause: err,
      });
    }
    throw err;
  }

  const [createdRev] = await db
    .select({ revisionNo: revisions.revisionNo })
    .from(revisions)
    .where(eq(revisions.id, revId))
    .limit(1);

  return { revisionId: revId, revisionNo: createdRev?.revisionNo ?? 1 };
}

export async function listBriefsForStaff(
  db: AppDatabase,
  options: { limit?: number; offset?: number } = {},
) {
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
    .orderBy(desc(projectBriefs.submittedAt))
    .limit(Math.min(Math.max(options.limit ?? 100, 1), 200))
    .offset(Math.max(options.offset ?? 0, 0));
}

export async function listRevisionsForStaff(
  db: AppDatabase,
  options: { limit?: number; offset?: number } = {},
) {
  return db
    .select({
      revision: revisions,
      projectCode: projects.projectCode,
      projectTitle: projects.title,
      customerCode: projects.customerCode,
    })
    .from(revisions)
    .innerJoin(projects, eq(revisions.projectId, projects.id))
    .orderBy(desc(revisions.createdAt))
    .limit(Math.min(Math.max(options.limit ?? 100, 1), 200))
    .offset(Math.max(options.offset ?? 0, 0));
}

export async function updateRevisionByStaff(
  db: AppDatabase,
  params: {
    revisionId: string;
    status: RevisionStatus;
    responseNotes?: string;
    actorUserId: string;
    actorRole: AppRoleCode;
    request?: Request;
    atomicOptions?: AtomicExecutionOptions;
  },
) {
  const [rev] = await db
    .select()
    .from(revisions)
    .where(eq(revisions.id, params.revisionId))
    .limit(1);
  if (!rev) throw new Error("Revizyon kaydı bulunamadı.");

  assertRevisionTransition(rev.status as RevisionStatus, params.status);

  const [proj] = await db
    .select()
    .from(projects)
    .where(eq(projects.id, rev.projectId))
    .limit(1);
  if (!proj) throw new Error("Revizyona bağlı proje bulunamadı.");

  const [cust] = await db
    .select({ userId: customers.userId })
    .from(customers)
    .where(eq(customers.id, proj.customerId))
    .limit(1);

  let nextProjectStatus: ProjectStatus | null = null;
  if (params.status === "in_progress" && proj.status === "revision_pending") {
    nextProjectStatus = "revision_in_progress";
  } else if (
    (params.status === "completed" || params.status === "rejected") &&
    (proj.status === "revision_pending" || proj.status === "revision_in_progress")
  ) {
    const otherOpen = await db
      .select({ id: revisions.id })
      .from(revisions)
      .where(
        and(
          eq(revisions.projectId, proj.id),
          ne(revisions.id, rev.id),
          inArray(revisions.status, ["requested", "in_progress"]),
        ),
      )
      .limit(1);
    if (otherOpen.length === 0) {
      nextProjectStatus = "preview_ready";
    }
  }

  if (nextProjectStatus) {
    assertProjectTransition(proj.status, nextProjectStatus);
  }

  const nowMs = Date.now();
  const nextCompletedAt =
    params.status === "completed" ? rev.completedAt?.getTime() ?? nowMs : rev.completedAt?.getTime() ?? null;

  const steps: AtomicSqlStep[] = [
    {
      sql: `UPDATE revisions
            SET status = ?, response_notes = ?, completed_at = ?
            WHERE id = ? AND status = ?`,
      params: [
        params.status,
        params.responseNotes?.trim() || null,
        nextCompletedAt,
        rev.id,
        rev.status,
      ],
      minChanges: 1,
      conflictMessage: "Revizyon eşzamanlı olarak güncellendi; lütfen tekrar deneyin.",
    },
  ];

  if (nextProjectStatus) {
    steps.push(
      {
        sql: `INSERT INTO project_status_history
              (id, project_id, from_status, to_status, changed_by_user_id, note, created_at)
              VALUES (
                ?,
                (SELECT id FROM projects WHERE id = ? AND status = ?),
                ?, ?, ?, ?, ?
              )`,
        params: [
          crypto.randomUUID(),
          proj.id,
          proj.status,
          proj.status,
          nextProjectStatus,
          params.actorUserId,
          `Revizyon #${rev.revisionNo} (${params.status}) sonrası otomatik proje durumu güncellendi.`,
          nowMs,
        ],
      },
      {
        sql: `UPDATE projects
              SET status = ?, updated_at = ?
              WHERE id = ? AND status = ?`,
        params: [nextProjectStatus, nowMs, proj.id, proj.status],
        minChanges: 1,
      },
    );
  }

  steps.push(
    buildOutboxNotificationStep({
      userId: cust?.userId ?? null,
      channel: "internal_panel",
      templateKey: "project_revision_updated",
      eventKey: `revision:updated:${rev.id}:${params.status}:${nowMs}`,
      payload: {
        projectId: proj.id,
        revisionId: rev.id,
        revisionNo: rev.revisionNo,
        status: params.status,
        nextProjectStatus,
      },
      nowMs,
    }),
    buildAuditLogStep({
      actorUserId: params.actorUserId,
      actorRole: params.actorRole,
      action: "PROJECT_REVISION_UPDATED",
      targetType: "revision",
      targetId: rev.id,
      description: `Revizyon #${rev.revisionNo} durumu '${params.status}' olarak güncellendi.`,
      details: nextProjectStatus ? { fromProjectStatus: proj.status, toProjectStatus: nextProjectStatus } : undefined,
      request: params.request,
      nowMs,
    }),
  );

  const adapter = getAdapterForDb(db);
  await adapter.executeAtomic(steps, params.atomicOptions);
}

export async function listSubscriptionsForStaff(
  db: AppDatabase,
  options: { limit?: number; offset?: number } = {},
) {
  return db
    .select({
      subscription: subscriptions,
      customerCode: customers.customerCode,
      productName: serviceProducts.name,
    })
    .from(subscriptions)
    .innerJoin(customers, eq(subscriptions.customerId, customers.id))
    .innerJoin(serviceProducts, eq(subscriptions.productId, serviceProducts.id))
    .orderBy(desc(subscriptions.createdAt))
    .limit(Math.min(Math.max(options.limit ?? 100, 1), 200))
    .offset(Math.max(options.offset ?? 0, 0));
}

export async function listNotificationsForStaff(
  db: AppDatabase,
  options: { limit?: number; offset?: number } = {},
) {
  return db
    .select({
      notification: notifications,
      userEmail: users.email,
      userName: users.name,
    })
    .from(notifications)
    .leftJoin(users, eq(notifications.userId, users.id))
    .orderBy(desc(notifications.createdAt))
    .limit(Math.min(Math.max(options.limit ?? 100, 1), 200))
    .offset(Math.max(options.offset ?? 0, 0));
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
