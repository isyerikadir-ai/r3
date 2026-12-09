import {
  Form,
  Link,
  useActionData,
  useLoaderData,
  useNavigation,
  useSearchParams,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
} from "react-router";
import { Alert, Badge, Button, Card, CardBody, CardHeader, EmptyState, Input, Select, Textarea } from "~/components/ui";
import { PROJECT_STATUS_LABELS } from "~/lib/domainLabels";
import { buildPageMeta } from "~/lib/seo";
import { requireCustomerContext } from "~/server/auth/session";
import { getLocalDatabase } from "~/server/db/client";
import {
  listCustomerProjectsWithDetails,
  requestCustomerProjectRevision,
  submitCustomerProjectBrief,
} from "~/server/repositories/projectRepository";
import { assertSameOrigin } from "~/server/services/security";

export function meta() {
  return buildPageMeta({
    title: "Web Sitesi Briefi ve Revizyon Talebi — Müşteri Paneli",
    description: "Müşteri web tasarım projesi briefi ve revizyon talebi ekranı.",
    path: "/panel/projeler/yeni-talep",
    noIndex: true,
  });
}

export async function loader({ request }: LoaderFunctionArgs) {
  const ctx = await requireCustomerContext(request);
  const { db } = getLocalDatabase();
  const projects = ctx.customer
    ? await listCustomerProjectsWithDetails(db, ctx.customer.id)
    : [];
  return { projects };
}

export async function action({ request }: ActionFunctionArgs) {
  if (!assertSameOrigin(request)) {
    return { error: "Güvenlik doğrulaması başarısız (Origin hatası)." };
  }
  const ctx = await requireCustomerContext(request);
  if (!ctx.customer) {
    return { error: "Müşteri kaydınız bulunamadı." };
  }

  const formData = await request.formData();
  const intent = String(formData.get("intent") || "");
  const projectId = String(formData.get("projectId") || "").trim();
  const { db } = getLocalDatabase();

  try {
    if (intent === "submit-brief") {
      await submitCustomerProjectBrief(db, {
        projectId,
        customerId: ctx.customer.id,
        userId: ctx.user.id,
        siteName: String(formData.get("siteName") || ""),
        sector: String(formData.get("sector") || ""),
        targetAudience: String(formData.get("targetAudience") || ""),
        requestedPages: String(formData.get("requestedPages") || ""),
        designNotes: String(formData.get("designNotes") || ""),
        hasDomain: formData.get("hasDomain") === "on",
        domainProvider: String(formData.get("domainProvider") || ""),
        hasHosting: formData.get("hasHosting") === "on",
        hostingProvider: String(formData.get("hostingProvider") || ""),
        hasEmail: formData.get("hasEmail") === "on",
        emailProvider: String(formData.get("emailProvider") || ""),
        request,
      });
      return {
        ok: "Tasarım briefiniz kaydedildi ve destek/tasarım ekibimizin incelemesine alındı.",
      };
    }

    if (intent === "request-revision") {
      const res = await requestCustomerProjectRevision(db, {
        projectId,
        customerId: ctx.customer.id,
        userId: ctx.user.id,
        requestNotes: String(formData.get("requestNotes") || ""),
        request,
      });
      return {
        ok: `${res.revisionNo}. revizyon talebiniz oluşturuldu ve projeniz revizyon sürecine alındı.`,
      };
    }

    return { error: "Geçersiz işlem türü." };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "İşlem tamamlanamadı." };
  }
}

