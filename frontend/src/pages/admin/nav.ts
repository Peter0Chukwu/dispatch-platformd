import type { NavItem } from "../../layouts/PortalShell";

/**
 * ADMIN NAVIGATION
 *
 * Items are hidden when the signed-in role lacks the permission the destination
 * screen needs — hiding is courtesy, not security; the API refuses the request
 * anyway. Keeping the mapping in one place means a new screen cannot forget it.
 */
const ALL: Array<NavItem & { permission?: string }> = [
  { to: "/admin", label: "Overview", permission: "dashboard:read" },
  { to: "/admin/dispatch", label: "Dispatch board", permission: "delivery:read" },
  { to: "/admin/map", label: "Operations map", permission: "tracking:read" },
  { to: "/admin/deliveries", label: "Deliveries", permission: "delivery:read" },
  { to: "/admin/riders", label: "Riders", permission: "rider:read" },
  { to: "/admin/customers", label: "Customers", permission: "customer:read" },
  { to: "/admin/finance", label: "Finance", permission: "finance:read" },
  {
    to: "/admin/finance/cash-payments",
    label: "Commission payments",
    permission: "finance:read",
  },
  { to: "/admin/reports", label: "Reports", permission: "report:generate" },
  { to: "/admin/pricing", label: "Pricing", permission: "pricing:read" },
  { to: "/admin/locations", label: "Saved places", permission: "settings:read" },
  { to: "/admin/staff", label: "Staff & roles", permission: "staff:read" },
  { to: "/admin/audit", label: "Audit trail", permission: "audit:read" },
  // No permission: everybody can change their own picture, name and password.
  { to: "/admin/settings", label: "Settings" },
];

export function adminNav(
  hasPermission: (permission: string) => boolean,
): NavItem[] {
  return ALL.filter(
    (item) => !item.permission || hasPermission(item.permission),
  ).map(({ permission, ...item }) => item);
}
