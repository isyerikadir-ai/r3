import { randomBytes, randomUUID } from "node:crypto";
import { and, desc, eq, inArray, like, or } from "drizzle-orm";
import type { AppDatabase, IDatabaseAdapter } from "~/server/db/ports";
import { getAdapterForDb } from "~/server/db/client";
import {
  auditLogs,
  customers,
  publicInquiries,
  supportTickets,
  ticketMessages,
  users,
  type AppRoleCode,
  type PublicInquiryStatus,
  type TicketStatus,
} from "~/server/db/schema";
import { escapeHtml, getClientIp, hashClientIp, recordAuditLog, sha256Hex } from "~/server/services/security";
import { getActiveRequestRuntime } from "~/server/runtime/requestContext";
import { dispatchEmailNotification } from "~/server/services/notificationOutbox";

// ============================================================================
// Müşteri Destek Talepleri (`support_tickets` & `ticket_messages`)
// ============================================================================

export async function createCustomerTicket(
  db: AppDatabase,
  adapter: IDatabaseAdapter,
  params: {
    customerId: string;
    customerCode: string;
    userId: string;
    category: string;
    subject: string;
    description: string;
    priority?: "low" | "normal" | "high" | "urgent";
    source?: "panel" | "whatsapp_manual";
    whatsappContactRef?: string | null;
    request?: Request;
  },
) {
  const subject = params.subject.trim();
  const description = params.description.trim();
  if (subject.length < 3 || description.length < 10) {
    throw new Error("Konu en az 3, açıklama en az 10 karakter olmalıdır.");
  }

  const ticketId = randomUUID();
  const ticketCode = await adapter.assignNextSequenceCode("ticket", "T-");
  const now = new Date();
  const [customerUser] = await db.select({ email: users.email, name: users.name }).from(users).where(eq(users.id, params.userId)).limit(1);
  const notificationId = randomUUID();
  const eventKey = `support-ticket-created:${ticketId}`;
  const email = {
    to: customerUser?.email ?? "",
    subject: `POK destek talebiniz alındı: ${ticketCode}`,
    templateKey: "support_update" as const,
    actionUrl: "",
    text: `${customerUser?.name ?? "Merhaba"}, ${ticketCode} numaralı destek talebiniz alınmıştır. Ekibimiz talebinizi inceleyecektir.`,
    html: `<p>Merhaba ${escapeHtml(customerUser?.name ?? "")},</p><p><strong>${ticketCode}</strong> numaralı destek talebiniz alındı. Ekibimiz talebinizi inceleyecektir.</p>`,
  };
  await getAdapterForDb(db, adapter).executeAtomic([
    { sql: `INSERT INTO support_tickets (id, ticket_code, customer_id, source, whatsapp_contact_ref, category, subject, description, priority, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)`, params: [ticketId, ticketCode, params.customerId, params.source ?? "panel", params.whatsappContactRef?.trim() || null, params.category.trim() || "technical_support", subject, description, params.priority ?? "normal", now.getTime(), now.getTime()] },
    { sql: `INSERT INTO ticket_messages (id, ticket_id, sender_user_id, sender_role, body, is_internal_note, created_at) VALUES (?, ?, ?, 'customer', ?, 0, ?)`, params: [randomUUID(), ticketId, params.userId, description, now.getTime()] },
    { sql: `INSERT INTO audit_logs (id, actor_user_id, actor_role, action, target_type, target_id, outcome, description, details_json, ip_hash, created_at) VALUES (?, ?, 'customer', 'SUPPORT_TICKET_CREATED', 'support_ticket', ?, 'success', ?, ?, ?, ?)`, params: [randomUUID(), params.userId, ticketId, `${ticketCode} (${params.customerCode}) oluşturuldu.`, JSON.stringify({ ticketCode, category: params.category, source: params.source ?? "panel" }), params.request ? hashClientIp(params.request) : null, now.getTime()] },
    { sql: `INSERT OR IGNORE INTO notifications (id, user_id, channel, template_key, event_key, payload_json, status, attempt_count, created_at) VALUES (?, ?, 'email', 'support_update', ?, ?, 'queued', 0, ?)`, params: [notificationId, params.userId, eventKey, JSON.stringify(email), now.getTime()] },
  ]);

  const activeRuntime = getActiveRequestRuntime();
  if (activeRuntime) {
    try { await dispatchEmailNotification(db, adapter, activeRuntime.emailProvider, notificationId); } catch { /* the committed ticket and queued notice remain available for retry */ }
  }

  return { ticketId, ticketCode };
}

