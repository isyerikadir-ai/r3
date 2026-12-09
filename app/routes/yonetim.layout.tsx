import { Outlet, useLocation } from "react-router";
import { ADMIN_MENU_ITEMS, DashboardLayout } from "~/components/layout";

export default function YonetimLayout() {
  const { pathname } = useLocation();
  const activeItem = ADMIN_MENU_ITEMS.find((item) => item.to === pathname);

  return (
    <DashboardLayout
      mode="admin"
      pageTitle={`Yönetim · ${activeItem?.label ?? "Genel Bakış"}`}
      items={ADMIN_MENU_ITEMS}
      headerBadge="YÖNETİCİ ÖNİZLEME · DEMO"
    >
      <Outlet />
    </DashboardLayout>
  );
}
