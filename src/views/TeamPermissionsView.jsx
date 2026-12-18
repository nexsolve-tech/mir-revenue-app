import React, { useState, useEffect } from 'react';
import { ShieldCheck, Users, UserPlus, Check, AlertCircle } from 'lucide-react';
import { APP_MODULES } from '../data/initialData';
import { getEffectivePermissions } from '../utils/permissions';
import {
  normalizeAllowedDomains,
  isEmailAllowedByCompanyDomains,
  isPersonalEmailDomain
} from '../services/googleSheetsApi';
import SearchableSelect from '../components/SearchableSelect';

export default function TeamPermissionsView({
  users,
  roles,
  currentUser,
  onUpdateRolePermission,
  onUpdateUser,
  onAddUser,
  sheetConfig
}) {
  const perms = getEffectivePermissions(currentUser, roles, 'team_permissions');
  const [activeSubTab, setActiveSubTab] = useState('users'); // 'users' | 'roles'
  const [selectedRoleId, setSelectedRoleId] = useState('order_desk');
  const [selectedUserId, setSelectedUserId] = useState(users[1]?.id || users[0]?.id || '');

  const [showAddUser, setShowAddUser] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newRole, setNewRole] = useState('order_desk');
  const [userFormError, setUserFormError] = useState('');
  const [editingEmail, setEditingEmail] = useState('');
  const [editingPassword, setEditingPassword] = useState('');

  const allowedDomains = normalizeAllowedDomains(sheetConfig?.allowedDomains || ['mir-mosaic.com']);
  const enforceWhitelist = sheetConfig?.enforceDomainWhitelist !== false;

  const actions = [
    { key: 'create', label: 'Create (C)' },
    { key: 'read', label: 'Read (R)' },
    { key: 'update', label: 'Update (U)' },
    { key: 'delete', label: 'Delete (D)' }
  ];

  const roleList = Object.values(roles || {});
  const selectedRole = roles?.[selectedRoleId] || roleList[0];
  const selectedUser = users.find(u => u.id === selectedUserId) || users[0];

  useEffect(() => {
    setEditingEmail(selectedUser?.email || '');
    setEditingPassword(selectedUser?.password || '');
    setUserFormError('');
  }, [selectedUser?.id, selectedUser?.email, selectedUser?.password]);

  const validateCompanyEmail = (rawEmail) => {
    const cleaned = String(rawEmail || '').trim().toLowerCase();
    if (!cleaned || !cleaned.includes('@')) return 'Please enter a valid work email.';
    if (enforceWhitelist && isPersonalEmailDomain(cleaned)) {
      return 'Personal emails (@gmail.com, etc.) are blocked. Use one of your authorized company domains.';
    }
    if (enforceWhitelist && !isEmailAllowedByCompanyDomains(cleaned, allowedDomains)) {
      return `Email must belong to one of the configured company domains: ${allowedDomains.map(d => `@${d}`).join(', ')}.`;
    }
    return '';
  };

  const handleSaveSelectedUserEmail = () => {
    if (!perms.update || !selectedUser) return;
    const err = validateCompanyEmail(editingEmail);
    if (err) {
      setUserFormError(err);
      return;
    }
    setUserFormError('');
    onUpdateUser(selectedUser.id, { email: editingEmail.trim().toLowerCase() });
  };

  const handleSaveSelectedUserPassword = () => {
    if (!perms.update || !selectedUser) return;
    const cleanPwd = editingPassword.trim();
    if (cleanPwd.length < 4) {
      setUserFormError('Password must be at least 4 characters long.');
      return;
    }
    setUserFormError('');
    onUpdateUser(selectedUser.id, { password: cleanPwd });
  };

  const handleToggleUserModuleCustom = (user, moduleKey, useCustom) => {
    if (!perms.update) return;
    const roleDefault = roles?.[user.role]?.permissions?.[moduleKey] || {
      create: false,
      read: false,
      update: false,
      delete: false
    };
    const nextModulePerms = {
      ...(user.modulePermissions || {}),
      [moduleKey]: {
        ...(user.modulePermissions?.[moduleKey] || roleDefault),
        useCustom
      }
    };
    onUpdateUser(user.id, { modulePermissions: nextModulePerms });
  };

  const handleToggleUserAction = (user, moduleKey, actionKey, checked) => {
    if (!perms.update) return;
    const roleDefault = roles?.[user.role]?.permissions?.[moduleKey] || {
      create: false,
      read: false,
      update: false,
      delete: false
    };
    const currentMod = user.modulePermissions?.[moduleKey]?.useCustom
      ? user.modulePermissions[moduleKey]
      : { ...roleDefault, useCustom: true };

    const nextModulePerms = {
      ...(user.modulePermissions || {}),
      [moduleKey]: {
        ...currentMod,
        useCustom: true,
        [actionKey]: checked
      }
    };
    onUpdateUser(user.id, { modulePermissions: nextModulePerms });
  };

  const handleCreateUser = (e) => {
    e.preventDefault();
    if (!perms.create || !newName.trim() || !newEmail.trim()) return;
    const err = validateCompanyEmail(newEmail);
    if (err) {
      setUserFormError(err);
      return;
    }
    setUserFormError('');
    onAddUser({
      name: newName.trim(),
      email: newEmail.trim().toLowerCase(),
      password: newPassword.trim() || 'password123',
      title: newTitle.trim() || 'Team Member',
      role: newRole
    });
    setNewName('');
    setNewEmail('');
    setNewPassword('');
    setNewTitle('');
    setShowAddUser(false);
  };

  return (
    <div className="space-y-5">
      {/* Top Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Module & User CRUD Permission Matrix
            </h2>
            <p className="text-xs text-slate-500">
              Control Create, Read, Update, and Delete checkboxes by Role or override per individual User
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setActiveSubTab('users')}
              className={`rounded-md px-3 py-1.5 font-semibold transition-colors ${
                activeSubTab === 'users' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
              }`}
            >
              User-Based CRUD
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('roles')}
              className={`rounded-md px-3 py-1.5 font-semibold transition-colors ${
                activeSubTab === 'roles' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
              }`}
            >
              Role-Based CRUD
            </button>
          </div>

          {perms.create && (
            <button
              type="button"
              onClick={() => setShowAddUser(!showAddUser)}
              className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>Add User</span>
            </button>
          )}
        </div>
      </div>

      {enforceWhitelist && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50/40 px-4 py-2.5 text-xs text-indigo-900">
          <span>
            <strong>Authorized Company Domains:</strong> {allowedDomains.map(d => `@${d}`).join(', ')} (Personal @gmail.com blocked)
          </span>
          <span className="text-[11px] text-indigo-700">Edit domains in Fields &amp; Google Sheet</span>
        </div>
      )}

      {userFormError && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{userFormError}</span>
        </div>
      )}

      {/* Optional Add User Form */}
      {showAddUser && (
        <form onSubmit={handleCreateUser} className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 grid grid-cols-1 sm:grid-cols-6 gap-3 items-end">
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Full Name *</label>
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Rohan Patel"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Work Email *</label>
            <input
              type="email"
              required
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder={`user@${allowedDomains[0] || 'mir-mosaic.com'}`}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Login Password</label>
            <input
              type="text"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Default: password123"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Job Title</label>
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Returns Coordinator"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Base Role</label>
            <SearchableSelect
              multiple={false}
              allowAll={false}
              allLabel="Select Role..."
              options={roleList.map(r => ({ value: r.id, label: r.name }))}
              value={newRole}
              onChange={setNewRole}
            />
          </div>
          <div className="flex gap-2">
            <button type="submit" className="flex-1 rounded-lg bg-indigo-600 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700">
              Create
            </button>
            <button
              type="button"
              onClick={() => setShowAddUser(false)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* USER-BASED CRUD MATRIX */}
      {activeSubTab === 'users' && selectedUser && (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">
          {/* User List */}
          <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-1.5 h-fit">
            <div className="px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Team Users ({users.length})
            </div>
            {users.map(u => {
              const isSelected = u.id === selectedUser.id;
              const customCount = Object.values(u.modulePermissions || {}).filter(p => p?.useCustom).length;
              return (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => setSelectedUserId(u.id)}
                  className={`flex w-full items-center gap-2.5 rounded-lg p-2.5 text-left transition-colors ${
                    isSelected ? 'bg-indigo-50 border border-indigo-200' : 'hover:bg-slate-50 border border-transparent'
                  }`}
                >
                  <img src={u.avatar} alt={u.name} className="h-8 w-8 rounded-full object-cover shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-slate-900 truncate">{u.name}</div>
                    <div className="text-[10px] text-slate-500 truncate">{roles[u.role]?.name || u.role}</div>
                  </div>
                  {customCount > 0 && (
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                      {customCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* User Module CRUD Checkboxes */}
          <div className="lg:col-span-3 rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 bg-slate-50/70">
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-slate-900">{selectedUser.name}</h3>
                {perms.update ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <input
                      type="email"
                      value={editingEmail}
                      onChange={(e) => setEditingEmail(e.target.value)}
                      className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-800 focus:border-indigo-500 focus:outline-none w-56"
                    />
                    <button
                      type="button"
                      onClick={handleSaveSelectedUserEmail}
                      disabled={editingEmail.trim().toLowerCase() === (selectedUser.email || '').toLowerCase()}
                      className="rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-40"
                    >
                      Save Email
                    </button>
                    <input
                      type="text"
                      value={editingPassword}
                      onChange={(e) => setEditingPassword(e.target.value)}
                      placeholder="Set login password"
                      className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-800 focus:border-indigo-500 focus:outline-none w-36"
                    />
                    <button
                      type="button"
                      onClick={handleSaveSelectedUserPassword}
                      disabled={!editingPassword.trim() || editingPassword.trim() === (selectedUser.password || '')}
                      className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-40"
                    >
                      Save Password
                    </button>
                    <span className="text-[11px] text-slate-400">• {selectedUser.title}</span>
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-500">{selectedUser.email} • {selectedUser.title}</p>
                )}
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="font-medium text-slate-600">Assigned Base Role:</span>
                <div className="min-w-[180px]">
                  <SearchableSelect
                    compact
                    disabled={!perms.update}
                    multiple={false}
                    allowAll={false}
                    allLabel="Select Role..."
                    options={roleList.map(r => ({ value: r.id, label: r.name }))}
                    value={selectedUser.role}
                    onChange={(val) => onUpdateUser(selectedUser.id, { role: val })}
                  />
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="py-2.5 px-4">Module</th>
                    <th className="py-2.5 px-3 text-center">Mode</th>
                    {actions.map(a => (
                      <th key={a.key} className="py-2.5 px-3 text-center">{a.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {APP_MODULES.map(mod => {
                    const effective = getEffectivePermissions(selectedUser, roles, mod.key);
                    const isCustom = effective.source === 'user';

                    return (
                      <tr key={mod.key} className="hover:bg-slate-50/80">
                        <td className="py-2.5 px-4">
                          <div className="font-semibold text-slate-800">{mod.label}</div>
                          <div className="text-[10px] text-slate-400">{mod.group}</div>
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <button
                            type="button"
                            disabled={!perms.update}
                            onClick={() => handleToggleUserModuleCustom(selectedUser, mod.key, !isCustom)}
                            className={`rounded-md px-2 py-0.5 text-[10px] font-semibold border ${
                              isCustom
                                ? 'bg-amber-50 border-amber-200 text-amber-800'
                                : 'bg-slate-100 border-slate-200 text-slate-600'
                            }`}
                            title="Click to switch between Role Default and User Custom Override"
                          >
                            {isCustom ? 'Custom User' : 'Role Default'}
                          </button>
                        </td>
                        {actions.map(a => (
                          <td key={a.key} className="py-2.5 px-3 text-center">
                            <input
                              type="checkbox"
                              disabled={!perms.update}
                              checked={Boolean(effective[a.key])}
                              onChange={(e) =>
                                handleToggleUserAction(selectedUser, mod.key, a.key, e.target.checked)
                              }
                              className="h-4 w-4 rounded border-slate-300 text-indigo-600 cursor-pointer focus:ring-indigo-500"
                            />
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ROLE-BASED CRUD MATRIX */}
      {activeSubTab === 'roles' && selectedRole && (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">
          <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-1.5 h-fit">
            <div className="px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Roles ({roleList.length})
            </div>
            {roleList.map(r => (
              <button
                key={r.id}
                type="button"
                onClick={() => setSelectedRoleId(r.id)}
                className={`w-full rounded-lg p-2.5 text-left transition-colors ${
                  selectedRole.id === r.id
                    ? 'bg-indigo-50 border border-indigo-200'
                    : 'hover:bg-slate-50 border border-transparent'
                }`}
              >
                <div className="text-xs font-semibold text-slate-900">{r.name}</div>
                <div className="text-[10px] text-slate-500 line-clamp-2 mt-0.5">{r.description}</div>
              </button>
            ))}
          </div>

          <div className="lg:col-span-3 rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="border-b border-slate-200 px-5 py-3.5 bg-slate-50/70">
              <h3 className="text-sm font-bold text-slate-900">{selectedRole.name} — Default Module CRUD</h3>
              <p className="text-[11px] text-slate-500">{selectedRole.description}</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="py-2.5 px-4">Module</th>
                    {actions.map(a => (
                      <th key={a.key} className="py-2.5 px-3 text-center">{a.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {APP_MODULES.map(mod => {
                    const modPerm = selectedRole.permissions?.[mod.key] || {};
                    const isRootAdmin = selectedRole.id === 'admin';
                    return (
                      <tr key={mod.key} className="hover:bg-slate-50/80">
                        <td className="py-2.5 px-4">
                          <div className="font-semibold text-slate-800">{mod.label}</div>
                          <div className="text-[10px] text-slate-400">{mod.group}</div>
                        </td>
                        {actions.map(a => (
                          <td key={a.key} className="py-2.5 px-3 text-center">
                            <input
                              type="checkbox"
                              disabled={!perms.update || isRootAdmin}
                              checked={Boolean(modPerm[a.key])}
                              onChange={(e) =>
                                onUpdateRolePermission(selectedRole.id, mod.key, a.key, e.target.checked)
                              }
                              className="h-4 w-4 rounded border-slate-300 text-indigo-600 cursor-pointer disabled:opacity-60"
                            />
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
