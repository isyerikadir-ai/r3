import { useState } from "react";
import {
  Form,
  Link,
  useActionData,
  useLoaderData,
  useNavigation,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
} from "react-router";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Input,
  Modal,
  Select,
  Table,
  Textarea,
} from "~/components/ui";
import { formatDateTimeIstanbul } from "~/lib/format";
import { buildPageMeta } from "~/lib/seo";
import { requirePermission } from "~/server/auth/session";
import { getLocalDatabase } from "~/server/db/client";
import type { AppRoleCode } from "~/server/db/schema";
import {
  changeUserRoleByAdmin,
  getCustomerDetail,
  reactivateCustomerAccount,
  revokeUserSessionsByAdmin,
  softDeleteCustomerAccount,
  suspendCustomerAccount,
  updateUserEmailWithReverificationByAdmin,
} from "~/server/repositories/customerRepository";
import { assertSameOrigin } from "~/server/services/security";

export function meta({ params }: { params: { userId?: string } }) {
  return buildPageMeta({
    title: "Yönetim · Müşteri Detayı",
    description: "Müşteri hesap, rol, oturum ve onay detayları.",
    path: `/yonetim/musteriler/${params.userId ?? ""}`,
    noIndex: true,
  });
}

export async function loader({ request, params }: LoaderFunctionArgs) {
  const actor = await requirePermission(request, "view_customers");
  const { db } = getLocalDatabase();
  const detail = params.userId ? await getCustomerDetail(db, params.userId) : null;
  if (!detail) {
    throw new Response("Müşteri kaydı bulunamadı.", { status: 404 });
  }
  return { detail, actorRole: actor.user.role };
}

export async function action({ request, params }: ActionFunctionArgs) {
  if (!assertSameOrigin(request)) {
    return { error: "Güvenlik doğrulaması başarısız (Origin hatası)." };
  }
  const targetUserId = params.userId;
  if (!targetUserId) return { error: "Geçersiz müşteri kimliği." };

  const formData = await request.formData();
  const intent = String(formData.get("intent") || "");
  const { db } = getLocalDatabase();

  try {
    if (intent === "suspend") {
      const actor = await requirePermission(request, "manage_customers");
      const reason = String(formData.get("reason") || "").trim();
      if (reason.length < 3) return { error: "Askıya alma gerekçesi en az 3 karakter olmalıdır." };
      await suspendCustomerAccount(db, {
        targetUserId,
        reason,
        actorUserId: actor.user.id,
        actorRole: actor.user.role,
        request,
      });
      return { ok: "Hesap askıya alındı ve aktif oturumlar iptal edildi." };
    }

    if (intent === "reactivate") {
      const actor = await requirePermission(request, "manage_customers");
      await reactivateCustomerAccount(db, {
        targetUserId,
        actorUserId: actor.user.id,
        actorRole: actor.user.role,
        request,
      });
      return { ok: "Hesap yeniden etkinleştirildi." };
    }

    if (intent === "soft-delete") {
      const actor = await requirePermission(request, "manage_customers");
      const reason = String(formData.get("reason") || "Müşteri/yasal hesap kapatma talebi").trim();
      await softDeleteCustomerAccount(db, {
        targetUserId,
        reason,
        actorUserId: actor.user.id,
        actorRole: actor.user.role,
        request,
      });
      return { ok: "Hesap kapatıldı (yasal saklama kayıtları korundu) ve oturumlar sonlandırıldı." };
    }

    if (intent === "revoke-sessions") {
      const actor = await requirePermission(request, "manage_customers");
      await revokeUserSessionsByAdmin(db, {
        targetUserId,
        actorUserId: actor.user.id,
        actorRole: actor.user.role,
        request,
      });
      return { ok: "Kullanıcının tüm aktif oturumları iptal edildi." };
    }

    if (intent === "change-role") {
      const actor = await requirePermission(request, "change_roles");
      const newRole = String(formData.get("role") || "") as AppRoleCode;
      if (!["customer", "support", "admin"].includes(newRole)) {
        return { error: "Geçersiz rol seçimi." };
      }
      await changeUserRoleByAdmin(db, {
        targetUserId,
        newRole,
        actorUserId: actor.user.id,
        actorRole: actor.user.role,
        request,
      });
      return { ok: `Kullanıcı rolü '${newRole}' olarak güncellendi.` };
    }

    if (intent === "change-email") {
      const actor = await requirePermission(request, "manage_customers");
      const newEmail = String(formData.get("newEmail") || "").trim().toLowerCase();
      if (!newEmail.includes("@")) return { error: "Geçerli bir e-posta girin." };
      await updateUserEmailWithReverificationByAdmin(db, {
        targetUserId,
        newEmail,
        actorUserId: actor.user.id,
        actorRole: actor.user.role,
        request,
      });
      return { ok: "E-posta adresi güncellendi ve yeniden doğrulama gerektirecek şekilde işaretlendi." };
    }

    return { error: "Bilinmeyen işlem." };
  } catch (err) {
    if (err instanceof Response) throw err;
    return { error: err instanceof Error ? err.message : "İşlem sırasında hata oluştu." };
  }
}

