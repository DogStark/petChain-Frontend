'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

interface User {
  id: string;
  name: string;
  email: string;
  role: string;
  status: 'active' | 'inactive' | 'suspended';
  createdAt: string;
}

interface RoleOption {
  value: string;
  label: string;
}

const ROLES: RoleOption[] = [
  { value: 'admin', label: 'Admin' },
  { value: 'vet', label: 'Veterinarian' },
  { value: 'owner', label: 'Pet Owner' },
  { value: 'staff', label: 'Staff' },
];

const STATUS_FILTERS: { value: string; label: string }[] = [
  { value: '', label: 'All statuses' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
  { value: 'suspended', label: 'Suspended' },
];

async function fetchUsers(params: URLSearchParams): Promise<User[]> {
  const res = await fetch(`/api/users?${params.toString()}`);
  if (!res.ok) throw new Error('Failed to load users');
  return (await res.json()) as User[];
}

async function updateUserRole(userId: string, role: string): Promise<void> {
  const res = await fetch(`/api/users/${encodeURIComponent(userId)}/role`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role }),
  });
  if (!res.ok) throw new Error('Failed to update role');
}

async function createAuditLog(adminId: string, userId: string, role: string, reason: string): Promise<void> {
  await fetch('/api/audit-logs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'role_change',
      adminId,
      userId,
      newRole: role,
      reason,
      createdAt: new Date().toISOString(),
    }),
  });
}

export default function AdminRolesPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [saving, setSaving] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [adminId, setAdminId] = useState('');

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (roleFilter) params.set('role', roleFilter);
      if (statusFilter) params.set('status', statusFilter);
      if (dateFilter) params.set('createdAfter', dateFilter);
      const data = await fetchUsers(params);
      setUsers(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load users');
    } finally {
      setLoading(false);
    }
  }, [roleFilter, statusFilter, dateFilter]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      if (roleFilter && u.role !== roleFilter) return false;
      if (statusFilter && u.status !== statusFilter) return false;
      if (dateFilter && new Date(u.createdAt) < new Date(dateFilter)) return false;
      return true;
    });
  }, [users, roleFilter, statusFilter, dateFilter]);

  const handleChangeRole = async (user: User, newRole: string) => {
    if (newRole === user.role) return;
    if (!adminId) {
      setMessage({ kind: 'err', text: 'Enter your admin ID to confirm the role change.' });
      return;
    }
    setSaving((prev) => new Set([...prev, user.id]));
    setMessage(null);
    try {
      await updateUserRole(user.id, newRole);
      await createAuditLog(adminId, user.id, newRole, 'Role assigned/revoked via admin panel');
      setUsers((prev) => prev.map((u) => (u.id === user.id ? { ...u, role: newRole } : u)));
      setMessage({ kind: 'ok', text: `${user.name}'s role updated to ${newRole}.` });
    } catch (err) {
      setMessage({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to update role.',
      });
    } finally {
      setSaving((prev) => {
        const next = new Set(prev);
        next.delete(user.id);
        return next;
      });
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6 p-4">
      <div>
        <h1 className="text-2xl font-semibold text-white">Admin — Role Management</h1>
        <p className="text-sm text-slate-400 mt-1">
          Assign and revoke roles per user. Every change creates an audit log
          entry with admin identity and reason.
        </p>
      </div>

      {message && (
        <div
          className={`rounded-lg border px-3 py-2 text-sm ${
            message.kind === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
              : 'bg-rose-500/10 border-rose-500/20 text-rose-400'
          }`}
        >
          {message.text}
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-rose-500/20 bg-rose-500/5 px-3 py-2 text-sm text-rose-400">
          {error}
        </div>
      )}

      <div className="bg-[#161E22] border border-[#2A3338] rounded-xl p-4 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex-1 min-w-0">
            <label className="text-xs text-slate-400 uppercase tracking-wider block mb-1">
              Admin identity (for audit log)
            </label>
            <input
              value={adminId}
              onChange={(e) => setAdminId(e.target.value)}
              placeholder="Your admin ID"
              className="w-full bg-[#0A0F11] border border-[#2A3338] rounded-lg px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-[#33C5E0]"
            />
          </div>
          <div className="flex gap-2">
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="bg-[#0A0F11] border border-[#2A3338] rounded-lg px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-[#33C5E0]"
            >
              <option value="">Filter by role</option>
              {ROLES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="bg-[#0A0F11] border border-[#2A3338] rounded-lg px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-[#33C5E0]"
            >
              {STATUS_FILTERS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="bg-[#0A0F11] border border-[#2A3338] rounded-lg px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-[#33C5E0]"
              placeholder="Registration date"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#2A3338]">
                <th className="pb-3 text-xs text-slate-400 uppercase font-medium">User</th>
                <th className="pb-3 text-xs text-slate-400 uppercase font-medium">Role</th>
                <th className="pb-3 text-xs text-slate-400 uppercase font-medium">Status</th>
                <th className="pb-3 text-xs text-slate-400 uppercase font-medium">Registered</th>
                <th className="pb-3 text-xs text-slate-400 uppercase font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    Loading users…
                  </td>
                </tr>
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    No users found.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((user) => (
                  <tr key={user.id} className="border-b border-[#2A3338]/50">
                    <td className="py-4">
                      <div className="font-medium text-slate-200">{user.name}</div>
                      <div className="text-xs text-slate-500 font-mono">{user.email}</div>
                    </td>
                    <td className="py-4">
                      <span className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium ${
                        user.role === 'admin'
                          ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                          : user.role === 'vet'
                          ? 'bg-blue-500/10 text-blue-400 border border-blue-500/20'
                          : 'bg-slate-500/10 text-slate-400 border border-slate-500/20'
                      }`}>
                        {user.role}
                      </span>
                    </td>
                    <td className="py-4">
                      <span className={`text-xs font-medium ${
                        user.status === 'active'
                          ? 'text-emerald-400'
                          : user.status === 'suspended'
                          ? 'text-rose-400'
                          : 'text-slate-500'
                      }`}>
                        {user.status}
                      </span>
                    </td>
                    <td className="py-4 text-xs text-slate-500 font-mono">
                      {new Date(user.createdAt).toLocaleDateString()}
                    </td>
                    <td className="py-4 text-right">
                      {ROLES.map((r) => (
                        <button
                          key={r.value}
                          onClick={() => handleChangeRole(user, r.value)}
                          disabled={
                            r.value === user.role ||
                            saving.has(user.id) ||
                            !adminId
                          }
                          className={`px-2.5 py-1.5 rounded text-xs font-medium border transition-colors ${
                            r.value === user.role
                              ? 'bg-[#2A3338] text-slate-500 border-transparent cursor-default'
                              : saving.has(user.id)
                              ? 'bg-[#2A3338]/50 text-slate-600 border-transparent cursor-not-allowed opacity-50'
                              : 'bg-[#0A0F11] text-[#33C5E0] border-[#33C5E0]/30 hover:bg-[#33C5E0]/10'
                          }`}
                        >
                          {r.label}
                        </button>
                      ))}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <p className="text-[10px] text-slate-500">
          Role changes are immediately effective and create an audit log entry
          recording the admin identity, target user, new role, and reason.
        </p>
      </div>
    </div>
  );
}
