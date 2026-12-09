import { Outlet, useLocation } from "react-router";
import { CUSTOMER_MENU_ITEMS, DashboardLayout } from "~/components/layout";

export default function PanelLayout() {
  const { pathname } = useLocation();
  const activeItem = CUSTOMER_MENU_ITEMS.find((item) => item.to === pathname);

  return (
    <DashboardLayout
      mode="customer"
      pageTitle={activeItem?.label ?? "Müşteri Paneli"}
      items={CUSTOMER_MENU_ITEMS}
      headerBadge="DEMO MÜŞTERİ · M-100001"
    >
      <Outlet />
    </DashboardLayout>
  );
}
