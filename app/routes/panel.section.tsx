import { eq } from "drizzle-orm";
import {
  Form,
  Link,
  redirect,
  useActionData,
  useLoaderData,
  useLocation,
  useNavigation,
  useOutletContext,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
} from "react-router";
import { Paperclip, ShieldCheck } from "lucide-react";
import { z } from "zod";
import { CUSTOMER_MENU_ITEMS } from "~/components/layout";
import { Alert, Badge, Button, Card, CardBody, CardHeader, EmptyState, Input } from "~/components/ui";
import { PROJECT_STATUS_LABELS } from "~/lib/domainLabels";
import { formatDateTimeIstanbul } from "~/lib/format";
import { buildPageMeta } from "~/lib/seo";
import { getAuth } from "~/server/auth/auth";
import { requireCustomerContext, type AuthenticatedContext } from "~/server/auth/session";
import { getLocalDatabase } from "~/server/db/client";
import { customers, users } from "~/server/db/schema";
import { listPrivateFilesForCustomer } from "~/server/repositories/fileRepository";
import { listCustomerProjectsWithDetails } from "~/server/repositories/projectRepository";
import {
  assertSameOrigin,
  recordAuditLog,
  validatePasswordPolicy,
} from "~/server/services/security";

export async function loader({ request }: LoaderFunctionArgs) {
  const ctx = await requireCustomerContext(request);
  const { db } = getLocalDatabase();
  const [files, projects] = ctx.customer
    ? await Promise.all([
        listPrivateFilesForCustomer(db, ctx.customer.id),
        listCustomerProjectsWithDetails(db, ctx.customer.id),
      ])
    : [[], []];
  return { files, projects };
}

export function meta({ location }: { location: { pathname: string } }) {
  return buildPageMeta({
    title: "Müşteri Paneli",
    description: "POK müşteri paneli modülü.",
    path: location.pathname,
    noIndex: true,
  });
}

const ProfileUpdateSchema = z.object({
  firstName: z.string().trim().min(2, "Ad en az 2 karakter olmalıdır.").max(60),
  lastName: z.string().trim().min(2, "Soyad en az 2 karakter olmalıdır.").max(60),
  phone: z.string().trim().max(30).optional(),
  companyName: z.string().trim().max(120).optional(),
});

interface PanelActionResult {
  intent?: string;
  okMessage?: string;
  errorMessage?: string;
  fieldErrors?: Record<string, string>;
}