export async function listCustomerTickets(db: AppDatabase, customerId: string) {
  return db
    .select()
    .from(supportTickets)
    .where(eq(supportTickets.customerId, customerId))
    .orderBy(desc(supportTickets.updatedAt));
}

/**
 * Müşteri yalnızca kendi talebini görebilir (`customerId` filtresi) ve `isInternalNote = true`
 * dahili operatör notları müşteriye kesinlikle döndürülmez.
 */
export async function getCustomerTicketDetail(
  db: AppDatabase,
  ticketId: string,
  customerId: string,
) {
  const [ticket] = await db
    .select({
      id: supportTickets.id,
      ticketCode: supportTickets.ticketCode,
      customerId: supportTickets.customerId,
      source: supportTickets.source,
      category: supportTickets.category,
      subject: supportTickets.subject,
      description: supportTickets.description,
      priority: supportTickets.priority,
      status: supportTickets.status,
      createdAt: supportTickets.createdAt,
      updatedAt: supportTickets.updatedAt,
      closedAt: supportTickets.closedAt,
    })
    .from(supportTickets)
    .where(and(eq(supportTickets.id, ticketId), eq(supportTickets.customerId, customerId)))
    .limit(1);

  if (!ticket) return null;

  const visibleMessages = await db
    .select({
      id: ticketMessages.id,
      ticketId: ticketMessages.ticketId,
      senderRole: ticketMessages.senderRole,
      body: ticketMessages.body,
      createdAt: ticketMessages.createdAt,
    })
    .from(ticketMessages)
    .where(and(eq(ticketMessages.ticketId, ticket.id), eq(ticketMessages.isInternalNote, false)))
    .orderBy(ticketMessages.createdAt);

  return { ticket, messages: visibleMessages };
}

export async function addCustomerTicketReply(
  db: AppDatabase,
  params: {
    ticketId: string;
    customerId: string;
    userId: string;
    body: string;
    request?: Request;
  },
) {
  const body = params.body.trim();
  if (body.length < 2) {
    throw new Error("Mesaj metni boş bırakılamaz.");
  }

  const [ticket] = await db
    .select()
    .from(supportTickets)
    .where(and(eq(supportTickets.id, params.ticketId), eq(supportTickets.customerId, params.customerId)))
    .limit(1);

  if (!ticket) {
    throw new Error("Destek talebi bulunamadı veya erişim yetkiniz yok.");
  }
  if (ticket.status === "closed") {
    throw new Error("Kapatılmış talebe yeni mesaj eklenemez.");
  }

  const now = new Date();
  await db.insert(ticketMessages).values({
    id: randomUUID(),
    ticketId: ticket.id,
    senderUserId: params.userId,
    senderRole: "customer",
    body,
    isInternalNote: false,
    createdAt: now,
  });

  await db
    .update(supportTickets)
    .set({ status: "waiting_support", updatedAt: now })
    .where(eq(supportTickets.id, ticket.id));

  await recordAuditLog(db, {
    actorUserId: params.userId,
    actorRole: "customer",
    action: "SUPPORT_TICKET_CUSTOMER_REPLY",
    targetType: "support_ticket",
    targetId: ticket.id,
    description: `${ticket.ticketCode} için müşteri yanıtı eklendi.`,
    request: params.request,
  });
}

// ============================================================================
// Yönetici & Support Personeli Talep / WhatsApp Manuel Eşleştirme İşlemleri
// ============================================================================

