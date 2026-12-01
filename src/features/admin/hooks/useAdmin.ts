import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { authService } from "@/features/auth/services/auth.service";
import type { InviteClinicianInput } from "@/features/auth/schemas/auth.schemas";
import { adminService } from "../services/admin.service";
import type {
  ListAuditEventsParams,
  ListUsersParams,
  UpdatableUserStatus,
  UserUpdatePayload,
} from "../types";

export const adminQueryKeys = {
  all: ["admin"] as const,
  users: () => [...adminQueryKeys.all, "users"] as const,
  usersList: (params: ListUsersParams = {}) =>
    [...adminQueryKeys.users(), "list", params] as const,
  userDetails: () => [...adminQueryKeys.users(), "detail"] as const,
  userDetail: (userId: string) => [...adminQueryKeys.userDetails(), userId] as const,
  roles: () => [...adminQueryKeys.all, "roles"] as const,
  rolesList: (page = 1, size = 50) => [...adminQueryKeys.roles(), { page, size }] as const,
  permissions: () => [...adminQueryKeys.all, "permissions"] as const,
  permissionsList: (page = 1, size = 50) =>
    [...adminQueryKeys.permissions(), { page, size }] as const,
  audit: () => [...adminQueryKeys.all, "audit"] as const,
  auditEvents: (params: ListAuditEventsParams = {}) =>
    [...adminQueryKeys.audit(), "events", params] as const,
  userAuditEvents: (userId: string, page = 1, size = 15) =>
    [...adminQueryKeys.audit(), "user", userId, { page, size }] as const,
};

export function useAdminUsersListQuery(
  params: ListUsersParams = {},
  options?: { enabled?: boolean }
) {
  return useQuery({
    queryKey: adminQueryKeys.usersList(params),
    queryFn: () => adminService.listUsers(params),
    enabled: options?.enabled ?? true,
  });
}

export function useAdminUserDetailQuery(
  userId: string,
  options?: { enabled?: boolean; retry?: boolean | number }
) {
  return useQuery({
    queryKey: adminQueryKeys.userDetail(userId),
    queryFn: () => adminService.getUser(userId),
    enabled: Boolean(userId) && (options?.enabled ?? true),
    ...(options?.retry !== undefined ? { retry: options.retry } : {}),
  });
}

export function useRolesCatalogQuery(
  page = 1,
  size = 50,
  options?: { staleTime?: number; enabled?: boolean }
) {
  return useQuery({
    queryKey: adminQueryKeys.rolesList(page, size),
    queryFn: () => adminService.listRoles(page, size),
    enabled: options?.enabled ?? true,
    ...(options?.staleTime !== undefined ? { staleTime: options.staleTime } : {}),
  });
}

export function usePermissionsCatalogQuery(
  page = 1,
  size = 50,
  options?: { staleTime?: number; enabled?: boolean }
) {
  return useQuery({
    queryKey: adminQueryKeys.permissionsList(page, size),
    queryFn: () => adminService.listPermissions(page, size),
    enabled: options?.enabled ?? true,
    ...(options?.staleTime !== undefined ? { staleTime: options.staleTime } : {}),
  });
}

export function useAuditEventsQuery(
  params: ListAuditEventsParams = {},
  options?: { enabled?: boolean }
) {
  return useQuery({
    queryKey: adminQueryKeys.auditEvents(params),
    queryFn: () => adminService.listAuditEvents(params),
    enabled: options?.enabled ?? true,
  });
}

export function useUserAuditEventsQuery(
  userId: string,
  options?: { page?: number; size?: number; enabled?: boolean }
) {
  const page = options?.page ?? 1;
  const size = options?.size ?? 15;

  return useQuery({
    queryKey: adminQueryKeys.userAuditEvents(userId, page, size),
    queryFn: () =>
      adminService.listAuditEvents({
        page,
        size,
        target_user_id: userId,
      }),
    enabled: Boolean(userId) && (options?.enabled ?? true),
  });
}

export function useUpdateAdminUserMutation(userId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: UserUpdatePayload) => adminService.updateUser(userId, payload),
    onSuccess: (updated) => {
      queryClient.setQueryData(adminQueryKeys.userDetail(userId), updated);
      queryClient.invalidateQueries({ queryKey: adminQueryKeys.users() });
    },
  });
}

export function useUpdateAdminUserStatusMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ userId, status }: { userId: string; status: UpdatableUserStatus }) =>
      adminService.updateUserStatus(userId, { status }),
    onSuccess: (updated) => {
      queryClient.setQueryData(adminQueryKeys.userDetail(updated.id), updated);
      queryClient.invalidateQueries({ queryKey: adminQueryKeys.users() });
      queryClient.invalidateQueries({ queryKey: adminQueryKeys.audit() });
    },
  });
}

export function useAssignUserRoleMutation(userId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (roleCode: string) => adminService.assignUserRole(userId, roleCode),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: adminQueryKeys.userDetail(userId) });
      queryClient.invalidateQueries({ queryKey: adminQueryKeys.users() });
      queryClient.invalidateQueries({ queryKey: adminQueryKeys.audit() });
    },
  });
}

export function useRevokeUserRoleMutation(userId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (roleCode: string) => adminService.revokeUserRole(userId, roleCode),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: adminQueryKeys.userDetail(userId) });
      queryClient.invalidateQueries({ queryKey: adminQueryKeys.users() });
      queryClient.invalidateQueries({ queryKey: adminQueryKeys.audit() });
    },
  });
}

export interface InviteClinicianResult {
  email: string;
  token?: string;
  expiresAt?: string;
  roleAssignmentFailed: boolean;
}

export function useInviteClinicianMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: InviteClinicianInput): Promise<InviteClinicianResult> => {
      const response = await authService.inviteAccount({
        email: data.email,
        first_name: data.first_name,
        last_name: data.last_name,
        role_code: data.role_code,
      });

      const responseData = response.data as
        | {
            user_id?: string;
            activation_token?: string;
            invitation_token?: string;
            expires_at?: string;
          }
        | undefined;

      let roleAssignmentFailed = false;
      if (responseData?.user_id && data.role_code) {
        try {
          await adminService.assignUserRole(responseData.user_id, data.role_code);
        } catch {
          roleAssignmentFailed = true;
        }
      }

      return {
        email: data.email,
        token: responseData?.activation_token || responseData?.invitation_token,
        expiresAt: responseData?.expires_at,
        roleAssignmentFailed,
      };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: adminQueryKeys.users() });
      queryClient.invalidateQueries({ queryKey: adminQueryKeys.audit() });
    },
  });
}
