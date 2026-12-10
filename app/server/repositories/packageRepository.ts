import { randomUUID } from "node:crypto";
import { asc, eq } from "drizzle-orm";
import type { AppDatabase } from "~/server/db/ports";
import {
  serviceCategories,
  serviceFeatures,
  serviceProducts,
  serviceProductSnapshots,
  type AppRoleCode,
} from "~/server/db/schema";
import { recordAuditLog } from "~/server/services/security";

export interface UpsertServiceProductInput {
  categoryId: string;
  slug: string;
  name: string;
  description: string;
  detailedDescription?: string | null;
  priceKurus: number | null;
  discountedPriceKurus?: number | null;
  currency?: string;
  vatDisplayMode: string;
  revisionLimit: number | null;
  pageLimit: number | null;
  supportMinutes: number | null;
  extraMinutesAmount: number | null;
  iconName?: string | null;
  sortOrder?: number;
  isFeatured?: boolean;
  catalogStatus?: "draft" | "pending_config" | "active";
  isActive: boolean;
  shopierProductRef?: string | null;
  shopierCheckoutUrl?: string | null;
  includedFeatures: string[];
  excludedFeatures: string[];
}

function resolveCatalogStatus(input: UpsertServiceProductInput): "draft" | "pending_config" | "active" {
  if (input.catalogStatus === "draft") return "draft";
  const hasPrice = input.priceKurus !== null && Number.isInteger(input.priceKurus) && input.priceKurus > 0;
  const hasShopier = Boolean(input.shopierProductRef?.trim()) && Boolean(input.shopierCheckoutUrl?.trim());
  if (!hasPrice || !hasShopier) return "pending_config";
  return input.catalogStatus === "active" ? "active" : "pending_config";
}

export async function listServiceCategories(db: AppDatabase) {
  return db.select().from(serviceCategories).orderBy(asc(serviceCategories.sortOrder));
}

export async function listServiceProductsWithDetails(db: AppDatabase) {
  const categories = await listServiceCategories(db);
  const products = await db
    .select()
    .from(serviceProducts)
    .orderBy(asc(serviceProducts.sortOrder), asc(serviceProducts.createdAt));
  const features = await db
    .select()
    .from(serviceFeatures)
    .orderBy(asc(serviceFeatures.sortOrder));

  const catMap = new Map(categories.map((c) => [c.id, c]));
  return products.map((p) => {
    const pFeatures = features.filter((f) => f.productId === p.id);
    return {
      ...p,
      category: catMap.get(p.categoryId) ?? null,
      includedFeatures: pFeatures.filter((f) => f.featureType === "included").map((f) => f.text),
      excludedFeatures: pFeatures.filter((f) => f.featureType === "excluded").map((f) => f.text),
    };
  });
}

async function replaceProductFeatures(
  db: AppDatabase,
  productId: string,
  included: string[],
  excluded: string[],
) {
  await db.delete(serviceFeatures).where(eq(serviceFeatures.productId, productId));
  const rows = [
    ...included
      .map((t) => t.trim())
      .filter(Boolean)
      .map((text, idx) => ({
        id: randomUUID(),
        productId,
        featureType: "included" as const,
        text,
        sortOrder: idx,
      })),
    ...excluded
      .map((t) => t.trim())
      .filter(Boolean)
      .map((text, idx) => ({
        id: randomUUID(),
        productId,
        featureType: "excluded" as const,
        text,
        sortOrder: idx,
      })),
  ];
  if (rows.length > 0) {
    await db.insert(serviceFeatures).values(rows);
  }
}

export async function createServiceProduct(
  db: AppDatabase,
  input: UpsertServiceProductInput,
  actor: { userId: string; role: AppRoleCode; request?: Request },
) {
  const productId = randomUUID();
  const now = new Date();

  const catalogStatus = resolveCatalogStatus(input);
  await db.insert(serviceProducts).values({
    id: productId,
    categoryId: input.categoryId,
    slug: input.slug.trim().toLowerCase(),
    name: input.name.trim(),
    description: input.description.trim(),
    detailedDescription: input.detailedDescription?.trim() || null,
    priceKurus: input.priceKurus,
    discountedPriceKurus: input.discountedPriceKurus ?? null,
    currency: input.currency ?? "TRY",
    vatDisplayMode: input.vatDisplayMode,
    revisionLimit: input.revisionLimit,
    pageLimit: input.pageLimit,
    supportMinutes: input.supportMinutes,
    extraMinutesAmount: input.extraMinutesAmount,
    iconName: input.iconName?.trim() || null,
    sortOrder: input.sortOrder ?? 0,
    isFeatured: input.isFeatured ?? false,
    catalogStatus,
    isActive: input.isActive,
    shopierProductRef: input.shopierProductRef?.trim() || null,
    shopierCheckoutUrl: input.shopierCheckoutUrl?.trim() || null,
    createdAt: now,
    updatedAt: now,
  });

  await replaceProductFeatures(db, productId, input.includedFeatures, input.excludedFeatures);

  await recordAuditLog(db, {
    actorUserId: actor.userId,
    actorRole: actor.role,
    action: "SERVICE_PRODUCT_CREATED",
    targetType: "service_product",
    targetId: productId,
    description: `Paket oluşturuldu: ${input.name.trim()}`,
    details: { slug: input.slug, priceKurus: input.priceKurus },
    request: actor.request,
  });

  return productId;
}

