export function emptyUserScope() {
  return { projectIds: [], siteIds: [] };
}

export function resolveSessionBootstrap(data) {
  if (!data?.user) return { authenticated: false, user: null, permissions: [], scope: emptyUserScope() };
  return {
    authenticated: true,
    user: data.user,
    permissions: Array.isArray(data.permissions) ? data.permissions : [],
    scope: {
      projectIds: Array.isArray(data.scope?.projectIds) ? data.scope.projectIds : [],
      siteIds: Array.isArray(data.scope?.siteIds) ? data.scope.siteIds : [],
    },
  };
}

export function classifySessionFailure(error) {
  return error?.response?.status === 401 ? 'unauthenticated' : 'unavailable';
}

export function protectedRouteDecision({ isLoading, isAuthenticated, sessionUnavailable, permissions }, requiredPermission, requiredAnyPermission) {
  if (isLoading) return 'loading';
  if (sessionUnavailable) return 'unavailable';
  if (!isAuthenticated) return 'unauthenticated';
  if (requiredPermission && !Array.isArray(permissions)) return 'forbidden';
  if (requiredPermission && !permissions.includes(requiredPermission)) return 'forbidden';
  if (requiredAnyPermission && (!Array.isArray(permissions) || !requiredAnyPermission.some((permission) => permissions.includes(permission)))) return 'forbidden';
  return 'allowed';
}

export function clearUserQueryData(queryClient) {
  queryClient?.clear?.();
}

export function clearUserSession({ queryClient, setUser, setPermissions, setScope, setSessionUnavailable }) {
  clearUserQueryData(queryClient);
  setUser?.(null);
  setPermissions?.([]);
  setScope?.(emptyUserScope());
  setSessionUnavailable?.(false);
}
