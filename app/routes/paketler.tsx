import { useState } from "react";
import { CheckCircle2, ShoppingBag, XCircle } from "lucide-react";
import {
  Form,
  redirect,
  useActionData,
  useLoaderData,
  useNavigation,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
} from "react-router";
import { PublicLayout } from "~/components/layout";
import { Alert, Badge, Button, Card, CardBody, Modal, useToast } from "~/components/ui";
import {
  MOCK_PACKAGES,
  PACKAGE_CATEGORIES,
  type MockServicePackage,
  type PackageCategoryKey,
} from "~/data/mock/pokData";
import { SITE_CONFIG } from "~/data/siteConfig";
import { formatCurrencyTry } from "~/lib/format";
import { buildPageMeta } from "~/lib/seo";
import { getAuthenticatedContext } from "~/server/auth/session";
import { getLocalDatabase } from "~/server/db/client";
import { createPokOrderForCustomer } from "~/server/repositories/orderRepository";
import { listServiceProductsWithDetails } from "~/server/repositories/packageRepository";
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

  const [products, authCtx] = await Promise.all([
    listServiceProductsWithDetails(db),
    getAuthenticatedContext(request),
  ]);

  const activeDbProducts = products
    .filter((p) => p.isActive)
    .map((p) => ({
      id: p.id,
      slug: p.slug,
      name: p.name,
      description: p.description,
      categorySlug: p.category?.slug ?? "web_design",
      categoryName: p.category?.name ?? "Hizmet",
      priceKurus: p.priceKurus,
      currency: p.currency,
      vatDisplayMode: p.vatDisplayMode,
      pageLimit: p.pageLimit,
      revisionLimit: p.revisionLimit,
      supportMinutes: p.supportMinutes,
      extraMinutesAmount: p.extraMinutesAmount,
      hasCheckoutUrl: Boolean(
        sanitizeShopierCheckoutUrl(p.shopierCheckoutUrl) && p.shopierProductRef?.trim(),
      ),
      includedFeatures: p.includedFeatures,
      excludedFeatures: p.excludedFeatures,
    }));

  return {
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

export default function PaketlerPage() {
  const { dbProducts, orderKeys, preselectedSlug, isAuthenticated } = useLoaderData<typeof loader>();
  const actionData = useActionData<{ error?: string }>();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";

  const [activeCategory, setActiveCategory] = useState<"all" | PackageCategoryKey>("all");
  const [selectedPkg, setSelectedPkg] = useState<MockServicePackage | null>(null);
  const [unconfiguredDbPkg, setUnconfiguredDbPkg] = useState<(typeof dbProducts)[number] | null>(
    null,
  );
  const { pushToast } = useToast();

  const visibleCategories =
    activeCategory === "all"
      ? PACKAGE_CATEGORIES
      : PACKAGE_CATEGORIES.filter((c) => c.key === activeCategory);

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
            Her pakette dahil olan ve hariç tutulan işlemler açıkça belirtilmiştir. Satın alma
            öncesinde müşteri hesabınızda oturum açılır, benzersiz POK sipariş numarası üretilir ve
            Shopier ödeme sayfasına yönlendirilirsiniz.
          </p>
        </div>

        {actionData?.error && (
          <Alert variant="danger" title="Sipariş Başlatılamadı">
            {actionData.error}
          </Alert>
        )}

        {preselectedDbProduct && (
          <Alert variant="info" title="Seçtiğiniz Paket Hazır">
            <strong>{preselectedDbProduct.name}</strong> seçiminiz korundu. Aşağıdaki{" "}
            {isAuthenticated ? "Satın Al" : "Giriş Yap ve Satın Al"} düğmesiyle devam edebilirsiniz.
          </Alert>
        )}

        {dbProducts.length > 0 && (
          <div className="space-y-5">
            <div className="border-b border-[var(--color-border)] pb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-xl sm:text-2xl font-bold flex items-center gap-2">
                  <ShoppingBag className="w-5 h-5 text-[var(--color-primary)]" />
                  <span>Güncel Satışa Açık Hizmet Paketleri</span>
                </h2>
                <p className="text-xs sm:text-sm text-[var(--color-text-muted)] mt-1">
                  Yönetici panelinden tanımlanmış güncel fiyat ve Shopier ödeme bağlantılı paketler.
                </p>
              </div>
              <Badge variant="brand">{dbProducts.length} Paket</Badge>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {dbProducts.map((pkg) => {
                const canCheckout =
                  pkg.priceKurus !== null && pkg.priceKurus > 0 && pkg.hasCheckoutUrl;
                const isPreselected = preselectedSlug === pkg.slug;
                return (
                  <Card
                    key={pkg.id}
                    className={`flex flex-col justify-between ${
                      isPreselected ? "border-[var(--color-primary)]" : ""
                    }`}
                  >
                    <CardBody className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Badge variant="brand">{pkg.categoryName}</Badge>
                        {pkg.revisionLimit !== null && (
                          <span className="text-xs text-[var(--color-text-muted)]">
                            {pkg.revisionLimit} Revizyon
                          </span>
                        )}
                      </div>

                      <div>
                        <h3 className="text-xl font-bold">{pkg.name}</h3>
                        <p className="text-xs sm:text-sm text-[var(--color-text-muted)] mt-1.5 leading-relaxed">
                          {pkg.description}
                        </p>
                      </div>

                      <div className="py-3 px-4 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-elevated)]">
                        <div className="text-xs text-[var(--color-text-muted)]">Fiyat</div>
                        <div className="text-lg font-bold text-[var(--color-primary)] mt-0.5">
                          {formatCurrencyTry(pkg.priceKurus)}
                        </div>
                        <div className="text-[11px] text-[var(--color-text-muted)] mt-0.5">
                          {pkg.vatDisplayMode === "included" ? "KDV Dahil" : "KDV Durumu Belirtilecek"}
                          {pkg.supportMinutes ? ` · ${pkg.supportMinutes} dk aylık destek (otomatik yenilemesiz)` : ""}
                        </div>
                      </div>

                      {(pkg.includedFeatures.length > 0 || pkg.excludedFeatures.length > 0) && (
                        <div className="grid sm:grid-cols-2 gap-4 pt-1">
                          {pkg.includedFeatures.length > 0 && (
                            <div className="space-y-1.5">
                              <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-primary)]">
                                Dahil Olanlar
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
                                Hariç Tutulanlar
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

                    <div className="p-5 pt-0">
                      {canCheckout ? (
                        <Form method="post">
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
                        <Button
                          variant="outline"
                          className="w-full"
                          onClick={() => setUnconfiguredDbPkg(pkg)}
                        >
                          Shopier Bağlantısı Yapılandırılmadı
                        </Button>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          </div>
        )}

        <Alert variant="info" title="Shopier & Fiyat Yapılandırma Durumu">
          {SITE_CONFIG.shopier.statusLabel} Fiyatı veya Shopier bağlantısı henüz yönetici panelinden
          eklenmemiş paketler için sahte ödeme başlatılmaz.
        </Alert>

        {/* Kategori Filtre Butonları */}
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
            Tüm Kategoriler
          </button>
          {PACKAGE_CATEGORIES.map((cat) => (
            <button
              key={cat.key}
              type="button"
              role="tab"
              aria-selected={activeCategory === cat.key}
              onClick={() => setActiveCategory(cat.key)}
              className={`px-4 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                activeCategory === cat.key
                  ? "bg-[var(--color-primary)] text-[var(--color-primary-foreground)] border-[var(--color-primary)]"
                  : "bg-[var(--color-surface)] text-[var(--color-text-muted)] border-[var(--color-border)] hover:text-[var(--color-text)]"
              }`}
            >
              {cat.title}
            </button>
          ))}
        </div>

        {/* Kategorize Hizmet Şablonları */}
        <div className="space-y-12">
          {visibleCategories.map((cat) => {
            const packages = MOCK_PACKAGES.filter((p) => p.category === cat.key);
            return (
              <div key={cat.key} className="space-y-5">
                <div className="border-b border-[var(--color-border)] pb-3">
                  <h2 className="text-xl sm:text-2xl font-bold">{cat.title}</h2>
                  <p className="text-xs sm:text-sm text-[var(--color-text-muted)] mt-1">{cat.subtitle}</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {packages.map((pkg) => (
                    <Card
                      key={pkg.slug}
                      className={`flex flex-col justify-between ${
                        pkg.highlighted ? "border-[var(--color-primary)]" : ""
                      }`}
                    >
                      <CardBody className="space-y-5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Badge variant={pkg.highlighted ? "brand" : "neutral"}>{pkg.pageLimitLabel}</Badge>
                          <span className="text-[11px] text-[var(--color-text-muted)]">
                            {pkg.revisionLimitLabel}
                          </span>
                        </div>

                        <div>
                          <h3 className="text-xl font-bold">{pkg.name}</h3>
                          <p className="text-xs sm:text-sm text-[var(--color-text-muted)] mt-1.5 leading-relaxed">
                            {pkg.summary}
                          </p>
                        </div>

                        <div className="py-3 px-4 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-elevated)]">
                          <div className="text-xs text-[var(--color-text-muted)]">Fiyat</div>
                          <div className="text-sm font-bold text-[var(--color-primary)] mt-0.5">
                            {formatCurrencyTry(pkg.priceKurus)}
                          </div>
                          <div className="text-[11px] text-[var(--color-text-muted)] mt-0.5">
                            {pkg.billingLabel}
                          </div>
                        </div>

                        <div className="grid sm:grid-cols-2 gap-4 pt-1">
                          <div className="space-y-2">
                            <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-primary)]">
                              Dahil Olan İşlemler
                            </h4>
                            <ul className="space-y-1.5 text-xs text-[var(--color-text)]">
                              {pkg.included.map((item) => (
                                <li key={item} className="flex items-start gap-1.5">
                                  <CheckCircle2
                                    className="w-3.5 h-3.5 text-[var(--color-primary)] shrink-0 mt-0.5"
                                    aria-hidden="true"
                                  />
                                  <span>{item}</span>
                                </li>
                              ))}
                            </ul>
                          </div>

                          <div className="space-y-2">
                            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#F87171]">
                              Hariç Tutulan İşlemler
                            </h4>
                            <ul className="space-y-1.5 text-xs text-[var(--color-text-muted)]">
                              {pkg.excluded.map((item) => (
                                <li key={item} className="flex items-start gap-1.5">
                                  <XCircle
                                    className="w-3.5 h-3.5 text-[#F87171] shrink-0 mt-0.5"
                                    aria-hidden="true"
                                  />
                                  <span>{item}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      </CardBody>

                      <div className="p-5 pt-0">
                        <Button
                          variant={pkg.highlighted ? "primary" : "outline"}
                          className="w-full"
                          onClick={() => setSelectedPkg(pkg)}
                        >
                          {pkg.shopierProductUrl ? "Shopier ile Satın Al" : "Satın Al (Shopier Yapılandırma)"}
                        </Button>
                      </div>
                    </Card>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        <Modal
          open={Boolean(selectedPkg) || Boolean(unconfiguredDbPkg)}
          onClose={() => {
            setSelectedPkg(null);
            setUnconfiguredDbPkg(null);
          }}
          title={unconfiguredDbPkg?.name ?? selectedPkg?.name ?? ""}
          description="Shopier Ürün Bağlantısı Yapılandırma Bilgisi"
          footer={
            <>
              <Button
                variant="ghost"
                onClick={() => {
                  setSelectedPkg(null);
                  setUnconfiguredDbPkg(null);
                }}
              >
                Kapat
              </Button>
              <Button
                onClick={() => {
                  setSelectedPkg(null);
                  setUnconfiguredDbPkg(null);
                  pushToast({
                    type: "info",
                    title: "Shopier Bağlantısı Yapılandırılmamış",
                    description: "Yönetici panelinden Shopier ürün linki tanımlandığında satın alma açılacaktır.",
                  });
                }}
              >
                Bilgiyi Anladım
              </Button>
            </>
          }
        >
          <div className="space-y-3 text-sm text-[var(--color-text-muted)] leading-relaxed">
            <p>
              Bu paket için henüz geçerli bir <strong>Shopier ürün bağlantısı</strong> veya kesinleşmiş
              TL fiyatı yönetici panelinden tanımlanmamıştır.
            </p>
            <p>
              Eksik Shopier bağlantısı durumunda sistem sahte ödeme ekranına yönlendirme yapmaz. Bilgi
              almak için iletişim sayfamızdan bize ulaşabilirsiniz.
            </p>
          </div>
        </Modal>
      </section>
    </PublicLayout>
  );
}