export async function updateServiceProduct(
  db: AppDatabase,
  productId: string,
  input: UpsertServiceProductInput,
  actor: { userId: string; role: AppRoleCode; request?: Request },
) {
  const [prev] = await db
    .select()
    .from(serviceProducts)
    .where(eq(serviceProducts.id, productId))
    .limit(1);
  if (!prev) throw new Error("Paket bulunamadı.");

  const catalogStatus = resolveCatalogStatus(input);
  await db
    .update(serviceProducts)
    .set({
      categoryId: input.categoryId,
      slug: input.slug.trim().toLowerCase(),
      name: input.name.trim(),
      description: input.description.trim(),
      detailedDescription: input.detailedDescription?.trim() || null,
      priceKurus: input.priceKurus,
      discountedPriceKurus: input.discountedPriceKurus ?? null,
      currency: input.currency ?? "TRY",
      vatDisplayMode: input.vatDisplayMode,
      revisionLimit: input.revisionLimit,
      pageLimit: input.pageLimit,
      supportMinutes: input.supportMinutes,
      extraMinutesAmount: input.extraMinutesAmount,
      iconName: input.iconName?.trim() || null,
      sortOrder: input.sortOrder ?? prev.sortOrder,
      isFeatured: input.isFeatured ?? prev.isFeatured,
      catalogStatus,
      isActive: input.isActive,
      shopierProductRef: input.shopierProductRef?.trim() || null,
      shopierCheckoutUrl: input.shopierCheckoutUrl?.trim() || null,
      updatedAt: new Date(),
    })
    .where(eq(serviceProducts.id, productId));

  await replaceProductFeatures(db, productId, input.includedFeatures, input.excludedFeatures);

  await recordAuditLog(db, {
    actorUserId: actor.userId,
    actorRole: actor.role,
    action:
      prev.priceKurus !== input.priceKurus
        ? "PACKAGE_PRICE_UPDATED"
        : "SERVICE_PRODUCT_UPDATED",
    targetType: "service_product",
    targetId: productId,
    description: `Paket güncellendi: ${input.name.trim()}`,
    details: {
      previousPriceKurus: prev.priceKurus,
      newPriceKurus: input.priceKurus,
      isActive: input.isActive,
    },
    request: actor.request,
  });
}

/**
 * Satın alma anında ürün fiyat ve kapsamının değişmez anlık kopyasını (snapshot) üretir.
 * Sonradan paket fiyatı değiştiğinde geçmiş sipariş snapshotları etkilenmez.
 */
export async function createProductSnapshot(
  db: AppDatabase,
  params: { productId: string; orderId?: string | null },
) {
  const [product] = await db
    .select()
    .from(serviceProducts)
    .where(eq(serviceProducts.id, params.productId))
    .limit(1);
  if (!product) throw new Error("Snapshot için ürün bulunamadı.");

  const features = await db
    .select()
    .from(serviceFeatures)
    .where(eq(serviceFeatures.productId, product.id));

  const snapshotId = randomUUID();
  await db.insert(serviceProductSnapshots).values({
    id: snapshotId,
    productId: product.id,
    orderId: params.orderId ?? null,
    name: product.name,
    description: product.description,
    priceKurus: product.priceKurus,
    currency: product.currency,
    vatDisplayMode: product.vatDisplayMode,
    scopeJson: JSON.stringify({
      revisionLimit: product.revisionLimit,
      pageLimit: product.pageLimit,
      supportMinutes: product.supportMinutes,
      extraMinutesAmount: product.extraMinutesAmount,
      included: features.filter((f) => f.featureType === "included").map((f) => f.text),
      excluded: features.filter((f) => f.featureType === "excluded").map((f) => f.text),
    }),
  });

  return snapshotId;
}
