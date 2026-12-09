import { count } from "drizzle-orm";
import { useLoaderData, type LoaderFunctionArgs } from "react-router";
import { Alert, Badge, Card, CardBody, CardHeader, Table } from "~/components/ui";
import { buildPageMeta } from "~/lib/seo";
import { requireManagementContext } from "~/server/auth/session";
import { getLocalDatabase } from "~/server/db/client";
import { roles, users } from "~/server/db/schema";

export function meta() {
  return buildPageMeta({
    title: "Yönetim · Kullanıcı Yetkileri",
    description: "Customer, Support ve Admin rolleri için sunucu tarafı yetki matrisi.",
    path: "/yonetim/yetkiler",
    noIndex: true,
  });
}

interface PermissionMatrixRow {
  operation: string;
  customer: string;
  support: string;
  admin: string;
}

const PERMISSION_MATRIX_ROWS: PermissionMatrixRow[] = [
  { operation: "Kendi profilini görüntüleme", customer: "Evet", support: "Evet", admin: "Evet" },
  {
    operation: "Müşteri listesini görüntüleme",
    customer: "Hayır",
    support: "Yetki verilirse",
    admin: "Evet",
  },
  {
    operation: "Müşteri hesabını askıya alma / durum yönetimi",
    customer: "Hayır",
    support: "Hayır",
    admin: "Evet",
  },
  {
    operation: "Destek taleplerini yönetme",
    customer: "Kendi talepleri",
    support: "Evet",
    admin: "Evet",
  },
  {
    operation: "Randevu yönetme",
    customer: "Kendi randevuları",
    support: "Evet",
    admin: "Evet",
  },
  { operation: "Paket fiyatlarını değiştirme", customer: "Hayır", support: "Hayır", admin: "Evet" },
  { operation: "Proje durumlarını yönetme", customer: "Hayır", support: "Hayır", admin: "Evet" },
  { operation: "Kullanıcı rolünü değiştirme", customer: "Hayır", support: "Hayır", admin: "Evet" },
  { operation: "Sistem ayarlarını değiştirme", customer: "Hayır", support: "Hayır", admin: "Evet" },
  {
    operation: "İşlem kayıtlarını görüntüleme",
    customer: "Hayır",
    support: "Sınırlı",
    admin: "Evet",
  },
];

export async function loader({ request }: LoaderFunctionArgs) {
  await requireManagementContext(request);
  const { db } = getLocalDatabase();

  const roleDefinitions = await db.select().from(roles);
  const roleDistribution = await db
    .select({ role: users.role, total: count() })
    .from(users)
    .groupBy(users.role);

  const countMap = new Map(roleDistribution.map((r) => [r.role, r.total]));
  const summaryRows = roleDefinitions.map((r) => ({
    ...r,
    userCount: countMap.get(r.code) ?? 0,
  }));

  return { summaryRows };
}

export default function YonetimYetkilerPage() {
  const { summaryRows } = useLoaderData<typeof loader>();

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-[var(--color-text)]">Rol ve Yetki Matrisi</h2>
        <p className="text-sm text-[var(--color-text-muted)]">
          Tek yetki otoritesi: sunucu tarafında <span className="font-mono">users.role</span> +{" "}
          <span className="font-mono">rbac.ts</span>. Public kayıt ekranı her zaman{" "}
          <span className="font-mono">customer</span> rolü atar.
        </p>
      </div>

      <Alert variant="info" title="Güvenlik ve İlk Yönetici Oluşturma">
        İlk yönetici hesabı kaynak koda parola yazılmadan yalnızca sunucu tarafı CLI bootstrap
        komutu veya veritabanı yönetici işlemi ile oluşturulur. Rol değişiklikleri{" "}
        <a href="/yonetim/musteriler" className="underline text-[var(--color-primary)]">
          Müşteri Detayı
        </a>{" "}
        ekranından yalnızca Admin tarafından yapılır.
      </Alert>

      <Card>
        <CardHeader title="Veritabanı Rol Özeti" />
        <CardBody>
          <Table
            rowKey={(r) => r.code}
            data={summaryRows}
            columns={[
              {
                key: "code",
                header: "Rol Kodu",
                render: (r) => <Badge variant={r.code === "admin" ? "brand" : "neutral"}>{r.code}</Badge>,
              },
              { key: "name", header: "Açıklama", render: (r) => r.name },
              { key: "count", header: "Kullanıcı Sayısı", render: (r) => String(r.userCount) },
            ]}
          />
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Sunucu Tarafı İzin Matrisi" />
        <CardBody>
          <Table
            rowKey={(r) => r.operation}
            data={PERMISSION_MATRIX_ROWS}
            columns={[
              { key: "op", header: "İşlem", render: (r) => <span className="font-medium">{r.operation}</span> },
              { key: "cust", header: "Customer", render: (r) => r.customer },
              { key: "sup", header: "Support", render: (r) => r.support },
              {
                key: "adm",
                header: "Admin",
                render: (r) => <span className="text-[var(--color-primary)] font-medium">{r.admin}</span>,
              },
            ]}
          />
        </CardBody>
      </Card>
    </div>
  );
}
