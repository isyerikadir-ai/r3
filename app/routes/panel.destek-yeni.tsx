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
import { Alert, Button, Card, CardBody, CardHeader, Input, Select, Textarea } from "~/components/ui";
import { TICKET_CATEGORY_LABELS, TICKET_PRIORITY_LABELS } from "~/lib/domainLabels";
import { buildPageMeta } from "~/lib/seo";
import { requireCustomerContext } from "~/server/auth/session";
import { getLocalDatabase } from "~/server/db/client";
import { createCustomerTicket } from "~/server/repositories/supportRepository";
import { assertSameOrigin } from "~/server/services/security";

export function meta() {
  return buildPageMeta({
    title: "Müşteri Paneli · Yeni Destek Talebi",
    description: "Teknik destek, kurulum veya web tasarım için destek talebi oluşturun.",
    path: "/panel/destek/yeni",
    noIndex: true,
  });
}

export async function loader({ request }: LoaderFunctionArgs) {
  const ctx = await requireCustomerContext(request);
  return { customerCode: ctx.customer!.customerCode };
}

export async function action({ request }: ActionFunctionArgs) {
  if (!assertSameOrigin(request)) {
    return { error: "Güvenlik doğrulaması başarısız (Origin hatası)." };
  }
  const ctx = await requireCustomerContext(request);
  const formData = await request.formData();

  const category = String(formData.get("category") || "technical_support");
  const priority = String(formData.get("priority") || "normal") as
    | "low"
    | "normal"
    | "high"
    | "urgent";
  const subject = String(formData.get("subject") || "");
  const description = String(formData.get("description") || "");

  const { adapter, db } = getLocalDatabase();
  try {
    const created = await createCustomerTicket(db, adapter, {
      customerId: ctx.customer!.id,
      customerCode: ctx.customer!.customerCode,
      userId: ctx.user.id,
      category,
      priority,
      subject,
      description,
      source: "panel",
      request,
    });
    return redirect(`/panel/destek/${created.ticketId}`);
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Talep oluşturulamadı." };
  }
}

export default function PanelDestekYeniPage() {
  const { customerCode } = useLoaderData<typeof loader>();
  const actionData = useActionData<{ error?: string }>();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <Link to="/panel/destek" className="text-xs text-[var(--color-primary)] hover:underline">
          ← Destek Taleplerime Dön
        </Link>
        <h2 className="text-xl font-bold mt-1">Yeni Destek Talebi Oluştur</h2>
        <p className="text-sm text-[var(--color-text-muted)]">
          Talep otomatik olarak müşteri numaranızla (
          <span className="font-mono text-[var(--color-primary)]">{customerCode}</span>) ilişkilendirilir.
        </p>
      </div>

      {actionData?.error && (
        <Alert variant="danger" title="Talep Oluşturulamadı">
          {actionData.error}
        </Alert>
      )}

      <Alert variant="info" title="Ücret / Dakika Bilgilendirmesi">
        Yeni destek talebi oluşturmak destek dakikalarınızdan düşmez. Gerektiğinde AnyDesk üzerinden
        randevu planlayabilirsiniz.
      </Alert>

      <Card>
        <CardHeader title="Talep Formu" />
        <CardBody>
          <Form method="post" className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
              <Select
                id="tk-cat"
                name="category"
                label="Destek Kategorisi"
                options={Object.entries(TICKET_CATEGORY_LABELS).map(([value, label]) => ({
                  value,
                  label,
                }))}
              />
              <Select
                id="tk-pri"
                name="priority"
                label="Öncelik"
                defaultValue="normal"
                options={Object.entries(TICKET_PRIORITY_LABELS).map(([value, label]) => ({
                  value,
                  label,
                }))}
              />
            </div>

            <Input
              id="tk-sub"
              name="subject"
              label="Konu"
              required
              placeholder="Örn: Outlook IMAP/SMTP e-posta bağlantı hatası"
            />

            <Textarea
              id="tk-desc"
              name="description"
              label="Açıklama"
              required
              rows={6}
              placeholder="Yaşadığınız sorunu, işletim sisteminizi (Windows/macOS/Linux) ve hata mesajını kısaca paylaşın (en az 10 karakter)..."
            />

            <div className="flex flex-wrap gap-3">
              <Button type="submit" loading={isSubmitting}>
                Destek Talebini Gönder
              </Button>
              <Link
                to="/panel/destek"
                className="inline-flex items-center px-4 py-2 rounded-lg border border-[var(--color-border)] text-sm hover:border-[var(--color-primary)]"
              >
                İptal
              </Link>
            </div>
          </Form>
        </CardBody>
      </Card>
    </div>
  );
}
