import { Outlet, useLoaderData, useLocation, type LoaderFunctionArgs } from "react-router";
import { ADMIN_MENU_ITEMS, DashboardLayout } from "~/components/layout";
import { requireAdminContext, type AuthenticatedContext } from "~/server/auth/session";

export async function loader({ request }: LoaderFunctionArgs) {
  const adminContext = await requireAdminContext(request);
  return { adminContext };
}

export default function YonetimLayout() {
  const { adminContext } = useLoaderData<{ adminContext: AuthenticatedContext }>();
  const { pathname } = useLocation();
  const activeItem = ADMIN_MENU_ITEMS.find((item) => item.to === pathname);

  return (
    <DashboardLayout
      mode="admin"
      pageTitle={`Yönetim · ${activeItem?.label ?? "Genel Bakış"}`}
      sidebarSubtitle={`Yönetici: ${adminContext.user.email}`}
      items={ADMIN_MENU_ITEMS}
      headerBadge={`YÖNETİCİ · ${adminContext.user.name}`}
    >
      <Outlet context={adminContext} />
    </DashboardLayout>
  );
}