export default function YonetimMusteriDetayPage() {
  const { detail, actorRole } = useLoaderData<typeof loader>();
  const actionData = useActionData<{ ok?: string; error?: string }>();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";

  const [confirmModal, setConfirmModal] = useState<null | "suspend" | "soft-delete" | "role">(null);
  const [suspendReason, setSuspendReason] = useState("");
  const [deleteReason, setDeleteReason] = useState("Müşteri hesap kapatma talebi");
  const [selectedRole, setSelectedRole] = useState<AppRoleCode>(detail.account.role);

  const acc = detail.account;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link to="/yonetim/musteriler" className="text-xs text-[var(--color-primary)] hover:underline">
            ← Müşteri Listesine Dön
          </Link>
          <h2 className="text-xl font-bold mt-1">
            {acc.name}{" "}
            <span className="font-mono text-[var(--color-primary)] text-base">
              ({acc.customerCode ?? "No Atanmadı"})
            </span>
          </h2>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={acc.accountStatus === "active" ? "success" : "warning"}>
            {acc.accountStatus}
          </Badge>
          <Badge variant="brand">{acc.role}</Badge>
        </div>
      </div>

      {actionData?.ok && (
        <Alert variant="success" title="İşlem Tamamlandı">
          {actionData.ok}
        </Alert>
      )}
      {actionData?.error && (
        <Alert variant="danger" title="İşlem Başarısız">
          {actionData.error}
        </Alert>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader title="Profil ve Hesap Özeti" />
          <CardBody className="grid sm:grid-cols-2 gap-4 text-sm">
            <div>
              <div className="text-xs text-[var(--color-text-muted)]">Müşteri Numarası</div>
              <div className="font-mono font-bold text-[var(--color-primary)]">
                {acc.customerCode ?? "Doğrulama Bekleniyor"}
              </div>
            </div>
            <div>
              <div className="text-xs text-[var(--color-text-muted)]">E-posta &amp; Doğrulama</div>
              <div>
                {acc.email}{" "}
                <Badge variant={acc.emailVerified ? "success" : "warning"}>
                  {acc.emailVerified ? "Doğrulanmış" : "Doğrulanmamış"}
                </Badge>
              </div>
            </div>
            <div>
              <div className="text-xs text-[var(--color-text-muted)]">Telefon / Firma</div>
              <div>
                {acc.phone ?? "—"} / {acc.companyName ?? "—"}
              </div>
            </div>
            <div>
              <div className="text-xs text-[var(--color-text-muted)]">Kayıt Tarihi (TSİ)</div>
              <div>{formatDateTimeIstanbul(new Date(acc.createdAt).toISOString())}</div>
            </div>
            <div>
              <div className="text-xs text-[var(--color-text-muted)]">Son Giriş</div>
              <div>
                {acc.lastLoginAt
                  ? formatDateTimeIstanbul(new Date(acc.lastLoginAt).toISOString())
                  : "Henüz giriş yok"}
              </div>
            </div>
            <div>
              <div className="text-xs text-[var(--color-text-muted)]">MFA Durumu</div>
              <div>{acc.mfaEnabled ? "Etkin" : "Hazır (Devre Dışı)"}</div>
            </div>
            {acc.suspendedReason && (
              <div className="sm:col-span-2 rounded-lg border border-[#991B1B] bg-[#240D10] p-3 text-xs">
                <strong>Askı/Kapatma Gerekçesi:</strong> {acc.suspendedReason}
              </div>
            )}
          </CardBody>
        </Card>

        {actorRole === "admin" && (
          <Card>
            <CardHeader title="Hesap ve Rol İşlemleri" />
            <CardBody className="space-y-3">
              {acc.accountStatus !== "suspended" && acc.accountStatus !== "deleted" ? (
                <Button variant="danger" className="w-full" onClick={() => setConfirmModal("suspend")}>
                  Hesabı Askıya Al
                </Button>
              ) : (
                <Form method="post">
                  <input type="hidden" name="intent" value="reactivate" />
                  <Button type="submit" variant="primary" className="w-full" loading={isSubmitting}>
                    Hesabı Yeniden Etkinleştir
                  </Button>
                </Form>
              )}

              <Form method="post">
                <input type="hidden" name="intent" value="revoke-sessions" />
                <Button type="submit" variant="outline" className="w-full" loading={isSubmitting}>
                  Aktif Oturumları İptal Et ({detail.sessions.length})
                </Button>
              </Form>

              <div className="pt-2 border-t border-[var(--color-border)] space-y-2">
                <Select
                  id="det-role"
                  label="Kullanıcı Rolü"
                  value={selectedRole}
                  onChange={(e) => setSelectedRole(e.target.value as AppRoleCode)}
                  options={[
                    { value: "customer", label: "customer (Müşteri)" },
                    { value: "support", label: "support (Destek Personeli)" },
                    { value: "admin", label: "admin (Yönetici)" },
                  ]}
                />
                <Button variant="secondary" className="w-full" onClick={() => setConfirmModal("role")}>
                  Rolü Güncelle
                </Button>
              </div>

              {acc.accountStatus !== "deleted" && (
                <Button variant="ghost" className="w-full text-[#F87171]" onClick={() => setConfirmModal("soft-delete")}>
                  Hesap Kapatma (Soft-Delete)
                </Button>
              )}
            </CardBody>
          </Card>
        )}
      </div>

      {actorRole === "admin" && (
        <Card>
          <CardHeader
            title="E-posta Adresi Güncelleme (Yeniden Doğrulama Zorunlu)"
            description="E-posta değiştirildiğinde hesap doğrulama beklemeye alınır ve açık oturumlar kapatılır."
          />
          <CardBody>
            <Form method="post" className="flex flex-col sm:flex-row gap-3 items-end max-w-xl">
              <input type="hidden" name="intent" value="change-email" />
              <div className="flex-1 w-full">
                <Input id="det-new-email" name="newEmail" type="email" label="Yeni E-posta Adresi" required />
              </div>
              <Button type="submit" variant="outline" loading={isSubmitting}>
                E-postayı Değiştir
              </Button>
            </Form>
          </CardBody>
        </Card>
      )}

      {/* Oturumlar, Projeler, İzin Kayıtları ve Audit Geçmişi */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader title={`Aktif Oturumlar (${detail.sessions.length})`} />
          <CardBody>
            <Table
              rowKey={(r) => r.id}
              data={detail.sessions}
              emptyFallback={<EmptyState title="Aktif oturum yok" description="Kullanıcının açık oturumu bulunmuyor." />}
              columns={[
                { key: "id", header: "Oturum", render: (r) => <span className="font-mono">{r.id.slice(0, 8)}</span> },
                { key: "exp", header: "Bitiş (TSİ)", render: (r) => formatDateTimeIstanbul(new Date(r.expiresAt).toISOString()) },
              ]}
            />
          </CardBody>
        </Card>

        <Card>
          <CardHeader title={`KVKK & Sözleşme Onayları (${detail.consents.length})`} />
          <CardBody>
            <Table
              rowKey={(r) => r.id}
              data={detail.consents}
              emptyFallback={<EmptyState title="Onay kaydı yok" description="Kayıtlı onay bulunmuyor." />}
              columns={[
                { key: "type", header: "Onay Türü", render: (r) => r.consentType },
                { key: "acc", header: "Durum", render: (r) => <Badge variant={r.accepted ? "success" : "neutral"}>{r.accepted ? "Onaylı" : "Hayır"}</Badge> },
                { key: "dt", header: "Tarih", render: (r) => formatDateTimeIstanbul(new Date(r.createdAt).toISOString()) },
              ]}
            />
          </CardBody>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader title="İlişkili Web Tasarım Projeleri" />
          <CardBody>
            <Table
              rowKey={(r) => r.id}
              data={detail.projects}
              emptyFallback={<EmptyState title="Proje yok" description="Bu müşteriye bağlı proje kaydı bulunmuyor." />}
              columns={[
                { key: "code", header: "Proje Kodu", render: (r) => <span className="font-mono">{r.projectCode}</span> },
                { key: "title", header: "Başlık", render: (r) => r.title },
                { key: "st", header: "Durum", render: (r) => <Badge variant="brand">{r.status}</Badge> },
              ]}
            />
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="İşlem Geçmişi (Audit Log)" />
          <CardBody>
            <Table
              rowKey={(r) => r.id}
              data={detail.auditLogs}
              emptyFallback={<EmptyState title="Kayıt yok" description="İşlem geçmişi bulunmuyor." />}
              columns={[
                { key: "act", header: "İşlem", render: (r) => <span className="font-mono">{r.action}</span> },
                { key: "desc", header: "Açıklama", render: (r) => r.description ?? "—" },
                { key: "dt", header: "Tarih", render: (r) => formatDateTimeIstanbul(new Date(r.createdAt).toISOString()) },
              ]}
            />
          </CardBody>
        </Card>
      </div>

      <Alert variant="info" title="Siparişler ve Destek Talepleri (Aşama 5–6)">
        Bu müşterinin Shopier siparişleri ve destek talepleri sonraki aşamalarda bu detay görünümüne
        bağlanacaktır.
      </Alert>

      {/* Onay Modalları */}
      <Modal
        open={confirmModal === "suspend"}
        onClose={() => setConfirmModal(null)}
        title="Hesabı Askıya Almayı Onayla"
        description="Askıya alınan hesap giriş yapamaz ve açık oturumları hemen iptal edilir."
      >
        <Form method="post" onSubmit={() => setConfirmModal(null)} className="space-y-4">
          <input type="hidden" name="intent" value="suspend" />
          <Textarea
            id="suspend-reason"
            name="reason"
            label="Askıya Alma Gerekçesi"
            required
            value={suspendReason}
            onChange={(e) => setSuspendReason(e.target.value)}
            placeholder="Gerekçe yazın (audit log'a kaydedilir)"
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirmModal(null)}>
              Vazgeç
            </Button>
            <Button type="submit" variant="danger">
              Askıya Almayı Onayla
            </Button>
          </div>
        </Form>
      </Modal>

      <Modal
        open={confirmModal === "soft-delete"}
        onClose={() => setConfirmModal(null)}
        title="Hesap Kapatma (Yasal Saklama Uyumlu)"
        description="İlişkili müşteri/sipariş/onay kayıtları silinmez; yalnızca hesap kapatılır ve oturumlar sonlandırılır."
      >
        <Form method="post" onSubmit={() => setConfirmModal(null)} className="space-y-4">
          <input type="hidden" name="intent" value="soft-delete" />
          <Textarea
            id="delete-reason"
            name="reason"
            label="Kapatma Gerekçesi"
            required
            value={deleteReason}
            onChange={(e) => setDeleteReason(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirmModal(null)}>
              Vazgeç
            </Button>
            <Button type="submit" variant="danger">
              Hesabı Kapat
            </Button>
          </div>
        </Form>
      </Modal>

      <Modal
        open={confirmModal === "role"}
        onClose={() => setConfirmModal(null)}
        title="Kullanıcı Rolünü Değiştir"
        description={`Kullanıcının rolü '${selectedRole}' olarak güncellenecek ve audit log'a yazılacaktır.`}
      >
        <Form method="post" onSubmit={() => setConfirmModal(null)} className="space-y-4">
          <input type="hidden" name="intent" value="change-role" />
          <input type="hidden" name="role" value={selectedRole} />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirmModal(null)}>
              Vazgeç
            </Button>
            <Button type="submit">Rol Değişikliğini Onayla</Button>
          </div>
        </Form>
      </Modal>
    </div>
  );
}
