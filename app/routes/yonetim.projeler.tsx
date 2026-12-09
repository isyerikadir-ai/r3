import { Form, useActionData, useLoaderData, useNavigation, type ActionFunctionArgs, type LoaderFunctionArgs } from "react-router";
import { Alert, Badge, Button, Card, CardBody, CardHeader, EmptyState, Input, Select, Table, Textarea } from "~/components/ui";
import { PROJECT_STATUS_LABELS } from "~/lib/domainLabels";
import { formatDateTimeIstanbul } from "~/lib/format";
import { buildPageMeta } from "~/lib/seo";
import { requirePermission } from "~/server/auth/session";
import { getLocalDatabase } from "~/server/db/client";
import type { ProjectStatus } from "~/server/db/schema";
import { listCustomers } from "~/server/repositories/customerRepository";
import {
  createProjectRecord,
  listProjects,
  updateProjectStatus,
} from "~/server/repositories/projectRepository";
import { assertSameOrigin } from "~/server/services/security";

export function meta() {
  return buildPageMeta({
    title: "Yönetim · Web Tasarım Projeleri",
    description: "Müşteri web tasarım projeleri ve durum geçiş yönetimi.",
    path: "/yonetim/projeler",
    noIndex: true,
  });
}

export async function loader({ request }: LoaderFunctionArgs) {
  await requirePermission(request, "manage_projects");
  const url = new URL(request.url);
  const status = (url.searchParams.get("status") ?? "all") as "all" | ProjectStatus;
  const search = url.searchParams.get("q") ?? "";

  const { db } = getLocalDatabase();
  const [projects, customerPage] = await Promise.all([
    listProjects(db, { search, status }),
    listCustomers(db, { pageSize: 50 }),
  ]);

  const customersWithCode = customerPage.rows.filter((c) => Boolean(c.customerId && c.customerCode));
  return { projects, customersWithCode, filters: { status, search } };
}

export async function action({ request }: ActionFunctionArgs) {
  if (!assertSameOrigin(request)) return { error: "Origin doğrulaması başarısız." };
  const actor = await requirePermission(request, "manage_projects");
  const formData = await request.formData();
  const intent = String(formData.get("intent") || "");
  const { db } = getLocalDatabase();

  try {
    if (intent === "create") {
      const customerId = String(formData.get("customerId") || "");
      const title = String(formData.get("title") || "").trim();
      const notes = String(formData.get("notes") || "").trim();
      if (!customerId || title.length < 3) {
        return { error: "Müşteri seçimi ve en az 3 karakterlik proje başlığı zorunludur." };
      }
      const created = await createProjectRecord(db, {
        customerId,
        title,
        notes,
        actorUserId: actor.user.id,
        actorRole: actor.user.role,
        request,
      });
      return { ok: `Proje kaydı oluşturuldu: ${created.projectCode}` };
    }

    if (intent === "status") {
      const projectId = String(formData.get("projectId") || "");
      const toStatus = String(formData.get("toStatus") || "") as ProjectStatus;
      if (!(toStatus in PROJECT_STATUS_LABELS)) {
        return { error: "Geçersiz proje durumu." };
      }
      await updateProjectStatus(db, {
        projectId,
        toStatus,
        note: String(formData.get("note") || ""),
        actorUserId: actor.user.id,
        actorRole: actor.user.role,
        request,
      });
      return { ok: `Proje durumu '${PROJECT_STATUS_LABELS[toStatus]}' olarak güncellendi.` };
    }

    return { error: "Geçersiz işlem." };
  } catch (err) {
    if (err instanceof Response) throw err;
    return { error: err instanceof Error ? err.message : "Proje işlemi başarısız." };
  }
}

export default function YonetimProjelerPage() {
  const { projects, customersWithCode } = useLoaderData<typeof loader>();
  const actionData = useActionData<{ ok?: string; error?: string }>();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";

  const statusOptions = Object.entries(PROJECT_STATUS_LABELS).map(([value, label]) => ({
    value,
    label,
  }));

  return (
    <div className="space-y-6">
      {actionData?.ok && <Alert variant="success" title="Başarılı">{actionData.ok}</Alert>}
      {actionData?.error && <Alert variant="danger" title="Hata">{actionData.error}</Alert>}

      <Card>
        <CardHeader
          title="Proje Kaydı Oluştur (Yönetici)"
          description="Sipariş entegrasyonu Aşama 5'te bağlandığında doğrulanmış Shopier siparişleriyle otomatik oluşturulacaktır."
        />
        <CardBody>
          {customersWithCode.length === 0 ? (
            <Alert variant="warning" title="Müşteri Numarası Bulunamadı">
              Proje bağlayabilmek için en az 1 e-postası doğrulanmış müşteri (M-xxxxxx) gereklidir.
            </Alert>
          ) : (
            <Form method="post" className="grid sm:grid-cols-2 gap-4">
              <input type="hidden" name="intent" value="create" />
              <Select
                id="prj-cust"
                name="customerId"
                label="Müşteri"
                options={customersWithCode.map((c) => ({
                  value: c.customerId!,
                  label: `${c.customerCode} — ${c.name} (${c.email})`,
                }))}
              />
              <Input id="prj-title" name="title" label="Proje Başlığı" required placeholder="Örn: Kurumsal Tanıtım Sitesi" />
              <div className="sm:col-span-2">
                <Textarea id="prj-notes" name="notes" label="Not (İsteğe bağlı)" />
              </div>
              <div>
                <Button type="submit" loading={isSubmitting}>
                  Proje Kaydı Oluştur
                </Button>
              </div>
            </Form>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title={`Web Tasarım Projeleri (${projects.length})`} />
        <CardBody>
          <Table
            rowKey={(r) => r.id}
            data={projects}
            emptyFallback={<EmptyState title="Henüz proje kaydı yok" description="Yeni proje kaydı oluşturduğunuzda burada listelenir." />}
            columns={[
              { key: "code", header: "Proje Kodu", render: (r) => <span className="font-mono">{r.projectCode}</span> },
              { key: "cust", header: "Müşteri No", render: (r) => <span className="font-mono text-[var(--color-primary)]">{r.customerCode}</span> },
              { key: "title", header: "Başlık", render: (r) => r.title },
              { key: "st", header: "Durum", render: (r) => <Badge variant="brand">{PROJECT_STATUS_LABELS[r.status]}</Badge> },
              { key: "upd", header: "Güncelleme", render: (r) => formatDateTimeIstanbul(new Date(r.updatedAt).toISOString()) },
              {
                key: "act",
                header: "Durum Değiştir",
                render: (r) => (
                  <Form method="post" className="flex items-center gap-2">
                    <input type="hidden" name="intent" value="status" />
                    <input type="hidden" name="projectId" value={r.id} />
                    <select
                      name="toStatus"
                      defaultValue={r.status}
                      aria-label={`${r.projectCode} durumu`}
                      className="rounded border border-[var(--color-border)] bg-[var(--color-background)] px-2 py-1 text-xs"
                    >
                      {statusOptions.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <Button type="submit" size="sm" variant="outline">
                      Kaydet
                    </Button>
                  </Form>
                ),
              },
            ]}
          />
        </CardBody>
      </Card>
    </div>
  );
}
