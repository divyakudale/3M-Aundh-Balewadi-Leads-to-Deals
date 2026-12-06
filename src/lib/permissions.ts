import type { UserRole } from '../types/crm';

export function canManageUsersAndSettings(role?: UserRole): boolean {
  return role === 'owner';
}

export function canPermanentDelete(role?: UserRole): boolean {
  return role === 'owner';
}

export function canViewAllLeads(role?: UserRole): boolean {
  return role === 'owner' || role === 'manager';
}

export function canAssignLeads(role?: UserRole): boolean {
  return role === 'owner' || role === 'manager';
}

export function canSoftDelete(role?: UserRole): boolean {
  return role === 'owner' || role === 'manager';
}

export function canViewReports(role?: UserRole): boolean {
  return role === 'owner' || role === 'manager';
}

export function canViewStaffPerformance(role?: UserRole): boolean {
  return role === 'owner';
}

export function canViewOwnerDashboard(role?: UserRole): boolean {
  return role === 'owner';
}

export function canManageCustomers(role?: UserRole): boolean {
  return role === 'owner' || role === 'manager';
}
