/**
 * Resolves effective CRUD permissions for a user on a given module.
 * Supports:
 * 1) User-level custom CRUD checkboxes (if user has override enabled for that module)
 * 2) Role-level default CRUD checkboxes
 */
export function getEffectivePermissions(user, roles, moduleKey) {
  if (!user) {
    return { create: false, read: false, update: false, delete: false, source: 'none' };
  }

  // User-level override takes precedence when configured by Admin
  const userOverride = user.modulePermissions?.[moduleKey];
  if (userOverride && userOverride.useCustom) {
    return {
      create: Boolean(userOverride.create),
      read: Boolean(userOverride.read),
      update: Boolean(userOverride.update),
      delete: Boolean(userOverride.delete),
      source: 'user'
    };
  }

  const roleObj = roles?.[user.role];
  const rolePerm = roleObj?.permissions?.[moduleKey];
  if (rolePerm) {
    return {
      create: Boolean(rolePerm.create),
      read: Boolean(rolePerm.read),
      update: Boolean(rolePerm.update),
      delete: Boolean(rolePerm.delete),
      source: 'role'
    };
  }

  return { create: false, read: false, update: false, delete: false, source: 'default' };
}