export async function listTicketsForStaff(
  db: AppDatabase,
  filter: { search?: string; status?: string; source?: string } = {},
) {
  const conditions = [];
  if (filter.status && filter.status !== "all") {
    conditions.push(eq(supportTickets.status, filter.status as TicketStatus));
  }
  if (filter.source && filter.source !== "all") {
    conditions.push(eq(supportTickets.source, filter.source));
  }
  if (filter.search?.trim()) {
    const q = `%${filter.search.trim()}%`;
    conditions.push(or(like(supportTickets.ticketCode, q), like(supportTickets.subject, q)));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const rows = await db
    .select({
      id: supportTickets.id,
      ticketCode: supportTickets.ticketCode,
      customerId: supportTickets.customerId,
      customerCode: customers.customerCode,
      customerName: users.name,
      customerEmail: users.email,
      assignedToUserId: supportTickets.assignedToUserId,
      source: supportTickets.source,
      whatsappContactRef: supportTickets.whatsappContactRef,
      category: supportTickets.category,
      subject: supportTickets.subject,
      priority: supportTickets.priority,
      status: supportTickets.status,
      createdAt: supportTickets.createdAt,
      updatedAt: supportTickets.updatedAt,
    })
    .from(supportTickets)
    .innerJoin(customers, eq(supportTickets.customerId, customers.id))
    .innerJoin(users, eq(customers.userId, users.id))
    .where(whereClause)
    .orderBy(desc(supportTickets.updatedAt));

  return rows;
}

export async function listSupportStaffMembers(db: AppDatabase) {
  return db
    .select({ id: users.id, name: users.name, email: users.email, role: users.role })
    .from(users)
    .where(inArray(users.role, ["admin", "support"]));
}

export async function getTicketDetailForStaff(db: AppDatabase, ticketId: string) {
  const [row] = await db
    .select({
      ticket: supportTickets,
      customerCode: customers.customerCode,
      customerName: users.name,
      customerEmail: users.email,
    })
    .from(supportTickets)
    .innerJoin(customers, eq(supportTickets.customerId, customers.id))
    .innerJoin(users, eq(customers.userId, users.id))
    .where(eq(supportTickets.id, ticketId))
    .limit(1);

  if (!row) return null;

  const [messages, history] = await Promise.all([
    db
      .select()
      .from(ticketMessages)
      .where(eq(ticketMessages.ticketId, row.ticket.id))
      .orderBy(ticketMessages.createdAt),
    db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.targetId, row.ticket.id))
      .orderBy(desc(auditLogs.createdAt))
      .limit(25),
  ]);

  return {
    ticket: row.ticket,
    customer: {
      id: row.ticket.customerId,
      customerCode: row.customerCode,
      name: row.customerName,
      email: row.customerEmail,
    },
    messages,
    history,
  };
}

export async function updateTicketByStaff(
  db: AppDatabase,
  params: {
    ticketId: string;
    status?: TicketStatus;
    priority?: "low" | "normal" | "high" | "urgent";
    assignedToUserId?: string | null;
    operatorNotes?: string | null;
    actorUserId: string;
    actorRole: AppRoleCode;
    request?: Request;
  },
) {
  const [ticket] = await db
    .select()
    .from(supportTickets)
    .where(eq(supportTickets.id, params.ticketId))
    .limit(1);
  if (!ticket) throw new Error("Destek talebi bulunamadı.");

  const now = new Date();
  const nextStatus = params.status ?? ticket.status;
  const closedAt =
    nextStatus === "closed" || nextStatus === "resolved" ? ticket.closedAt ?? now : null;

  await db
    .update(supportTickets)
    .set({
      status: nextStatus,
      priority: params.priority ?? ticket.priority,
      assignedToUserId:
        params.assignedToUserId !== undefined
          ? params.assignedToUserId || null
          : ticket.assignedToUserId,
      operatorNotes:
        params.operatorNotes !== undefined
          ? params.operatorNotes?.trim() || null
          : ticket.operatorNotes,
      closedAt,
      updatedAt: now,
    })
    .where(eq(supportTickets.id, ticket.id));

  await recordAuditLog(db, {
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    action: "SUPPORT_TICKET_UPDATED",
    targetType: "support_ticket",
    targetId: ticket.id,
    description: `${ticket.ticketCode} güncellendi (${ticket.status} -> ${nextStatus}).`,
    details: {
      fromStatus: ticket.status,
      toStatus: nextStatus,
      priority: params.priority ?? ticket.priority,
      assignedToUserId: params.assignedToUserId ?? ticket.assignedToUserId,
    },
    request: params.request,
  });
}

