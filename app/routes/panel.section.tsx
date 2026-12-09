import { eq } from "drizzle-orm";
import {
  Form,
  redirect,
  useActionData,
  useNavigation,
  useOutletContext,
  useLocation,
  type ActionFunctionArgs,
} from "react-router";
import { z } from "zod";
import { CUSTOMER_MENU_ITEMS } from "~/components/layout";
import { Alert, Button, Card, CardBody, CardHeader, EmptyState, Input } from "~/components/ui";
import { buildPageMeta } from "~/lib/seo";
import { getAuth } from "~/server/auth/auth";
import { requireCustomerContext, type AuthenticatedContext } from "~/server/auth/session";
import { getLocalDatabase } from "~/server/db/client";
import { customers, users } from "~/server/db/schema";
import {
  assertSameOrigin,
  recordAuditLog,
  validatePasswordPolicy,
} from "~/server/services/security";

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

  return (
    <div className="space-y-6">
      <Alert variant="info" title={`${activeItem?.label ?? "Modül"} — Hazırlık Aşaması`}>
        Bu bölüm (sipariş, Shopier ödeme, proje briefi, destek talebi, randevu ve dakika yönetimi)
        sonraki aşamalarda aktif edilecektir. Gerçek kayıtlar oluşmadan sahte veri gösterilmez.
      </Alert>
      <EmptyState
        title={`${activeItem?.label ?? "Modül"} Henüz Kullanılabilir Değil`}
        description="Mevcut aşamada yalnızca üyelik, e-posta doğrulama, profil ve güvenlik ayarları aktiftir."
      />
    </div>
  );
}