export default function PanelYeniWebTalebiPage() {
  const { projects } = useLoaderData<typeof loader>();
  const [searchParams] = useSearchParams();
  const actionData = useActionData<{ ok?: string; error?: string }>();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";
  const selectedProjectId = searchParams.get("projectId") || projects[0]?.project.id || "";

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link to="/panel/projeler" className="text-xs text-[var(--color-primary)] hover:underline">
            ← Web Sitesi Projelerime Dön
          </Link>
          <h2 className="text-xl font-bold mt-1">Web Tasarım Briefi ve Revizyon Talebi</h2>
        </div>
        <Badge variant="brand">{projects.length} Aktif / Kayıtlı Proje</Badge>
      </div>

      {actionData?.ok && (
        <Alert variant="success" title="İşlem Başarılı">
          {actionData.ok}
        </Alert>
      )}
      {actionData?.error && (
        <Alert variant="danger" title="İşlem Tamamlanamadı">
          {actionData.error}
        </Alert>
      )}

      {projects.length === 0 ? (
        <EmptyState
          title="Henüz web tasarım projeniz bulunmuyor"
          description="Web tasarım paketlerimizden birini satın aldığınızda ve ödemeniz doğrulandığında projeniz otomatik olarak burada açılır."
          action={
            <Link
              to="/paketler"
              className="inline-flex items-center px-4 py-2 rounded-lg bg-[var(--color-primary)] text-[var(--color-primary-foreground)] text-sm font-semibold"
            >
              Web Tasarım Paketlerini İncele
            </Link>
          }
        />
      ) : (
        <>
          <Card>
            <CardHeader
              title="1. Web Tasarım Briefi Gönder / Güncelle"
              description="Alan adı, hosting ve kurumsal e-posta hesapları kendi adınıza kalır; POK kurulum ve tasarım desteğini sağlar."
            />
            <CardBody>
              <Form method="post" className="grid sm:grid-cols-2 gap-4">
                <input type="hidden" name="intent" value="submit-brief" />
                <div className="sm:col-span-2">
                  <Select
                    id="brief-proj"
                    name="projectId"
                    label="Proje Seçin"
                    defaultValue={selectedProjectId}
                    options={projects.map(({ project }) => ({
                      value: project.id,
                      label: `${project.projectCode} — ${project.title} (${PROJECT_STATUS_LABELS[project.status]})`,
                    }))}
                  />
                </div>
                <Input
                  id="brief-site"
                  name="siteName"
                  label="Site / Marka Adı"
                  required
                  placeholder="Örn: Yılmaz Mimarlık"
                />
                <Input
                  id="brief-sector"
                  name="sector"
                  label="Faaliyet Alanı / Sektör"
                  placeholder="Örn: Mimarlık ve İç Tasarım"
                />
                <Input
                  id="brief-aud"
                  name="targetAudience"
                  label="Hedef Kitle"
                  placeholder="Örn: Bireysel konut müşterileri ve kurumsal firmalar"
                />
                <Input
                  id="brief-pages"
                  name="requestedPages"
                  label="İstenen Sayfalar"
                  placeholder="Örn: Ana Sayfa, Hakkımızda, Projeler, İletişim"
                />
                <div className="sm:col-span-2">
                  <Textarea
                    id="brief-notes"
                    name="designNotes"
                    label="Tasarım Tercihleri ve İçerik Notları"
                    rows={4}
                    placeholder="Renk, stil, örnek beğeniler veya içerik beklentilerinizi yazın..."
                  />
                </div>

                <div className="space-y-2 rounded-xl border border-[var(--color-border)] p-3">
                  <label className="flex items-center gap-2 text-sm font-medium">
                    <input type="checkbox" name="hasDomain" className="accent-[var(--color-primary)]" />
                    Mevcut alan adım (domain) var
                  </label>
                  <Input
                    id="brief-dom"
                    name="domainProvider"
                    label="Alan Adı Sağlayıcısı (Varsa)"
                    placeholder="Örn: Cloudflare, Natro, ODTÜ"
                  />
                </div>

                <div className="space-y-2 rounded-xl border border-[var(--color-border)] p-3">
                  <label className="flex items-center gap-2 text-sm font-medium">
                    <input type="checkbox" name="hasHosting" className="accent-[var(--color-primary)]" />
                    Mevcut hosting hesabım var
                  </label>
                  <Input
                    id="brief-host"
                    name="hostingProvider"
                    label="Hosting Sağlayıcısı (Varsa)"
                    placeholder="Örn: Kendi hosting hesabım"
                  />
                </div>

                <div className="sm:col-span-2 space-y-2 rounded-xl border border-[var(--color-border)] p-3">
                  <label className="flex items-center gap-2 text-sm font-medium">
                    <input type="checkbox" name="hasEmail" className="accent-[var(--color-primary)]" />
                    Kurumsal e-posta kurulumu gerekiyor
                  </label>
                  <Input
                    id="brief-mail"
                    name="emailProvider"
                    label="E-posta Sağlayıcısı / İstemcisi (Varsa)"
                    placeholder="Örn: IMAP/SMTP, Outlook, Thunderbird"
                  />
                </div>

                <div className="sm:col-span-2">
                  <Button type="submit" loading={isSubmitting}>
                    Tasarım Briefini Kaydet
                  </Button>
                </div>
              </Form>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="2. Revizyon Talebi İlet"
              description="Tasarım önizlemesi paylaşıldıktan sonra revizyon isteklerinizi proje bazında iletebilirsiniz."
            />
            <CardBody>
              <Form method="post" className="space-y-4">
                <input type="hidden" name="intent" value="request-revision" />
                <Select
                  id="rev-proj"
                  name="projectId"
                  label="Revizyon İstenen Proje"
                  defaultValue={selectedProjectId}
                  options={projects.map(({ project }) => ({
                    value: project.id,
                    label: `${project.projectCode} — ${project.title}`,
                  }))}
                />
                <Textarea
                  id="rev-notes"
                  name="requestNotes"
                  label="Revizyon Detayları"
                  required
                  rows={3}
                  placeholder="Değiştirilmesini veya düzenlenmesini istediğiniz bölümleri açıkça yazın (en az 10 karakter)..."
                />
                <Button type="submit" variant="outline" loading={isSubmitting}>
                  Revizyon Talebi Gönder
                </Button>
              </Form>
            </CardBody>
          </Card>
        </>
      )}
    </div>
  );
}