export async function action({ request }: ActionFunctionArgs): Promise<PanelActionResult | Response> {
  if (!assertSameOrigin(request)) {
    return { errorMessage: "Güvenlik doğrulaması başarısız (Origin hatası)." };
  }

  const ctx = await requireCustomerContext(request);
  const formData = await request.formData();
  const intent = String(formData.get("intent") || "");
  const auth = getAuth(request);
  const { db } = getLocalDatabase();

  if (intent === "signout") {
    const res = await auth.api.signOut({ headers: request.headers, asResponse: true });
    const headers = new Headers();
    const cookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    for (const c of cookies) headers.append("Set-Cookie", c);
    return redirect("/giris", { headers });
  }

  if (intent === "revoke-all") {
    await auth.api.revokeSessions({ headers: request.headers });
    await recordAuditLog(db, {
      actorUserId: ctx.user.id,
      actorRole: ctx.user.role,
      action: "USER_REVOKED_ALL_SESSIONS",
      targetType: "user",
      targetId: ctx.user.id,
      request,
    });
    const res = await auth.api.signOut({ headers: request.headers, asResponse: true });
    const headers = new Headers();
    const cookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    for (const c of cookies) headers.append("Set-Cookie", c);
    return redirect("/giris", { headers });
  }

  if (intent === "update-profile") {
    const raw = {
      firstName: String(formData.get("firstName") || ""),
      lastName: String(formData.get("lastName") || ""),
      phone: String(formData.get("phone") || ""),
      companyName: String(formData.get("companyName") || ""),
    };
    const parsed = ProfileUpdateSchema.safeParse(raw);
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        if (!fieldErrors[key]) fieldErrors[key] = issue.message;
      }
      return { intent, fieldErrors };
    }

    const fullName = `${parsed.data.firstName} ${parsed.data.lastName}`;
    await db
      .update(users)
      .set({
        firstName: parsed.data.firstName,
        lastName: parsed.data.lastName,
        name: fullName,
        updatedAt: new Date(),
      })
      .where(eq(users.id, ctx.user.id));

    if (ctx.customer) {
      await db
        .update(customers)
        .set({
          phone: parsed.data.phone || null,
          companyName: parsed.data.companyName || null,
          updatedAt: new Date(),
        })
        .where(eq(customers.userId, ctx.user.id));
    }

    await recordAuditLog(db, {
      actorUserId: ctx.user.id,
      actorRole: ctx.user.role,
      action: "CUSTOMER_PROFILE_UPDATED",
      targetType: "user",
      targetId: ctx.user.id,
      request,
    });

    return { intent, okMessage: "Profil bilgileriniz güncellendi." };
  }

  if (intent === "change-email") {
    const newEmail = String(formData.get("newEmail") || "").trim().toLowerCase();
    if (!newEmail.includes("@")) {
      return { intent, fieldErrors: { newEmail: "Geçerli bir e-posta adresi girin." } };
    }
    if (newEmail === ctx.user.email) {
      return { intent, fieldErrors: { newEmail: "Yeni e-posta mevcut adresinizle aynı olamaz." } };
    }
    try {
      await auth.api.changeEmail({
        body: { newEmail, callbackURL: "/eposta-dogrula" },
        headers: request.headers,
      });
      return {
        intent,
        okMessage:
          "Yeni e-posta adresinize doğrulama bağlantısı gönderildi. Doğrulama tamamlanana kadar eski adresiniz aktif kalır.",
      };
    } catch {
      return {
        intent,
        errorMessage: "E-posta değişikliği başlatılamadı (adres kullanımda olabilir).",
      };
    }
  }

  if (intent === "change-password") {
    const currentPassword = String(formData.get("currentPassword") || "");
    const newPassword = String(formData.get("newPassword") || "");
    const confirmPassword = String(formData.get("confirmPassword") || "");

    const fieldErrors: Record<string, string> = {};
    if (!currentPassword) fieldErrors.currentPassword = "Mevcut şifrenizi girin.";
    const policy = validatePasswordPolicy(newPassword);
    if (policy) fieldErrors.newPassword = policy;
    if (newPassword !== confirmPassword) fieldErrors.confirmPassword = "Yeni şifreler eşleşmiyor.";

    if (Object.keys(fieldErrors).length > 0) {
      return { intent, fieldErrors };
    }

    try {
      await auth.api.changePassword({
        body: {
          currentPassword,
          newPassword,
          revokeOtherSessions: true,
        },
        headers: request.headers,
      });
      await recordAuditLog(db, {
        actorUserId: ctx.user.id,
        actorRole: ctx.user.role,
        action: "USER_PASSWORD_CHANGED",
        targetType: "user",
        targetId: ctx.user.id,
        request,
      });
      return {
        intent,
        okMessage: "Şifreniz başarıyla güncellendi ve diğer cihaz oturumları sonlandırıldı.",
      };
    } catch {
      return {
        intent,
        errorMessage: "Mevcut şifre doğrulanamadı.",
      };
    }
  }

  return { errorMessage: "Desteklenmeyen işlem." };
}

