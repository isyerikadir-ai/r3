import { useState } from "react";
import { CheckCircle2, Globe, Headphones, Layout, Settings, ShoppingBag, XCircle } from "lucide-react";
import {
  Form,
  Link,
  redirect,
  useActionData,
  useLoaderData,
  useNavigation,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
} from "react-router";
import { PublicLayout } from "~/components/layout";
import { Alert, Badge, Button, Card, CardBody, Modal } from "~/components/ui";
import { SITE_CONFIG } from "~/data/siteConfig";
import { formatCurrencyTry } from "~/lib/format";
import { buildPageMeta } from "~/lib/seo";
import { getAuthenticatedContext } from "~/server/auth/session";
import { getLocalDatabase } from "~/server/db/client";
import { createPokOrderForCustomer } from "~/server/repositories/orderRepository";
import {
  listServiceCategories,
  listServiceProductsWithDetails,
} from "~/server/repositories/packageRepository";
import { assertSameOrigin } from "~/server/services/security";
import { sanitizeShopierCheckoutUrl } from "~/server/services/shopier";

export function meta() {
  return buildPageMeta({
    title: "Paketler",
    description:
      "POK.COM.TR paketleri: Web Tasarım Paketleri, Kurulum ve Yapılandırma Hizmetleri, Aylık 120 Dakika Teknik Destek ve Ek Destek Hizmetleri.",
    path: "/paketler",
  });
}

export async function loader({ request }: LoaderFunctionArgs) {
  const { db } = getLocalDatabase();
  const url = new URL(request.url);
  const preselectedSlug = url.searchParams.get("secim");

  const [categories, products, authCtx] = await Promise.all([
    listServiceCategories(db),
    listServiceProductsWithDetails(db),
    getAuthenticatedContext(request),
  ]);

  const activeDbProducts = products
    .filter((p) => p.isActive && p.catalogStatus !== "draft")
    .map((p) => ({
      id: p.id,
      slug: p.slug,
      name: p.name,
      description: p.description,
      detailedDescription: p.detailedDescription,
      categorySlug: p.category?.slug ?? "web_design",
      categoryName: p.category?.name ?? "Hizmet",
      priceKurus: p.priceKurus,
      discountedPriceKurus: p.discountedPriceKurus,
      currency: p.currency,
      vatDisplayMode: p.vatDisplayMode,
      pageLimit: p.pageLimit,
      revisionLimit: p.revisionLimit,
      supportMinutes: p.supportMinutes,
      extraMinutesAmount: p.extraMinutesAmount,
      iconName: p.iconName,
      isFeatured: p.isFeatured,
      catalogStatus: p.catalogStatus,
      hasCheckoutUrl: Boolean(
        sanitizeShopierCheckoutUrl(p.shopierCheckoutUrl) && p.shopierProductRef?.trim(),
      ),
      includedFeatures: p.includedFeatures,
      excludedFeatures: p.excludedFeatures,
    }));

  const activeCategories = categories.filter(
    (c) => c.isActive && activeDbProducts.some((p) => p.categorySlug === c.slug),
  );

  return {
    categories: activeCategories,
    dbProducts: activeDbProducts,
    orderKeys: Object.fromEntries(activeDbProducts.map((product) => [product.id, crypto.randomUUID()])),
    preselectedSlug,
    isAuthenticated: Boolean(authCtx),
  };
}

export async function action({ request }: ActionFunctionArgs) {
  if (!assertSameOrigin(request)) {
    return { error: "Güvenlik doğrulaması başarısız (Origin hatası)." };
  }
  const formData = await request.formData();
  const productId = String(formData.get("productId") || "").trim();
  const idempotencyKey = String(formData.get("idempotencyKey") || "").trim();
  const slug = String(formData.get("slug") || "").trim();

  const authCtx = await getAuthenticatedContext(request);
  if (!authCtx) {
    const targetAfterLogin = slug ? `/paketler?secim=${encodeURIComponent(slug)}` : "/paketler";
    return redirect(`/giris?redirectTo=${encodeURIComponent(targetAfterLogin)}`);
  }

  if (authCtx.user.accountStatus !== "active" || !authCtx.customer) {
    return {
      error: "Sipariş oluşturmak için e-posta adresinizin doğrulanmış ve hesabınızın aktif olması gerekir.",
    };
  }
  if (!/^[A-Za-z0-9._:-]{16,128}$/.test(idempotencyKey)) {
    return {
      error: "Sipariş isteği anahtarı geçersiz. Sayfayı yenileyip tekrar deneyin.",
    };
  }

  const { adapter, db } = getLocalDatabase();
  try {
    const created = await createPokOrderForCustomer(db, adapter, {
      customerId: authCtx.customer.id,
      customerCode: authCtx.customer.customerCode,
      customerEmail: authCtx.user.email,
      productId,
      idempotencyKey,
      request,
    });
    return redirect(`/panel/siparisler/${created.orderId}`);
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : "Sipariş başlatılırken bir hata oluştu.",
    };
  }
}

