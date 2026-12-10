import { sql } from "drizzle-orm";
import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export type AccountStatus = "pending_email" | "active" | "suspended" | "deleted";
export type AppRoleCode = "customer" | "support" | "admin";
export type ProjectStatus =
  | "brief_pending"
  | "reviewing"
  | "designing"
  | "preview_ready"
  | "revision_pending"
  | "revision_in_progress"
  | "approval_pending"
  | "published"
  | "delivered"
  | "cancelled";

/**
 * Better Auth `user` modeli ile birleştirilmiş kullanıcı tablosu.
 */
export const users = sqliteTable(
  "users",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    firstName: text("first_name").notNull(),
    lastName: text("last_name").notNull(),
    email: text("email").notNull().unique(),
    emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
    image: text("image"),
    role: text("role").$type<AppRoleCode>().notNull().default("customer"),
    accountStatus: text("account_status").$type<AccountStatus>().notNull().default("pending_email"),
    mfaEnabled: integer("mfa_enabled", { mode: "boolean" }).notNull().default(false),
    suspendedReason: text("suspended_reason"),
    suspendedAt: integer("suspended_at", { mode: "timestamp_ms" }),
    deletedAt: integer("deleted_at", { mode: "timestamp_ms" }),
    lastLoginAt: integer("last_login_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
  },
  (table) => [index("idx_users_status").on(table.accountStatus)],
);

export const sessions = sqliteTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
  },
  (table) => [index("idx_sessions_user_expires").on(table.userId, table.expiresAt)],
);

export const accounts = sqliteTable(
  "accounts",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp_ms" }),
    refreshTokenExpiresAt: integer("refresh_token_expires_at", { mode: "timestamp_ms" }),
    scope: text("scope"),
    password: text("password"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
  },
  (table) => [
    index("idx_accounts_user_id").on(table.userId),
    uniqueIndex("uq_accounts_provider_account").on(table.providerId, table.accountId),
  ],
);

export const verificationTokens = sqliteTable(
  "verification_tokens",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    usedAt: integer("used_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
  },
  (table) => [index("idx_verification_identifier").on(table.identifier)],
);

export const roles = sqliteTable("roles", {
  id: text("id").primaryKey(),
  code: text("code").$type<AppRoleCode>().notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  permissionsJson: text("permissions_json"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
});

export const customerSequences = sqliteTable("customer_sequences", {
  key: text("key").primaryKey(),
  prefix: text("prefix").notNull().default("M-"),
  currentVal: integer("current_val").notNull().default(100000),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
});

export const customers = sqliteTable(
  "customers",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: "cascade" }),
    customerCode: text("customer_code").notNull().unique(),
    phone: text("phone"),
    companyName: text("company_name"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
  },
  (table) => [index("idx_customers_code").on(table.customerCode)],
);

export const consentRecords = sqliteTable(
  "consent_records",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    consentType: text("consent_type").notNull(),
    documentVersion: text("document_version").notNull(),
    accepted: integer("accepted", { mode: "boolean" }).notNull(),
    ipHash: text("ip_hash"),
    userAgent: text("user_agent"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
  },
  (table) => [index("idx_consent_user_type").on(table.userId, table.consentType)],
);

