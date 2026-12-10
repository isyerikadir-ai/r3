import { CheckCircle2, XCircle } from "lucide-react";
import {
  Form,
  redirect,
  useActionData,
  useLoaderData,
  useNavigation,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
} from "react-router";
import { Alert, Badge, Button, Card, CardBody, EmptyState } from "~/components/ui";
import { formatCurrencyTry } from "~/lib/format";
import { buildPageMeta } from "~/lib/seo";
import { requireCustomerContext } from "~/server/auth/session";
import { getLocalDatabase } from "~/server/db/client";
import { createPokOrderForCustomer } from "~/server/repositories/orderRepository";
import { listServiceProductsWithDetails } from "~/server/repositories/packageRepository";
import { assertSameOrigin } from "~/server/services/security";
import { sanitizeShopierCheckoutUrl } from "~/server/services/shopier";

export function meta() {
  return buildPageMeta({
    title: "Müşteri Paneli · Ek Hizmet ve Paket Satın Al",
    description: "Doğrulanmış hesabınızla yeni hizmet veya destek paketi siparişi başlatın.",
    path: "/panel/ek-hizmetler",
    noIndex: true,
  });
}

export async function loader({ request }: LoaderFunctionArgs) {
  await requireCustomerContext(request);
  const { db } = getLocalDatabase();
  const products = await listServiceProductsWithDetails(db);

  const buyable = products
    .filter((p) => p.isActive)
    .map((p) => ({
      ...p,
      hasCheckoutUrl: Boolean(
        sanitizeShopierCheckoutUrl(p.shopierCheckoutUrl) && p.shopierProductRef?.trim(),
      ),
    }));

  return {
    products: buyable,
    orderKeys: Object.fromEntries(buyable.map((product) => [product.id, crypto.randomUUID()])),
  };
}

export async function action({ request }: ActionFunctionArgs) {
  if (!assertSameOrigin(request)) {
    return { error: "Güvenlik doğrulaması başarısız (Origin hatası)." };
  }
  const ctx = await requireCustomerContext(request);
  const formData = await request.formData();
  const productId = String(formData.get("productId") || "").trim();
  const idempotencyKey = String(formData.get("idempotencyKey") || "").trim();
  if (!/^[A-Za-z0-9._:-]{16,128}$/.test(idempotencyKey)) {
    return { error: "Sipariş isteği anahtarı geçersiz. Sayfayı yenileyip tekrar deneyin." };
  }

  const { adapter, db } = getLocalDatabase();
  try {
    const created = await createPokOrderForCustomer(db, adapter, {
      customerId: ctx.customer!.id,
      customerCode: ctx.customer!.customerCode,
      customerEmail: ctx.user.email,
      productId,
      idempotencyKey,
      request,
    });
    return redirect(`/panel/siparisler/${created.orderId}`);
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Sipariş oluşturulamadı." };
  }
}

export default function PanelEkHizmetlerPage() {
  const { products, orderKeys } = useLoaderData<typeof loader>();
  const actionData = useActionData<{ error?: string }>();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-[var(--color-text)]">Hizmet veya Paket Satın Al</h2>
        <p className="text-sm text-[var(--color-text-muted)]">
          Aylık teknik destek yenilemeleri otomatik kart çekimi olmadan, her dönem yeni bir sipariş ve
          Shopier ödeme doğrulaması ile yapılır.
        </p>
      </div>

      {actionData?.error && (
        <Alert variant="danger" title="Sipariş Başlatılamadı">
          {actionData.error}
        </Alert>
      )}

      {products.length === 0 ? (
        <EmptyState
          title="Satın alınabilir paket henüz yayınlanmadı"
          description="Yönetici panelinden fiyat ve Shopier ödeme bağlantısı tanımlanan aktif hizmet paketleri burada listelenir."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {products.map((pkg) => {
            const ready = pkg.priceKurus !== null && pkg.priceKurus > 0 && pkg.hasCheckoutUrl;
            return (
              <Card key={pkg.id} className="flex flex-col justify-between">
                <CardBody className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="brand">{pkg.category?.name ?? "Hizmet"}</Badge>
                    <span className="font-bold text-[var(--color-primary)]">
                      {pkg.priceKurus !== null && pkg.priceKurus > 0
                        ? formatCurrencyTry(pkg.priceKurus)
                        : "Fiyatlandırma hazırlanıyor"}
                    </span>
                  </div>
                  <div>
                    <h3 className="text-lg font-bold">{pkg.name}</h3>
                    <p className="text-xs text-[var(--color-text-muted)] mt-1">{pkg.description}</p>
                  </div>
                  {pkg.includedFeatures.length > 0 && (
                    <ul className="space-y-1 text-xs">
                      {pkg.includedFeatures.map((f) => (
                        <li key={f} className="flex items-start gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[var(--color-primary)] shrink-0 mt-0.5" />
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {pkg.excludedFeatures.length > 0 && (
                    <ul className="space-y-1 text-xs text-[var(--color-text-muted)]">
                      {pkg.excludedFeatures.map((f) => (
                        <li key={f} className="flex items-start gap-1.5">
                          <XCircle className="w-3.5 h-3.5 text-[#F87171] shrink-0 mt-0.5" />
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardBody>
                <div className="p-5 pt-0">
                  {ready ? (
                    <Form method="post">
                      <input type="hidden" name="productId" value={pkg.id} />
                      <input type="hidden" name="idempotencyKey" value={orderKeys[pkg.id]} />
                      <Button type="submit" variant="primary" className="w-full" loading={isSubmitting}>
                        Sipariş Oluştur ve Ödemeye Geç
                      </Button>
                    </Form>
                  ) : (
                    <Alert variant="warning" title="Shopier Bağlantısı Bekleniyor">
                      Bu paket için fiyat veya Shopier bağlantısı henüz tanımlanmamıştır.
                    </Alert>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
