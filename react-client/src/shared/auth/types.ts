import type { PermissionCode } from './permissions';

type AccountStatus = 'ACTIVE' | 'WARNED' | 'SUSPENDED_READ_ONLY';

export type User = {
  id: number; email: string; fullName: string; role: string; active?: boolean; isActive?: boolean;
  accountStatus?: AccountStatus;
  suspensionScope?: "SCHOOL" | "SYSTEM" | null;
  suspensionReason?: string | null;
  suspendedUntil?: string | null;
  institutionId?: string | null; schoolId?: string | null; schoolName?: string | null;
  dateOfBirth?: string | null; lastLogin?: string | null; avatarUrl?: string | null;
  billingRequired?: boolean; mustChangePassword?: boolean;
  /** The day the school's plan begins, only while it is still to come. */
  planStartsOn?: string | null;
  /** Permission codes granted through user_permissions (STAFF: TEACH, DEPARTMENT_HEAD_PHYSICS; REVIEWER: CONTENT_EDIT, CONTENT_REVIEW). */
  permissions?: PermissionCode[];
};

export type LoginResponse = { token: string; user: User };