export const auditLogs = sqliteTable(
  "audit_logs",
  {
    id: text("id").primaryKey(),
    actorUserId: text("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    actorRole: text("actor_role"),
    action: text("action").notNull(),
    targetType: text("target_type").notNull(),
    targetId: text("target_id").notNull(),
    outcome: text("outcome").notNull().default("success"),
    description: text("description"),
    detailsJson: text("details_json"),
    ipHash: text("ip_hash"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
  },
  (table) => [index("idx_audit_action_created").on(table.action, table.createdAt)],
);

// ============================================================================
// Aşama 4 Domain & Gelecek Aşama Tabloları (D1 Uyumlu SQLite)
// ============================================================================

export const serviceCategories = sqliteTable("service_categories", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  sortOrder: integer("sort_order").notNull().default(0),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
});

export const serviceProducts = sqliteTable(
  "service_products",
  {
    id: text("id").primaryKey(),
    categoryId: text("category_id")
      .notNull()
      .references(() => serviceCategories.id, { onDelete: "restrict" }),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    description: text("description").notNull(),
    detailedDescription: text("detailed_description"),
    priceKurus: integer("price_kurus"),
    discountedPriceKurus: integer("discounted_price_kurus"),
    currency: text("currency").notNull().default("TRY"),
    vatDisplayMode: text("vat_display_mode").notNull().default("excluded_note"),
    revisionLimit: integer("revision_limit"),
    pageLimit: integer("page_limit"),
    supportMinutes: integer("support_minutes"),
    extraMinutesAmount: integer("extra_minutes_amount"),
    iconName: text("icon_name"),
    isFeatured: integer("is_featured", { mode: "boolean" }).notNull().default(false),
    catalogStatus: text("catalog_status")
      .$type<"draft" | "pending_config" | "active">()
      .notNull()
      .default("pending_config"),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    shopierProductRef: text("shopier_product_ref"),
    shopierCheckoutUrl: text("shopier_checkout_url"),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
  },
  (table) => [index("idx_products_category_active").on(table.categoryId, table.isActive)],
);

export const serviceFeatures = sqliteTable(
  "service_features",
  {
    id: text("id").primaryKey(),
    productId: text("product_id")
      .notNull()
      .references(() => serviceProducts.id, { onDelete: "cascade" }),
    featureType: text("feature_type").$type<"included" | "excluded">().notNull(),
    text: text("text").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (table) => [index("idx_features_product").on(table.productId, table.featureType)],
);

export const serviceProductSnapshots = sqliteTable(
  "service_product_snapshots",
  {
    id: text("id").primaryKey(),
    productId: text("product_id").references(() => serviceProducts.id, { onDelete: "set null" }),
    orderId: text("order_id"),
    name: text("name").notNull(),
    description: text("description").notNull(),
    priceKurus: integer("price_kurus"),
    currency: text("currency").notNull().default("TRY"),
    vatDisplayMode: text("vat_display_mode").notNull(),
    scopeJson: text("scope_json").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
  },
  (table) => [index("idx_snapshot_order").on(table.orderId)],
);

export type PokOrderStatus =
  | "pending_payment"
  | "awaiting_verification"
  | "paid"
  | "payment_failed"
  | "cancelled"
  | "review_required"
  | "refund_pending"
  | "partially_refunded"
  | "refunded";

export type PokOrderMatchStatus =
  | "unmatched"
  | "auto_matched"
  | "review_required"
  | "manual_matched";

export const orders = sqliteTable(
  "orders",
  {
    id: text("id").primaryKey(),
    orderCode: text("order_code").notNull().unique(),
    customerId: text("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "restrict" }),
    customerCode: text("customer_code").notNull(),
    customerEmailSnapshot: text("customer_email_snapshot").notNull(),
    status: text("status").$type<PokOrderStatus>().notNull().default("pending_payment"),
    fulfillmentStatus: text("fulfillment_status").notNull().default("awaiting_payment"),
    matchStatus: text("match_status").$type<PokOrderMatchStatus>().notNull().default("unmatched"),
    totalAmountKurus: integer("total_amount_kurus").notNull(),
    currency: text("currency").notNull().default("TRY"),
    requestIdempotencyKey: text("request_idempotency_key"),
    shopierOrderId: text("shopier_order_id").unique(),
    shopierCheckoutUrlUsed: text("shopier_checkout_url_used"),
    checkoutRedirectedAt: integer("checkout_redirected_at", { mode: "timestamp_ms" }),
    paidAt: integer("paid_at", { mode: "timestamp_ms" }),
    reviewReason: text("review_reason"),
    reviewEvidenceRef: text("review_evidence_ref"),
    reviewedByUserId: text("reviewed_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    reviewedAt: integer("reviewed_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
  },
  (table) => [
    index("idx_pok_orders_customer").on(table.customerId, table.createdAt),
    index("idx_pok_orders_status").on(table.status, table.matchStatus),
    uniqueIndex("uq_orders_request_idempotency_key").on(table.requestIdempotencyKey),
  ],
);

export const orderItems = sqliteTable(
  "order_items",
  {
    id: text("id").primaryKey(),
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    serviceProductId: text("service_product_id").references(() => serviceProducts.id, {
      onDelete: "set null",
    }),
    productSnapshotId: text("product_snapshot_id")
      .notNull()
      .references(() => serviceProductSnapshots.id, { onDelete: "restrict" }),
    quantity: integer("quantity").notNull().default(1),
    unitPriceKurus: integer("unit_price_kurus").notNull(),
    totalKurus: integer("total_kurus").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
  },
  (table) => [index("idx_order_items_order").on(table.orderId)],
);

export const shopierOrders = sqliteTable(
  "shopier_orders",
  {
    id: text("id").primaryKey(),
    orderCode: text("order_code").notNull().unique(),
    customerId: text("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "restrict" }),
    pokOrderId: text("pok_order_id").references(() => orders.id, { onDelete: "set null" }),
    productSnapshotId: text("product_snapshot_id")
      .notNull()
      .references(() => serviceProductSnapshots.id, { onDelete: "restrict" }),
    shopierOrderId: text("shopier_order_id").unique(),
    buyerEmail: text("buyer_email"),
    buyerNote: text("buyer_note"),
    amountKurus: integer("amount_kurus"),
    currency: text("currency").notNull().default("TRY"),
    paymentStatus: text("payment_status").notNull().default("pending"),
    fulfillmentStatus: text("fulfillment_status").notNull().default("awaiting_payment"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
    paidAt: integer("paid_at", { mode: "timestamp_ms" }),
  },
  (table) => [index("idx_orders_customer").on(table.customerId, table.createdAt)],
);

export const shopierWebhookEvents = sqliteTable(
  "shopier_webhook_events",
  {
    id: text("id").primaryKey(),
    deliveryKey: text("delivery_key").notNull().unique(),
    eventType: text("event_type").notNull(),
    shopierOrderId: text("shopier_order_id"),
    shopierRefundId: text("shopier_refund_id"),
    pokOrderId: text("pok_order_id").references(() => orders.id, { onDelete: "set null" }),
    signatureValid: integer("signature_valid", { mode: "boolean" }).notNull(),
    processingStatus: text("processing_status").notNull(),
    errorReason: text("error_reason"),
    retryCount: integer("retry_count").notNull().default(0),
    sanitizedSummaryJson: text("sanitized_summary_json"),
    receivedAt: integer("received_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
    processedAt: integer("processed_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    index("idx_webhook_events_shopier_order").on(table.shopierOrderId, table.eventType),
    index("idx_webhook_events_status").on(table.processingStatus, table.receivedAt),
  ],
);

export const payments = sqliteTable(
  "payments",
  {
    id: text("id").primaryKey(),
    orderId: text("order_id")
      .notNull()
      .references(() => shopierOrders.id, { onDelete: "restrict" }),
    pokOrderId: text("pok_order_id").references(() => orders.id, { onDelete: "set null" }),
    provider: text("provider").notNull().default("shopier"),
    providerPaymentId: text("provider_payment_id").unique(),
    shopierOrderId: text("shopier_order_id"),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    amountKurus: integer("amount_kurus").notNull(),
    currency: text("currency").notNull().default("TRY"),
    verificationMethod: text("verification_method").notNull().default("webhook_hmac_and_api"),
    status: text("status").notNull(),
    detailsJson: text("details_json"),
    verifiedAt: integer("verified_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
  },
  (table) => [index("idx_payments_order").on(table.orderId)],
);

export const refunds = sqliteTable(
  "refunds",
  {
    id: text("id").primaryKey(),
    paymentId: text("payment_id")
      .notNull()
      .references(() => payments.id, { onDelete: "restrict" }),
    orderId: text("order_id")
      .notNull()
      .references(() => shopierOrders.id, { onDelete: "restrict" }),
    pokOrderId: text("pok_order_id").references(() => orders.id, { onDelete: "set null" }),
    shopierRefundId: text("shopier_refund_id").unique(),
    shopierOrderId: text("shopier_order_id"),
    amountKurus: integer("amount_kurus").notNull(),
    currency: text("currency").notNull().default("TRY"),
    reason: text("reason").notNull(),
    shopierStatus: text("shopier_status"),
    status: text("status").notNull().default("requested"),
    processedBy: text("processed_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
    completedAt: integer("completed_at", { mode: "timestamp_ms" }),
  },
  (table) => [index("idx_refunds_order").on(table.orderId, table.status)],
);

export const projects = sqliteTable(
  "projects",
  {
    id: text("id").primaryKey(),
    projectCode: text("project_code").notNull().unique(),
    customerId: text("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "restrict" }),
    customerCode: text("customer_code").notNull(),
    orderId: text("order_id").references(() => shopierOrders.id, { onDelete: "set null" }),
    pokOrderId: text("pok_order_id").references(() => orders.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    status: text("status").$type<ProjectStatus>().notNull().default("brief_pending"),
    notes: text("notes"),
    deliveredAt: integer("delivered_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
  },
  (table) => [
    index("idx_projects_customer_status").on(table.customerId, table.status),
    uniqueIndex("uq_projects_pok_order")
      .on(table.pokOrderId)
      .where(sql`pok_order_id IS NOT NULL`),
  ],
);

export const projectBriefs = sqliteTable("project_briefs", {
  id: text("id").primaryKey(),
  projectId: text("project_id")
    .notNull()
    .unique()
    .references(() => projects.id, { onDelete: "cascade" }),
  siteName: text("site_name").notNull(),
  sector: text("sector"),
  briefJson: text("brief_json").notNull(),
  submittedAt: integer("submitted_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
});

export const projectStatusHistory = sqliteTable(
  "project_status_history",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    fromStatus: text("from_status"),
    toStatus: text("to_status").notNull(),
    changedByUserId: text("changed_by_user_id").references(() => users.id, { onDelete: "set null" }),
    note: text("note"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
  },
  (table) => [index("idx_project_history_proj").on(table.projectId, table.createdAt)],
);

export const projectFiles = sqliteTable(
  "project_files",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    fileName: text("file_name").notNull(),
    storageKey: text("storage_key").notNull().unique(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    uploadedByUserId: text("uploaded_by_user_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
  },
  (table) => [index("idx_project_files_proj").on(table.projectId)],
);

export const revisions = sqliteTable(
  "revisions",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    revisionNo: integer("revision_no").notNull(),
    requestNotes: text("request_notes").notNull(),
    status: text("status").notNull().default("requested"),
    responseNotes: text("response_notes"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
    completedAt: integer("completed_at", { mode: "timestamp_ms" }),
  },
  (table) => [uniqueIndex("uq_revisions_proj_no").on(table.projectId, table.revisionNo)],
);

export type TicketStatus =
  | "open"
  | "new"
  | "in_progress"
  | "waiting_customer"
  | "waiting_support"
  | "resolved"
  | "closed";

export const supportTickets = sqliteTable(
  "support_tickets",
  {
    id: text("id").primaryKey(),
    ticketCode: text("ticket_code").notNull().unique(),
    customerId: text("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "restrict" }),
    assignedToUserId: text("assigned_to_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    source: text("source").notNull().default("panel"),
    whatsappContactRef: text("whatsapp_contact_ref"),
    operatorNotes: text("operator_notes"),
    category: text("category").notNull(),
    subject: text("subject").notNull(),
    description: text("description").notNull(),
    priority: text("priority").notNull().default("normal"),
    status: text("status").$type<TicketStatus>().notNull().default("new"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
    closedAt: integer("closed_at", { mode: "timestamp_ms" }),
  },
  (table) => [index("idx_tickets_customer_status").on(table.customerId, table.status)],
);

export type PublicInquiryStatus = "open" | "in_progress" | "waiting_guest" | "resolved" | "closed";

/**
 * Ücretsiz ve giriş gerektirmeyen ziyaretçi destek/iletişim talepleri.
 * Doğrulanmış müşteri taleplerinden (support_tickets) tamamen ayrıdır.
 */
export const publicInquiries = sqliteTable(
  "public_inquiries",
  {
    id: text("id").primaryKey(),
    inquiryCode: text("inquiry_code").notNull().unique(),
    accessTokenHash: text("access_token_hash").notNull().unique(),
    fullName: text("full_name").notNull(),
    email: text("email").notNull(),
    subject: text("subject").notNull(),
    category: text("category").notNull(),
    message: text("message").notNull(),
    source: text("source").notNull().default("public_form"),
    whatsappContactRef: text("whatsapp_contact_ref"),
    status: text("status").$type<PublicInquiryStatus>().notNull().default("open"),
    assignedToUserId: text("assigned_to_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    staffReply: text("staff_reply"),
    internalNote: text("internal_note"),
    matchedCustomerId: text("matched_customer_id").references(() => customers.id, {
      onDelete: "set null",
    }),
    linkedTicketId: text("linked_ticket_id").references(() => supportTickets.id, {
      onDelete: "set null",
    }),
    ipHash: text("ip_hash"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
  },
  (table) => [
    index("idx_public_inquiries_status").on(table.status, table.createdAt),
    index("idx_public_inquiries_email").on(table.email),
  ],
);

export const ticketMessages = sqliteTable(
  "ticket_messages",
  {
    id: text("id").primaryKey(),
    ticketId: text("ticket_id")
      .notNull()
      .references(() => supportTickets.id, { onDelete: "cascade" }),
    senderUserId: text("sender_user_id").references(() => users.id, { onDelete: "set null" }),
    senderRole: text("sender_role").notNull(),
    body: text("body").notNull(),
    isInternalNote: integer("is_internal_note", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
  },
  (table) => [index("idx_ticket_messages_ticket").on(table.ticketId, table.createdAt)],
);

export const subscriptions = sqliteTable(
  "subscriptions",
  {
    id: text("id").primaryKey(),
    customerId: text("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "restrict" }),
    productId: text("product_id")
      .notNull()
      .references(() => serviceProducts.id, { onDelete: "restrict" }),
    lastOrderId: text("last_order_id").references(() => shopierOrders.id, { onDelete: "set null" }),
    periodStartUtc: integer("period_start_utc", { mode: "timestamp_ms" }).notNull(),
    periodEndUtc: integer("period_end_utc", { mode: "timestamp_ms" }).notNull(),
    status: text("status").notNull().default("active"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
  },
  (table) => [index("idx_subscriptions_customer").on(table.customerId, table.status)],
);

export const supportEntitlements = sqliteTable(
  "support_entitlements",
  {
    id: text("id").primaryKey(),
    customerId: text("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "restrict" }),
    subscriptionId: text("subscription_id").references(() => subscriptions.id, { onDelete: "set null" }),
    orderId: text("order_id").references(() => shopierOrders.id, { onDelete: "set null" }),
    pokOrderId: text("pok_order_id").references(() => orders.id, { onDelete: "set null" }),
    totalMinutes: integer("total_minutes").notNull(),
    usedMinutes: integer("used_minutes").notNull().default(0),
    validFromUtc: integer("valid_from_utc", { mode: "timestamp_ms" }).notNull(),
    validUntilUtc: integer("valid_until_utc", { mode: "timestamp_ms" }),
    grantedReason: text("granted_reason"),
    grantedByUserId: text("granted_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    status: text("status").notNull().default("active"),
  },
  (table) => [
    index("idx_entitlements_customer").on(table.customerId, table.status),
    uniqueIndex("uq_support_entitlements_pok_order")
      .on(table.pokOrderId)
      .where(sql`pok_order_id IS NOT NULL`),
  ],
);

export const availabilityRules = sqliteTable("availability_rules", {
  id: text("id").primaryKey(),
  dayOfWeek: integer("day_of_week").notNull(),
  isOpen: integer("is_open", { mode: "boolean" }).notNull().default(true),
  startTimeTr: text("start_time_tr"),
  endTimeTr: text("end_time_tr"),
  slotDurationMin: integer("slot_duration_min").notNull().default(30),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
});

export const blockedSlots = sqliteTable(
  "blocked_slots",
  {
    id: text("id").primaryKey(),
    startUtc: integer("start_utc", { mode: "timestamp_ms" }).notNull(),
    endUtc: integer("end_utc", { mode: "timestamp_ms" }).notNull(),
    reason: text("reason"),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
  },
  (table) => [index("idx_blocked_slots_range").on(table.startUtc, table.endUtc)],
);

export type AppointmentStatus =
  | "confirmed"
  | "pending"
  | "in_progress"
  | "completed"
  | "cancelled_by_customer"
  | "cancelled_by_admin"
  | "no_show";

export const appointments = sqliteTable(
  "appointments",
  {
    id: text("id").primaryKey(),
    appointmentCode: text("appointment_code").unique(),
    customerId: text("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "restrict" }),
    ticketId: text("ticket_id").references(() => supportTickets.id, { onDelete: "set null" }),
    assignedToUserId: text("assigned_to_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    startUtc: integer("start_utc", { mode: "timestamp_ms" }).notNull(),
    endUtc: integer("end_utc", { mode: "timestamp_ms" }).notNull(),
    durationMin: integer("duration_min").notNull().default(30),
    status: text("status").$type<AppointmentStatus>().notNull().default("confirmed"),
    anydeskConsent: integer("anydesk_consent", { mode: "boolean" }).notNull().default(false),
    cancellationReason: text("cancellation_reason"),
    cancelledByUserId: text("cancelled_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    notes: text("notes"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
  },
  (table) => [index("idx_appointments_customer_start").on(table.customerId, table.startUtc)],
);

/**
 * Veritabanı seviyesinde eşzamanlı randevu çakışmalarını (30 dk ve 60 dk dahil) önleyen
 * atomik slot kilidi tablosu. İptal edilen randevunun kilitleri silinir.
 */
export const appointmentSlotLocks = sqliteTable("appointment_slot_locks", {
  slotStartUtc: integer("slot_start_utc", { mode: "timestamp_ms" }).primaryKey(),
  appointmentId: text("appointment_id")
    .notNull()
    .references(() => appointments.id, { onDelete: "cascade" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
});

export const supportSessions = sqliteTable(
  "support_sessions",
  {
    id: text("id").primaryKey(),
    ticketId: text("ticket_id")
      .notNull()
      .references(() => supportTickets.id, { onDelete: "cascade" }),
    appointmentId: text("appointment_id").references(() => appointments.id, {
      onDelete: "set null",
    }),
    customerId: text("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "restrict" }),
    agentUserId: text("agent_user_id").references(() => users.id, { onDelete: "set null" }),
    channel: text("channel").notNull().default("anydesk"),
    startedAtUtc: integer("started_at_utc", { mode: "timestamp_ms" }).notNull(),
    pausedAtUtc: integer("paused_at_utc", { mode: "timestamp_ms" }),
    pausedTotalSec: integer("paused_total_sec").notNull().default(0),
    endedAtUtc: integer("ended_at_utc", { mode: "timestamp_ms" }),
    activeMinutes: integer("active_minutes").notNull().default(0),
    billedMinutes: integer("billed_minutes").notNull().default(0),
    billingSettled: integer("billing_settled", { mode: "boolean" }).notNull().default(false),
    problemSummary: text("problem_summary"),
    resolutionSummary: text("resolution_summary"),
    status: text("status").notNull().default("active"),
  },
  (table) => [
    index("idx_support_sessions_customer").on(table.customerId, table.startedAtUtc),
    index("idx_support_sessions_status").on(table.status, table.startedAtUtc),
  ],
);

export const supportUsage = sqliteTable(
  "support_usage",
  {
    id: text("id").primaryKey(),
    entitlementId: text("entitlement_id")
      .notNull()
      .references(() => supportEntitlements.id, { onDelete: "restrict" }),
    customerId: text("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "restrict" }),
    sessionId: text("session_id").references(() => supportSessions.id, { onDelete: "set null" }),
    idempotencyKey: text("idempotency_key").unique(),
    deltaMinutes: integer("delta_minutes").notNull(),
    reasonType: text("reason_type").notNull(),
    note: text("note"),
    actorUserId: text("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
  },
  (table) => [index("idx_support_usage_customer").on(table.customerId, table.createdAt)],
);

export const notifications = sqliteTable(
  "notifications",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    channel: text("channel").notNull(),
    templateKey: text("template_key").notNull(),
    eventKey: text("event_key"),
    payloadJson: text("payload_json"),
    status: text("status").notNull(),
    errorCode: text("error_code"),
    attemptCount: integer("attempt_count").notNull().default(0),
    lastAttemptAt: integer("last_attempt_at", { mode: "timestamp_ms" }),
    nextRetryAt: integer("next_retry_at", { mode: "timestamp_ms" }),
    sentAt: integer("sent_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
  },
  (table) => [
    index("idx_notifications_user").on(table.userId, table.createdAt),
    index("idx_notifications_status_retry").on(table.status, table.nextRetryAt),
    uniqueIndex("uq_notifications_event_key")
      .on(table.eventKey)
      .where(sql`event_key IS NOT NULL`),
  ],
);

export const systemSettings = sqliteTable("system_settings", {
  key: text("key").primaryKey(),
  valueJson: text("value_json").notNull(),
  isPublic: integer("is_public", { mode: "boolean" }).notNull().default(false),
  updatedByUserId: text("updated_by_user_id").references(() => users.id, { onDelete: "set null" }),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
});

export type PrivateFileScope = "project_delivery" | "ticket_attachment" | "admin_internal";

/**
 * Aşama 7: Cloudflare R2 özel (private) dosya metadata tablosu.
 * Dosya içeriği kesinlikle D1'de saklanmaz; yalnızca R2 private bucket içinde UUID anahtarıyla tutulur.
 */
export const privateFiles = sqliteTable(
  "private_files",
  {
    id: text("id").primaryKey(),
    ownerCustomerId: text("owner_customer_id").references(() => customers.id, {
      onDelete: "restrict",
    }),
    projectId: text("project_id").references(() => projects.id, { onDelete: "cascade" }),
    ticketId: text("ticket_id").references(() => supportTickets.id, { onDelete: "cascade" }),
    scope: text("scope").$type<PrivateFileScope>().notNull(),
    originalFileName: text("original_file_name").notNull(),
    r2Key: text("r2_key").notNull().unique(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    sha256Hex: text("sha256_hex").notNull(),
    uploadedByUserId: text("uploaded_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    uploadedByRole: text("uploaded_by_role").notNull(),
    deleteStatus: text("delete_status").notNull().default("active"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`),
  },
  (table) => [
    index("idx_private_files_customer").on(table.ownerCustomerId, table.createdAt),
    index("idx_private_files_ticket").on(table.ticketId, table.createdAt),
    index("idx_private_files_project").on(table.projectId, table.createdAt),
    index("idx_private_files_delete_status").on(table.deleteStatus, table.createdAt),
  ],
);

/**
 * Aşama 7 güvenlik sertleştirmesi: Çoklu Worker isolate'ları arasında kalıcı ve atomik
 * hız sınırlama (rate limiting) kovaları. Süresi dolmuş kayıtlar temizlenir.
 */
export const rateLimitBuckets = sqliteTable(
  "rate_limit_buckets",
  {
    bucketKey: text("bucket_key").primaryKey(),
    count: integer("count").notNull(),
    resetAtMs: integer("reset_at_ms").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
  },
  (table) => [index("idx_rate_limit_reset_at").on(table.resetAtMs)],
);

/**
 * Aşama 7 güvenlik sertleştirmesi: Tek kullanımlık Cloudflare Turnstile tokenlarının
 * yalnızca SHA-256 hash değerini (asla ham tokenı değil) D1/SQLite üzerinde tekil tutar.
 * Süresi dolmuş kayıtlar TTL temizliğiyle silinir.
 */
export const turnstileUsedTokens = sqliteTable(
  "turnstile_used_tokens",
  {
    tokenHash: text("token_hash").primaryKey(),
    action: text("action").notNull(),
    hostname: text("hostname"),
    expiresAtMs: integer("expires_at_ms").notNull(),
    createdAtMs: integer("created_at_ms").notNull(),
  },
  (table) => [index("idx_turnstile_used_expires").on(table.expiresAtMs)],
);