function renderPackageIcon(iconName: string | null) {
  switch (iconName) {
    case "Layout":
      return <Layout className="w-5 h-5 text-[var(--color-primary)]" aria-hidden="true" />;
    case "Settings":
      return <Settings className="w-5 h-5 text-[var(--color-primary)]" aria-hidden="true" />;
    case "Headphones":
      return <Headphones className="w-5 h-5 text-[var(--color-primary)]" aria-hidden="true" />;
    default:
      return <Globe className="w-5 h-5 text-[var(--color-primary)]" aria-hidden="true" />;
  }
}

export default function PaketlerPage() {
  const {
    categories = [],
    dbProducts = [],
    orderKeys = {},
    preselectedSlug = null,
    isAuthenticated = false,
  } = useLoaderData<typeof loader>();
  const actionData = useActionData<{ error?: string }>();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";

  const [activeCategory, setActiveCategory] = useState<string>("all");
  const [detailPkg, setDetailPkg] = useState<(typeof dbProducts)[number] | null>(null);

  const visibleProducts =
    activeCategory === "all"
      ? dbProducts
      : dbProducts.filter((p) => p.categorySlug === activeCategory);

  const preselectedDbProduct = preselectedSlug
    ? dbProducts.find((p) => p.slug === preselectedSlug)
    : null;

  return (
    <PublicLayout>
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-10">
        <div className="space-y-4 max-w-3xl">
          <Badge variant="brand">Hizmet Paketleri</Badge>
          <h1 className="text-3xl sm:text-4xl font-extrabold">
            Kategorilere ayrılmış, kapsamı net POK paketleri
          </h1>
          <p className="text-[var(--color-text-muted)] text-base leading-relaxed">
            Her pakette dahil olan ve hariç tutulan işlemler açıkça belirtilmiştir. Alan adı, hosting ve
            kurumsal e-posta abonelikleri müşterinin kendi mülkiyetinde kalır; POK tasarım, kurulum ve
            teknik destek hizmetlerini sunar.
          </p>
        </div>

        {actionData?.error && (
          <Alert variant="danger" title="Sipariş Başlatılamadı">
            {actionData.error}
          </Alert>
        )}

        {preselectedDbProduct && (
          <Alert variant="info" title="Seçtiğiniz Paket Hazır">
            <strong>{preselectedDbProduct.name}</strong> seçiminiz korundu.
          </Alert>
        )}

        <Alert variant="info" title="Shopier & Fiyat Yapılandırma Durumu">
          {SITE_CONFIG.shopier.statusLabel} Fiyatı veya Shopier bağlantısı henüz yönetici panelinden
          tanımlanmamış paketler için sahte ödeme başlatılmaz.
        </Alert>

        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Paket kategorileri">
          <button
            type="button"
            role="tab"
            aria-selected={activeCategory === "all"}
            onClick={() => setActiveCategory("all")}
            className={`px-4 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
              activeCategory === "all"
                ? "bg-[var(--color-primary)] text-[var(--color-primary-foreground)] border-[var(--color-primary)]"
                : "bg-[var(--color-surface)] text-[var(--color-text-muted)] border-[var(--color-border)] hover:text-[var(--color-text)]"
            }`}
          >
            Tüm Kategoriler ({dbProducts.length})
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={activeCategory === cat.slug}
              onClick={() => setActiveCategory(cat.slug)}
              className={`px-4 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                activeCategory === cat.slug
                  ? "bg-[var(--color-primary)] text-[var(--color-primary-foreground)] border-[var(--color-primary)]"
                  : "bg-[var(--color-surface)] text-[var(--color-text-muted)] border-[var(--color-border)] hover:text-[var(--color-text)]"
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>

        <div className="space-y-5">
          <div className="border-b border-[var(--color-border)] pb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xl sm:text-2xl font-bold flex items-center gap-2">
                <ShoppingBag className="w-5 h-5 text-[var(--color-primary)]" />
                <span>POK Hizmet Paketleri</span>
              </h2>
              <p className="text-xs sm:text-sm text-[var(--color-text-muted)] mt-1">
                Merkezi hizmet kataloğundan yayınlanan güncel paketler ve kapsam tanımları.
              </p>
            </div>
            <Badge variant="brand">{visibleProducts.length} Paket</Badge>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {visibleProducts.map((pkg) => {
              const hasPrice = pkg.priceKurus !== null && pkg.priceKurus > 0;
              const canCheckout = hasPrice && pkg.hasCheckoutUrl;
              const isPreselected = preselectedSlug === pkg.slug;
              return (
                <Card
                  key={pkg.id}
                  className={`flex flex-col justify-between ${
                    isPreselected || pkg.isFeatured ? "border-[var(--color-primary)]" : ""
                  }`}
                >
                  <CardBody className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {renderPackageIcon(pkg.iconName)}
                        <Badge variant={pkg.isFeatured ? "brand" : "neutral"}>{pkg.categoryName}</Badge>
                      </div>
                      <div className="flex items-center gap-2">
                        {pkg.isFeatured && <Badge variant="brand">Öne Çıkan</Badge>}
                        {pkg.supportMinutes ? (
                          <span className="text-xs text-[var(--color-text-muted)]">
                            {pkg.supportMinutes} dk / ay
                          </span>
                        ) : pkg.revisionLimit !== null ? (
                          <span className="text-xs text-[var(--color-text-muted)]">
                            {pkg.revisionLimit} Revizyon
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div>
                      <h3 className="text-xl font-bold">{pkg.name}</h3>
                      <p className="text-xs sm:text-sm text-[var(--color-text-muted)] mt-1.5 leading-relaxed">
                        {pkg.description}
                      </p>
                    </div>

                    <div className="py-3 px-4 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-elevated)]">
                      <div className="text-xs text-[var(--color-text-muted)]">Fiyat</div>
                      {hasPrice ? (
                        <div className="flex items-baseline gap-2 mt-0.5">
                          {pkg.discountedPriceKurus !== null && pkg.discountedPriceKurus > 0 ? (
                            <>
                              <span className="text-lg font-bold text-[var(--color-primary)]">
                                {formatCurrencyTry(pkg.discountedPriceKurus)}
                              </span>
                              <span className="text-xs line-through text-[var(--color-text-muted)]">
                                {formatCurrencyTry(pkg.priceKurus)}
                              </span>
                            </>
                          ) : (
                            <span className="text-lg font-bold text-[var(--color-primary)]">
                              {formatCurrencyTry(pkg.priceKurus)}
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="text-sm font-semibold text-amber-300 mt-0.5">
                          Fiyatlandırma hazırlanıyor
                        </div>
                      )}
                      <div className="text-[11px] text-[var(--color-text-muted)] mt-0.5">
                        {hasPrice
                          ? pkg.vatDisplayMode === "included"
                            ? "KDV Dahil"
                            : "KDV Durumu Belirtilecek"
                          : "Fiyat ve Shopier bağlantısı yönetici panelinden tanımlanacaktır."}
                      </div>
                    </div>

                    {(pkg.includedFeatures.length > 0 || pkg.excludedFeatures.length > 0) && (
                      <div className="grid sm:grid-cols-2 gap-4 pt-1">
                        {pkg.includedFeatures.length > 0 && (
                          <div className="space-y-1.5">
                            <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-primary)]">
                              Hizmet Kapsamı
                            </h4>
                            <ul className="space-y-1 text-xs">
                              {pkg.includedFeatures.map((feat) => (
                                <li key={feat} className="flex items-start gap-1.5">
                                  <CheckCircle2 className="w-3.5 h-3.5 text-[var(--color-primary)] shrink-0 mt-0.5" />
                                  <span>{feat}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {pkg.excludedFeatures.length > 0 && (
                          <div className="space-y-1.5">
                            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#F87171]">
                              Kapsam Dışı İşler
                            </h4>
                            <ul className="space-y-1 text-xs text-[var(--color-text-muted)]">
                              {pkg.excludedFeatures.map((feat) => (
                                <li key={feat} className="flex items-start gap-1.5">
                                  <XCircle className="w-3.5 h-3.5 text-[#F87171] shrink-0 mt-0.5" />
                                  <span>{feat}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}
                  </CardBody>

                  <div className="p-5 pt-0 flex flex-col sm:flex-row gap-2">
                    {canCheckout ? (
                      <Form method="post" className="flex-1">
                        <input type="hidden" name="productId" value={pkg.id} />
                        <input type="hidden" name="slug" value={pkg.slug} />
                        <input type="hidden" name="idempotencyKey" value={orderKeys[pkg.id]} />
                        <Button type="submit" variant="primary" className="w-full" loading={isSubmitting}>
                          {isAuthenticated
                            ? "Sipariş Oluştur ve Shopier ile Öde"
                            : "Giriş Yap ve Satın Al"}
                        </Button>
                      </Form>
                    ) : (
                      <Link
                        to="/iletisim"
                        className="flex-1 inline-flex items-center justify-center px-4 py-2.5 rounded-lg border border-[var(--color-border)] text-xs font-semibold text-[var(--color-text)] hover:border-[var(--color-primary)] transition-colors"
                      >
                        {hasPrice ? "Shopier Bağlantısı Bekleniyor · İletişim" : "Fiyatlandırma Hazırlanıyor · Bilgi Al"}
                      </Link>
                    )}
                    {pkg.detailedDescription && (
                      <Button variant="ghost" onClick={() => setDetailPkg(pkg)}>
                        Kapsam Detayı
                      </Button>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        </div>

        <Modal
          open={Boolean(detailPkg)}
          onClose={() => setDetailPkg(null)}
          title={detailPkg?.name ?? ""}
          description={detailPkg?.categoryName ?? "Paket Detayı"}
          footer={
            <Button variant="ghost" onClick={() => setDetailPkg(null)}>
              Kapat
            </Button>
          }
        >
          {detailPkg && (
            <div className="space-y-3 text-sm text-[var(--color-text-muted)] leading-relaxed">
              <p>{detailPkg.detailedDescription || detailPkg.description}</p>
              <p className="text-xs">
                Alan adı, hosting ve kurumsal e-posta hesapları müşterinin kendi adına satın alınır ve
                mülkiyeti müşteride kalır.
              </p>
            </div>
          )}
        </Modal>
      </section>
    </PublicLayout>
  );
}
