import type { UserRole } from '../types/crm';

export const ALL_ROLES: UserRole[] = ['staff', 'manager', 'admin', 'co_owner', 'owner'];

export const ROLE_LABELS: Record<UserRole, string> = {
  owner: 'Owner',
  co_owner: 'Co-Owner',
  admin: 'Admin',
  manager: 'Manager',
  staff: 'Staff',
};

export function formatRoleLabel(role?: string): string {
  if (!role) return '';
  return ROLE_LABELS[role as UserRole] || role.replace(/_/g, '-');
}

export function canManageUsersAndSettings(role?: UserRole): boolean {
  return role === 'owner' || role === 'co_owner' || role === 'admin';
}

export function canPermanentDelete(role?: UserRole): boolean {
  return role === 'owner' || role === 'co_owner' || role === 'admin';
}

export function canViewAllLeads(role?: UserRole): boolean {
  return role === 'owner' || role === 'co_owner' || role === 'admin' || role === 'manager';
}

export function canAssignLeads(role?: UserRole): boolean {
  return role === 'owner' || role === 'co_owner' || role === 'admin' || role === 'manager';
}

export function canSoftDelete(role?: UserRole): boolean {
  return role === 'owner' || role === 'co_owner' || role === 'admin' || role === 'manager';
}

export function canViewReports(role?: UserRole): boolean {
  return role === 'owner' || role === 'co_owner' || role === 'admin' || role === 'manager';
}

export function canViewStaffPerformance(role?: UserRole): boolean {
  return role === 'owner' || role === 'co_owner' || role === 'admin';
}

export function canViewOwnerDashboard(role?: UserRole): boolean {
  return role === 'owner' || role === 'co_owner' || role === 'admin';
}

export function canManageCustomers(role?: UserRole): boolean {
  return role === 'owner' || role === 'co_owner' || role === 'admin' || role === 'manager';
}