export async function addStaffTicketMessage(
  db: AppDatabase,
  params: {
    ticketId: string;
    body: string;
    isInternalNote: boolean;
    actorUserId: string;
    actorRole: AppRoleCode;
    request?: Request;
  },
) {
  const body = params.body.trim();
  if (body.length < 2) throw new Error("Mesaj veya not alanı boş olamaz.");

  const [ticket] = await db
    .select()
    .from(supportTickets)
    .where(eq(supportTickets.id, params.ticketId))
    .limit(1);
  if (!ticket) throw new Error("Talep bulunamadı.");

  const now = new Date();
  await db.insert(ticketMessages).values({
    id: randomUUID(),
    ticketId: ticket.id,
    senderUserId: params.actorUserId,
    senderRole: params.actorRole,
    body,
    isInternalNote: params.isInternalNote,
    createdAt: now,
  });

  if (!params.isInternalNote) {
    const nextStatus =
      ticket.status === "open" || ticket.status === "new" || ticket.status === "waiting_support"
        ? "waiting_customer"
        : ticket.status;
    await db
      .update(supportTickets)
      .set({ status: nextStatus, updatedAt: now })
      .where(eq(supportTickets.id, ticket.id));
  } else {
    await db
      .update(supportTickets)
      .set({ updatedAt: now })
      .where(eq(supportTickets.id, ticket.id));
  }

  await recordAuditLog(db, {
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    action: params.isInternalNote ? "SUPPORT_INTERNAL_NOTE_ADDED" : "SUPPORT_STAFF_REPLY_ADDED",
    targetType: "support_ticket",
    targetId: ticket.id,
    description: params.isInternalNote
      ? `${ticket.ticketCode} için dahili not eklendi.`
      : `${ticket.ticketCode} için müşteriye yanıt gönderildi.`,
    request: params.request,
  });
}

/**
 * Manuel WhatsApp Business görüşmesini doğrulanmış bir müşteri hesabıyla eşleştirir;
 * mevcut talebe bağlar veya yeni bir `whatsapp_manual` talebi oluşturur.
 * Dakika bakiyesini otomatik düşmez.
 */
export async function matchWhatsappConversationByStaff(
  db: AppDatabase,
  adapter: IDatabaseAdapter,
  params: {
    customerId: string;
    existingTicketId?: string | null;
    whatsappContactRef: string;
    operatorNotes: string;
    category: string;
    subject: string;
    description: string;
    actorUserId: string;
    actorRole: AppRoleCode;
    request?: Request;
  },
) {
  const contactRef = params.whatsappContactRef.trim();
  const operatorNotes = params.operatorNotes.trim();
  if (!contactRef || operatorNotes.length < 3) {
    throw new Error("WhatsApp iletişim referansı ve kısa operatör notu zorunludur.");
  }

  const [cust] = await db
    .select()
    .from(customers)
    .where(eq(customers.id, params.customerId))
    .limit(1);
  if (!cust) throw new Error("Eşleştirilecek doğrulanmış müşteri bulunamadı.");

  const now = new Date();
  if (params.existingTicketId) {
    const [existing] = await db
      .select()
      .from(supportTickets)
      .where(
        and(eq(supportTickets.id, params.existingTicketId), eq(supportTickets.customerId, cust.id)),
      )
      .limit(1);
    if (!existing) throw new Error("Seçilen müşteriye ait talep bulunamadı.");

    await db
      .update(supportTickets)
      .set({
        source: "whatsapp_manual",
        whatsappContactRef: contactRef,
        operatorNotes,
        updatedAt: now,
      })
      .where(eq(supportTickets.id, existing.id));

    await db.insert(ticketMessages).values({
      id: randomUUID(),
      ticketId: existing.id,
      senderUserId: params.actorUserId,
      senderRole: params.actorRole,
      body: `[WhatsApp Manuel Eşleştirme · ${contactRef}] ${operatorNotes}`,
      isInternalNote: true,
      createdAt: now,
    });

    await recordAuditLog(db, {
      actorUserId: params.actorUserId,
      actorRole: params.actorRole,
      action: "WHATSAPP_MANUAL_TICKET_LINKED",
      targetType: "support_ticket",
      targetId: existing.id,
      description: `${existing.ticketCode} talebi ${cust.customerCode} WhatsApp görüşmesiyle eşleştirildi.`,
      details: { customerCode: cust.customerCode, contactRef },
      request: params.request,
    });

    return { ticketId: existing.id, ticketCode: existing.ticketCode, created: false };
  }

  const subject = params.subject.trim();
  const description = params.description.trim();
  if (subject.length < 3 || description.length < 5) {
    throw new Error("Yeni talep oluştururken konu ve açıklama zorunludur.");
  }

  const ticketId = randomUUID();
  const ticketCode = await adapter.assignNextSequenceCode("ticket", "T-");

  await db.insert(supportTickets).values({
    id: ticketId,
    ticketCode,
    customerId: cust.id,
    assignedToUserId: params.actorUserId,
    source: "whatsapp_manual",
    whatsappContactRef: contactRef,
    operatorNotes,
    category: params.category || "technical_support",
    subject,
    description,
    priority: "normal",
    status: "open",
    createdAt: now,
    updatedAt: now,
  });

  await db.insert(ticketMessages).values({
    id: randomUUID(),
    ticketId,
    senderUserId: params.actorUserId,
    senderRole: params.actorRole,
    body: `[WhatsApp Manuel Kayıt · ${contactRef}] ${operatorNotes}`,
    isInternalNote: true,
    createdAt: now,
  });

  await recordAuditLog(db, {
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    action: "WHATSAPP_MANUAL_TICKET_CREATED",
    targetType: "support_ticket",
    targetId: ticketId,
    description: `${cust.customerCode} için manuel WhatsApp destek kaydı açıldı (${ticketCode}).`,
    details: { customerCode: cust.customerCode, contactRef },
    request: params.request,
  });

  return { ticketId, ticketCode, created: true };
}

