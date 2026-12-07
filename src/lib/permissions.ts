import type { UserRole } from '../types/crm';

export const ALL_ROLES: UserRole[] = ['staff', 'manager', 'admin', 'co_owner', 'owner'];

export const ROLE_LABELS: Record<UserRole, string> = {
  owner: 'Owner',
  co_owner: 'Co-Owner',
  admin: 'Admin',
  manager: 'Manager',
  staff: 'Staff',
};

export function normalizeRole(role?: string): UserRole | '' {
  const cleaned = String(role || '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  if (
    cleaned === 'owner' ||
    cleaned === 'co_owner' ||
    cleaned === 'admin' ||
    cleaned === 'manager' ||
    cleaned === 'staff'
  ) {
    return cleaned;
  }
  return '';
}

export function formatRoleLabel(role?: string): string {
  if (!role) return '';
  const norm = normalizeRole(role);
  return (norm && ROLE_LABELS[norm]) || role.replace(/_/g, '-');
}

export function canManageUsersAndSettings(role?: UserRole | string): boolean {
  const r = normalizeRole(role);
  return r === 'owner' || r === 'co_owner' || r === 'admin';
}

export function canPermanentDelete(role?: UserRole | string): boolean {
  const r = normalizeRole(role);
  return r === 'owner' || r === 'co_owner' || r === 'admin';
}

export function canViewAllLeads(role?: UserRole | string): boolean {
  const r = normalizeRole(role);
  return r === 'owner' || r === 'co_owner' || r === 'admin' || r === 'manager';
}

export function canAssignLeads(role?: UserRole | string): boolean {
  const r = normalizeRole(role);
  return r === 'owner' || r === 'co_owner' || r === 'admin' || r === 'manager';
}

export function canSoftDelete(role?: UserRole | string): boolean {
  const r = normalizeRole(role);
  return r === 'owner' || r === 'co_owner' || r === 'admin' || r === 'manager';
}

export function canViewReports(role?: UserRole | string): boolean {
  const r = normalizeRole(role);
  return r === 'owner' || r === 'co_owner' || r === 'admin' || r === 'manager';
}

export function canViewStaffPerformance(role?: UserRole | string): boolean {
  const r = normalizeRole(role);
  return r === 'owner' || r === 'co_owner' || r === 'admin';
}

export function canViewOwnerDashboard(role?: UserRole | string): boolean {
  const r = normalizeRole(role);
  return r === 'owner' || r === 'co_owner' || r === 'admin';
}

export function canManageCustomers(role?: UserRole | string): boolean {
  const r = normalizeRole(role);
  return r === 'owner' || r === 'co_owner' || r === 'admin' || r === 'manager';
}
