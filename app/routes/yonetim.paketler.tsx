import { useState } from "react";
import { Form, useActionData, useLoaderData, useNavigation, type ActionFunctionArgs, type LoaderFunctionArgs } from "react-router";
import { Alert, Badge, Button, Card, CardBody, CardHeader, Checkbox, EmptyState, Input, Modal, Select, Table, Textarea } from "~/components/ui";
import { formatCurrencyTry, formatDateTimeIstanbul } from "~/lib/format";
import { buildPageMeta } from "~/lib/seo";
import { requirePermission } from "~/server/auth/session";
import { getLocalDatabase } from "~/server/db/client";
import {
  createServiceProduct,
  listServiceCategories,
  listServiceProductsWithDetails,
  updateServiceProduct,
} from "~/server/repositories/packageRepository";
import { parseDecimalMoneyToKurus, sanitizeShopierCheckoutUrl } from "~/server/services/shopier";
import { assertSameOrigin } from "~/server/services/security";

export function meta() {
  return buildPageMeta({
    title: "Yönetim · Hizmet ve Paket Yönetimi",
    description: "Hizmet kategorileri, paket fiyatları ve özellik yönetimi.",
    path: "/yonetim/destek-paketleri",
    noIndex: true,
  });
}

export async function loader({ request }: LoaderFunctionArgs) {
  await requirePermission(request, "manage_package_prices");
  const { db } = getLocalDatabase();
  const [categories, products] = await Promise.all([
    listServiceCategories(db),
    listServiceProductsWithDetails(db),
  ]);
  return { categories, products };
}