// ============================================================================
// Ücretsiz ve Giriş Gerektirmeyen Misafir Destek Talepleri (`public_inquiries`)
// ============================================================================

export async function createPublicInquiry(
  db: AppDatabase,
  adapter: IDatabaseAdapter,
  params: {
    fullName: string;
    email: string;
    subject: string;
    category: string;
    message: string;
    source?: "public_form" | "whatsapp_manual";
    whatsappContactRef?: string | null;
    request?: Request;
  },
) {
  const fullName = params.fullName.trim();
  const email = params.email.trim().toLowerCase();
  const subject = params.subject.trim();
  const message = params.message.trim();

  if (fullName.length < 2) throw new Error("Ad soyad en az 2 karakter olmalıdır.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Geçerli bir e-posta adresi girin.");
  if (subject.length < 3) throw new Error("Konu en az 3 karakter olmalıdır.");
  if (message.length < 10) throw new Error("Mesaj en az 10 karakter olmalıdır.");

  const inquiryId = randomUUID();
  const inquiryCode = await adapter.assignNextSequenceCode("inquiry", "INQ-");
  const trackingToken = randomBytes(24).toString("base64url");
  const accessTokenHash = sha256Hex(`${inquiryCode}:${trackingToken}`);
  const ipHash = params.request ? sha256Hex(getClientIp(params.request)) : null;
  const now = new Date();

  await db.insert(publicInquiries).values({
    id: inquiryId,
    inquiryCode,
    accessTokenHash,
    fullName,
    email,
    subject,
    category: params.category.trim() || "general_inquiry",
    message,
    source: params.source ?? "public_form",
    whatsappContactRef: params.whatsappContactRef?.trim() || null,
    status: "open",
    ipHash,
    createdAt: now,
    updatedAt: now,
  });

  await recordAuditLog(db, {
    actorRole: params.source === "whatsapp_manual" ? "support" : "guest",
    action: "PUBLIC_INQUIRY_CREATED",
    targetType: "public_inquiry",
    targetId: inquiryId,
    description: `${inquiryCode} ücretsiz ön talep kaydedildi.`,
    details: { inquiryCode, category: params.category, source: params.source ?? "public_form" },
    request: params.request,
  });

  return { inquiryId, inquiryCode, trackingToken };
}

/**
 * Ziyaretçi takip bağlantısı (`kod` + tekil gizli `token`) ile yalnızca kendi ön talebinin
 * kamuya açık durum ve yanıtını görür; `internalNote` ve müşteri verisi asla dönülmez.
 */