export default function PanelSectionPage() {
  const { pathname } = useLocation();
  const loaderData = useLoaderData<typeof loader>();
  const ctx = useOutletContext<AuthenticatedContext>();
  const actionData = useActionData<PanelActionResult>();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";
  const activeItem = CUSTOMER_MENU_ITEMS.find((item) => item.to === pathname);

  if (pathname === "/panel/profil") {
    return (
      <div className="space-y-6">
        {actionData?.okMessage && (
          <Alert variant="success" title="Başarılı">
            {actionData.okMessage}
          </Alert>
        )}
        {actionData?.errorMessage && (
          <Alert variant="danger" title="İşlem Başarısız">
            {actionData.errorMessage}
          </Alert>
        )}

        <Card>
          <CardHeader
            title="Profil Bilgilerim"
            description="Yalnızca kendi müşteri kaydınızı görüntüleyebilir ve güncelleyebilirsiniz."
          />
          <CardBody>
            <Form method="post" className="grid sm:grid-cols-2 gap-4">
              <input type="hidden" name="intent" value="update-profile" />
              <Input
                id="prof-code"
                label="Müşteri Numarası"
                value={ctx.customer?.customerCode ?? "Atanıyor"}
                readOnly
              />
              <Input id="prof-email-ro" label="Aktif E-posta" value={ctx.user.email} readOnly />
              <Input
                id="prof-first"
                name="firstName"
                label="Ad"
                required
                defaultValue={ctx.user.firstName}
                error={actionData?.fieldErrors?.firstName}
              />
              <Input
                id="prof-last"
                name="lastName"
                label="Soyad"
                required
                defaultValue={ctx.user.lastName}
                error={actionData?.fieldErrors?.lastName}
              />
              <Input
                id="prof-phone"
                name="phone"
                label="Telefon (İsteğe bağlı)"
                defaultValue={ctx.customer?.phone ?? ""}
                placeholder="+90 5xx xxx xx xx"
              />
              <Input
                id="prof-company"
                name="companyName"
                label="Firma / Marka Adı (İsteğe bağlı)"
                defaultValue={ctx.customer?.companyName ?? ""}
              />
              <div className="sm:col-span-2">
                <Button type="submit" loading={isSubmitting}>
                  Profil Bilgilerini Güncelle
                </Button>
              </div>
            </Form>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="E-posta Adresini Değiştir"
            description="E-posta değiştirildiğinde yeni adresin tek kullanımlık bağlantıyla yeniden doğrulanması gerekir."
          />
          <CardBody>
            <Form method="post" className="space-y-4 max-w-md">
              <input type="hidden" name="intent" value="change-email" />
              <Input
                id="prof-new-email"
                name="newEmail"
                type="email"
                label="Yeni E-posta Adresi"
                required
                error={actionData?.fieldErrors?.newEmail}
              />
              <Button type="submit" variant="outline" loading={isSubmitting}>
                Yeni E-postaya Doğrulama Gönder
              </Button>
            </Form>
          </CardBody>
        </Card>
      </div>
    );
  }

  if (pathname === "/panel/guvenlik") {
    return (
      <div className="space-y-6">
        {actionData?.okMessage && (
          <Alert variant="success" title="Başarılı">
            {actionData.okMessage}
          </Alert>
        )}
        {actionData?.errorMessage && (
          <Alert variant="danger" title="İşlem Başarısız">
            {actionData.errorMessage}
          </Alert>
        )}

        <Card>
          <CardHeader title="Şifre Değiştir" />
          <CardBody>
            <Form method="post" className="space-y-4 max-w-md">
              <input type="hidden" name="intent" value="change-password" />
              <Input
                id="sec-cur"
                name="currentPassword"
                type="password"
                label="Mevcut Şifre"
                required
                error={actionData?.fieldErrors?.currentPassword}
              />
              <Input
                id="sec-new"
                name="newPassword"
                type="password"
                label="Yeni Şifre"
                required
                hint="En az 10 karakter; büyük harf, küçük harf ve rakam içermelidir."
                error={actionData?.fieldErrors?.newPassword}
              />
              <Input
                id="sec-conf"
                name="confirmPassword"
                type="password"
                label="Yeni Şifre Tekrarı"
                required
                error={actionData?.fieldErrors?.confirmPassword}
              />
              <Button type="submit" loading={isSubmitting}>
                Şifreyi Güncelle
              </Button>
            </Form>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Oturum Yönetimi"
            description="Bu cihazdan çıkış yapabilir veya açık olan tüm oturumlarınızı sonlandırabilirsiniz."
          />
          <CardBody className="flex flex-wrap gap-3">
            <Form method="post">
              <input type="hidden" name="intent" value="signout" />
              <Button type="submit" variant="outline" loading={isSubmitting}>
                Mevcut Oturumu Kapat
              </Button>
            </Form>
            <Form method="post">
              <input type="hidden" name="intent" value="revoke-all" />
              <Button type="submit" variant="danger" loading={isSubmitting}>
                Tüm Cihazlardaki Oturumları Sonlandır
              </Button>
            </Form>
          </CardBody>
        </Card>
      </div>
    );
  }

  if (pathname === "/panel/belgeler") {
    const files = loaderData?.files ?? [];
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-[var(--color-text)]">Belgelerim (Özel R2 Depolama)</h2>
            <p className="text-sm text-[var(--color-text-muted)]">
              Destek taleplerinize ve projelerinize ait dosyalar yalnızca kimliğiniz doğrulandığında indirilebilir; herkese açık URL oluşturulmaz.
            </p>
          </div>
          <Badge variant="brand">Yalnızca Size Özel</Badge>
        </div>

        <Card>
          <CardHeader title={`Dosyalarım (${files.length})`} />
          <CardBody>
            {files.length === 0 ? (
              <EmptyState
                title="Henüz kayıtlı dosyanız bulunmuyor"
                description="Destek taleplerinize eklediğiniz dosyalar ve size teslim edilen belgeler burada güvenli indirme bağlantılarıyla listelenir."
              />
            ) : (
              <div className="space-y-3">
                {files.map((f) => (
                  <div
                    key={f.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-3 text-sm"
                  >
                    <div className="flex items-center gap-2.5">
                      <Paperclip className="w-4 h-4 text-[var(--color-primary)]" />
                      <div>
                        <p className="font-medium text-[var(--color-text)]">{f.originalFileName}</p>
                        <p className="text-xs text-[var(--color-text-muted)]">
                          {f.mimeType} · {(f.sizeBytes / 1024).toFixed(1)} KB
                        </p>
                      </div>
                    </div>
                    <a
                      href={`/api/files/${f.id}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-border)] px-3 py-1.5 text-xs font-medium text-[var(--color-primary)] hover:border-[var(--color-primary)]"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" /> Güvenli İndir
                    </a>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      </div>
    );
  }

  if (pathname === "/panel/projeler") {
    const projectEntries = loaderData?.projects ?? [];
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-[var(--color-text)]">Web Sitesi Projelerim</h2>
            <p className="text-sm text-[var(--color-text-muted)]">
              Doğrulanmış siparişlerden oluşan veya yönetici tarafından başlatılan web tasarım projeleriniz ve revizyon durumları.
            </p>
          </div>
          <Link
            to="/panel/projeler/yeni-talep"
            className="inline-flex items-center px-4 py-2 rounded-lg bg-[var(--color-primary)] text-[var(--color-primary-foreground)] text-xs font-semibold"
          >
            Brief / Revizyon Gönder
          </Link>
        </div>

        {projectEntries.length === 0 ? (
          <EmptyState
            title="Henüz web tasarım projeniz bulunmuyor"
            description="Web tasarım paketlerimizden birini satın alıp ödemeniz doğrulandığında projeniz burada listelenir."
            action={
              <Link
                to="/paketler"
                className="inline-flex items-center px-4 py-2 rounded-lg border border-[var(--color-border)] text-xs font-medium text-[var(--color-primary)] hover:border-[var(--color-primary)]"
              >
                Hizmet Paketlerini İncele
              </Link>
            }
          />
        ) : (
          <div className="space-y-4">
            {projectEntries.map(({ project, brief, revisions, files }) => (
              <Card key={project.id}>
                <CardHeader
                  title={`${project.projectCode} — ${project.title}`}
                  action={
                    <Badge variant={project.status === "delivered" ? "success" : "brand"}>
                      {PROJECT_STATUS_LABELS[project.status] ?? project.status}
                    </Badge>
                  }
                />
                <CardBody className="space-y-3 text-sm">
                  <div className="flex flex-wrap gap-4 text-xs text-[var(--color-text-muted)]">
                    <span>Brief Durumu: {brief ? `Dolduruldu (${brief.siteName})` : "Brief bekleniyor"}</span>
                    <span>Revizyon Sayısı: {revisions.length}</span>
                    <span>Güncelleme (TSİ): {formatDateTimeIstanbul(new Date(project.updatedAt).toISOString())}</span>
                  </div>
                  {project.notes && (
                    <p className="text-xs text-[var(--color-text-muted)]">{project.notes}</p>
                  )}
                  {files.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--color-border)]">
                      {files.map((f) => (
                        <a
                          key={f.id}
                          href={`/api/files/${f.id}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--color-border)] px-2.5 py-1 text-xs text-[var(--color-primary)] hover:border-[var(--color-primary)]"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" /> {f.originalFileName}
                        </a>
                      ))}
                    </div>
                  )}
                  <div className="pt-1">
                    <Link
                      to={`/panel/projeler/yeni-talep?projectId=${encodeURIComponent(project.id)}`}
                      className="text-xs font-semibold text-[var(--color-primary)] hover:underline"
                    >
                      {brief ? "Briefi Güncelle veya Revizyon İste →" : "Tasarım Briefini Doldur →"}
                    </Link>
                  </div>
                </CardBody>
              </Card>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <EmptyState
        title={`${activeItem?.label ?? "Modül"}`}
        description="Seçtiğiniz modül için yan menüdeki ilgili yönetim ekranlarını kullanabilirsiniz."
      />
    </div>
  );
}
