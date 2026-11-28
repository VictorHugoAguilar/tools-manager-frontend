export interface AuthUser {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  profileImage: string;
  roleId: string;
  roleName: string;
  isActive: boolean;
  permissions: string[];
  secureAdministration?: boolean;
  modulePermissionsEnabled?: boolean;
}

export interface UserListItem extends Omit<AuthUser, 'permissions'> {
  createdAt: string;
}

export interface UserListResponse {
  users: UserListItem[];
  total: number;
  page: number;
  limit: number;
  pages: number;
  roleCounts: Record<string, number>;
}

export interface UserRole {
  id: string;
  name: string;
  permissions: string[];
  description?: string;
  active?: boolean;
}

export type ModuleException = 'allow' | 'deny';

export interface AvailablePermission {
  id: string;
  description: string;
}

export interface ApplicationModule {
  id: string;
  name: string;
  description: string;
  icon: string;
  route: string;
  category: string;
  permission: string;
  active: boolean;
  defaultVisible: boolean;
  legacyRestricted: boolean;
}

export interface NavigationItem extends Omit<ApplicationModule, 'permission'> {
  permission: string | null;
}

export interface UserProfilePayload {
  firstName: string;
  lastName: string;
}

export interface AdminUserPayload extends UserProfilePayload {
  email: string;
  roleId: string;
  isActive: boolean;
  password?: string;
}