function parseOptionalInt(val: FormDataEntryValue | null): number | null {
  const s = String(val ?? "").trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

function parsePriceKurus(val: FormDataEntryValue | null): number | null {
  const s = String(val ?? "").trim();
  if (!s) return null;
  return parseDecimalMoneyToKurus(s);
}

export async function action({ request }: ActionFunctionArgs) {
  if (!assertSameOrigin(request)) return { error: "Origin doğrulaması başarısız." };
  const actor = await requirePermission(request, "manage_package_prices");
  const formData = await request.formData();
  const intent = String(formData.get("intent") || "");
  const { db } = getLocalDatabase();

  const rawPrice = String(formData.get("priceTl") ?? "").trim();
  const parsedPrice = parsePriceKurus(rawPrice);
  if (rawPrice && parsedPrice === null) {
    return { error: "Fiyat alanı geçerli bir TL tutarı olmalıdır (örn: 9500 veya 9500.50)." };
  }

  const rawCheckoutUrl = String(formData.get("shopierCheckoutUrl") ?? "").trim();
  const validCheckoutUrl = rawCheckoutUrl ? sanitizeShopierCheckoutUrl(rawCheckoutUrl) : null;
  if (rawCheckoutUrl && !validCheckoutUrl) {
    return { error: "Shopier ürün bağlantısı geçerli bir https:// URL'si olmalıdır." };
  }

  const input = {
    categoryId: String(formData.get("categoryId") || ""),
    slug: String(formData.get("slug") || ""),
    name: String(formData.get("name") || ""),
    description: String(formData.get("description") || ""),
    priceKurus: parsedPrice,
    currency: String(formData.get("currency") || "TRY"),
    vatDisplayMode: String(formData.get("vatDisplayMode") || "excluded_note"),
    revisionLimit: parseOptionalInt(formData.get("revisionLimit")),
    pageLimit: parseOptionalInt(formData.get("pageLimit")),
    supportMinutes: parseOptionalInt(formData.get("supportMinutes")),
    extraMinutesAmount: parseOptionalInt(formData.get("extraMinutesAmount")),
    isActive: formData.get("isActive") === "on",
    shopierProductRef: String(formData.get("shopierProductRef") || ""),
    shopierCheckoutUrl: validCheckoutUrl,
    includedFeatures: String(formData.get("includedFeatures") || "").split("\n"),
    excludedFeatures: String(formData.get("excludedFeatures") || "").split("\n"),
  };

  if (!input.categoryId || input.slug.trim().length < 2 || input.name.trim().length < 2) {
    return { error: "Kategori, slug ve paket adı zorunludur." };
  }

  try {
    if (intent === "create") {
      await createServiceProduct(db, input, {
        userId: actor.user.id,
        role: actor.user.role,
        request,
      });
      return { ok: "Yeni hizmet paketi oluşturuldu." };
    }
    if (intent === "update") {
      const productId = String(formData.get("productId") || "");
      await updateServiceProduct(db, productId, input, {
        userId: actor.user.id,
        role: actor.user.role,
        request,
      });
      return { ok: "Paket bilgileri güncellendi (geçmiş sipariş snapshotları korunur)." };
    }
    return { error: "Geçersiz işlem." };
  } catch (err) {
    if (err instanceof Response) throw err;
    return { error: err instanceof Error ? err.message : "Paket kaydedilemedi." };
  }
}

export default function YonetimPaketlerPage() {
  const { categories, products } = useLoaderData<typeof loader>();
  const actionData = useActionData<{ ok?: string; error?: string }>();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";
  const [editing, setEditing] = useState<(typeof products)[number] | null>(null);

  return (
    <div className="space-y-6">
      {actionData?.ok && <Alert variant="success" title="Kaydedildi">{actionData.ok}</Alert>}
      {actionData?.error && <Alert variant="danger" title="Hata">{actionData.error}</Alert>}

      <Alert variant="info" title="Fiyat ve Snapshot Kuralı">
        Fiyat değişikliği yalnızca yeni siparişleri etkiler; geçmiş siparişler satın alma anındaki{" "}
        <code>service_product_snapshots</code> kaydını korur.
      </Alert>

      <Card>
        <CardHeader title="Yeni Hizmet / Paket Oluştur" />
        <CardBody>
          <Form method="post" className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <input type="hidden" name="intent" value="create" />
            <Select
              id="np-cat"
              name="categoryId"
              label="Hizmet Kategorisi"
              options={categories.map((c) => ({ value: c.id, label: c.name }))}
            />
            <Input id="np-name" name="name" label="Paket Adı" required placeholder="Örn: Kurumsal Web Paketi" />
            <Input id="np-slug" name="slug" label="Slug (Benzersiz)" required placeholder="kurumsal-web-paketi" />
            <Input id="np-price" name="priceTl" label="Fiyat (TL, boş bırakılabilir)" placeholder="Örn: 4500" />
            <Select
              id="np-vat"
              name="vatDisplayMode"
              label="KDV Gösterimi"
              options={[
                { value: "excluded_note", label: "KDV Hariç / Belirtilecek" },
                { value: "included", label: "KDV Dahil" },
              ]}
            />
            <Input id="np-shopier" name="shopierProductRef" label="Shopier Ürün ID" placeholder="Örn: 12345678" />
            <Input
              id="np-shopier-url"
              name="shopierCheckoutUrl"
              label="Shopier Ödeme / Ürün URL'si (https://)"
              placeholder="https://www.shopier.com/..."
            />
            <Input id="np-rev" name="revisionLimit" type="number" label="Revizyon Sayısı" />
            <Input id="np-page" name="pageLimit" type="number" label="Sayfa Limiti" />
            <Input id="np-min" name="supportMinutes" type="number" label="Aylık Destek Dakikası" />
            <Input id="np-extra" name="extraMinutesAmount" type="number" label="Ek Hizmet Dakikası" />
            <div className="sm:col-span-2 lg:col-span-3">
              <Textarea id="np-desc" name="description" label="Açıklama" required placeholder="Paket kapsam özeti" />
            </div>
            <Textarea id="np-inc" name="includedFeatures" label="Dahil Edilenler (Satır satır)" />
            <Textarea id="np-exc" name="excludedFeatures" label="Hariç Tutulanlar (Satır satır)" />
            <div className="flex flex-col justify-between gap-3">
              <Checkbox id="np-act" name="isActive" defaultChecked label="Paket yayında (Aktif)" />
              <Button type="submit" loading={isSubmitting}>
                Paketi Oluştur
              </Button>
            </div>
          </Form>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title={`Kayıtlı Hizmet Paketleri (${products.length})`} />
        <CardBody>
          <Table
            rowKey={(r) => r.id}
            data={products}
            emptyFallback={<EmptyState title="Henüz veritabanında paket yok" description="Yukarıdaki formdan paket ekleyebilirsiniz." />}
            columns={[
              { key: "name", header: "Paket", render: (r) => <span className="font-semibold">{r.name}</span> },
              { key: "cat", header: "Kategori", render: (r) => r.category?.name ?? "—" },
              { key: "price", header: "Fiyat", render: (r) => formatCurrencyTry(r.priceKurus) },
              { key: "st", header: "Durum", render: (r) => <Badge variant={r.isActive ? "success" : "neutral"}>{r.isActive ? "Aktif" : "Pasif"}</Badge> },
              { key: "upd", header: "Güncelleme", render: (r) => formatDateTimeIstanbul(new Date(r.updatedAt).toISOString()) },
              {
                key: "edit",
                header: "Düzenle",
                render: (r) => (
                  <Button size="sm" variant="outline" onClick={() => setEditing(r)}>
                    Düzenle / Fiyat
                  </Button>
                ),
              },
            ]}
          />
        </CardBody>
      </Card>

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={`Paketi Güncelle: ${editing?.name ?? ""}`}
        description="Fiyat ve kapsam değişikliği onaylandığında audit log'a kaydedilir."
      >
        {editing && (
          <Form method="post" onSubmit={() => setEditing(null)} className="space-y-3">
            <input type="hidden" name="intent" value="update" />
            <input type="hidden" name="productId" value={editing.id} />
            <input type="hidden" name="categoryId" value={editing.categoryId} />
            <input type="hidden" name="slug" value={editing.slug} />
            <Input id="ed-name" name="name" label="Paket Adı" defaultValue={editing.name} required />
            <Input
              id="ed-price"
              name="priceTl"
              label="Yeni Fiyat (TL)"
              defaultValue={editing.priceKurus !== null ? String(editing.priceKurus / 100) : ""}
            />
            <Input
              id="ed-shopier"
              name="shopierProductRef"
              label="Shopier Ürün ID"
              defaultValue={editing.shopierProductRef ?? ""}
            />
            <Input
              id="ed-shopier-url"
              name="shopierCheckoutUrl"
              label="Shopier Ödeme / Ürün URL'si (https://)"
              defaultValue={editing.shopierCheckoutUrl ?? ""}
            />
            <Textarea id="ed-desc" name="description" label="Açıklama" defaultValue={editing.description} required />
            <Textarea
              id="ed-inc"
              name="includedFeatures"
              label="Dahil Edilenler"
              defaultValue={editing.includedFeatures.join("\n")}
            />
            <Textarea
              id="ed-exc"
              name="excludedFeatures"
              label="Hariç Tutulanlar"
              defaultValue={editing.excludedFeatures.join("\n")}
            />
            <Checkbox id="ed-act" name="isActive" defaultChecked={editing.isActive} label="Paket Aktif" />
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="ghost" onClick={() => setEditing(null)}>
                İptal
              </Button>
              <Button type="submit">Güncellemeyi Onayla</Button>
            </div>
          </Form>
        )}
      </Modal>
    </div>
  );
}