export async function getPublicInquiryByCodeAndToken(
  db: AppDatabase,
  params: { inquiryCode: string; trackingToken: string },
) {
  const code = params.inquiryCode.trim().toUpperCase();
  const token = params.trackingToken.trim();
  if (!code || !token) return null;

  const expectedHash = sha256Hex(`${code}:${token}`);
  const [row] = await db
    .select({
      inquiryCode: publicInquiries.inquiryCode,
      fullName: publicInquiries.fullName,
      subject: publicInquiries.subject,
      category: publicInquiries.category,
      message: publicInquiries.message,
      status: publicInquiries.status,
      staffReply: publicInquiries.staffReply,
      createdAt: publicInquiries.createdAt,
      updatedAt: publicInquiries.updatedAt,
    })
    .from(publicInquiries)
    .where(and(eq(publicInquiries.inquiryCode, code), eq(publicInquiries.accessTokenHash, expectedHash)))
    .limit(1);

  return row ?? null;
}

export async function listPublicInquiriesForStaff(db: AppDatabase) {
  return db.select().from(publicInquiries).orderBy(desc(publicInquiries.createdAt));
}

export async function managePublicInquiryByStaff(
  db: AppDatabase,
  adapter: IDatabaseAdapter,
  params: {
    inquiryId: string;
    status: PublicInquiryStatus;
    staffReply?: string | null;
    internalNote?: string | null;
    matchCustomerId?: string | null;
    convertToCustomerTicket?: boolean;
    actorUserId: string;
    actorRole: AppRoleCode;
    request?: Request;
  },
) {
  const [inq] = await db
    .select()
    .from(publicInquiries)
    .where(eq(publicInquiries.id, params.inquiryId))
    .limit(1);
  if (!inq) throw new Error("Misafir destek kaydı bulunamadı.");

  const now = new Date();
  let linkedTicketId = inq.linkedTicketId;
  let matchedCustomerId = params.matchCustomerId?.trim() || inq.matchedCustomerId;

  if (params.convertToCustomerTicket && matchedCustomerId && !linkedTicketId) {
    const [cust] = await db
      .select()
      .from(customers)
      .where(eq(customers.id, matchedCustomerId))
      .limit(1);
    if (!cust) throw new Error("Eşleştirilecek müşteri bulunamadı.");

    const ticketId = randomUUID();
    const ticketCode = await adapter.assignNextSequenceCode("ticket", "T-");
    await db.insert(supportTickets).values({
      id: ticketId,
      ticketCode,
      customerId: cust.id,
      assignedToUserId: params.actorUserId,
      source: inq.source === "whatsapp_manual" ? "whatsapp_manual" : "panel",
      whatsappContactRef: inq.whatsappContactRef,
      category: inq.category,
      subject: inq.subject,
      description: inq.message,
      priority: "normal",
      status: "open",
      createdAt: now,
      updatedAt: now,
    });
    await db.insert(ticketMessages).values({
      id: randomUUID(),
      ticketId,
      senderUserId: params.actorUserId,
      senderRole: params.actorRole,
      body: `Misafir talebinden (${inq.inquiryCode}) doğrulanmış müşteri kaydına (${cust.customerCode}) aktarıldı.`,
      isInternalNote: true,
      createdAt: now,
    });
    linkedTicketId = ticketId;
    matchedCustomerId = cust.id;
  }

  await db
    .update(publicInquiries)
    .set({
      status: params.status,
      staffReply:
        params.staffReply !== undefined ? params.staffReply?.trim() || null : inq.staffReply,
      internalNote:
        params.internalNote !== undefined ? params.internalNote?.trim() || null : inq.internalNote,
      matchedCustomerId: matchedCustomerId ?? null,
      linkedTicketId: linkedTicketId ?? null,
      assignedToUserId: params.actorUserId,
      updatedAt: now,
    })
    .where(eq(publicInquiries.id, inq.id));

  await recordAuditLog(db, {
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    action: "PUBLIC_INQUIRY_UPDATED",
    targetType: "public_inquiry",
    targetId: inq.id,
    description: `${inq.inquiryCode} güncellendi (${params.status}).`,
    details: { matchedCustomerId: matchedCustomerId ?? null, linkedTicketId: linkedTicketId ?? null },
    request: params.request,
  });
}
