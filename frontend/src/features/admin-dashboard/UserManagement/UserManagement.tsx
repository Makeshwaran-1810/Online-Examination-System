import React, { useRef, useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { Badge } from '../../../components/Badge/Badge';
import Modal from '../../../components/Modal/Modal';
import { Card, CardHead, Button, Field, Input } from '../../../components/ui';
import Register, { type RegisterFormValues } from '../../auth/Register/Register';
import {
  downloadUserTemplate,
  parseUserWorkbook,
  type ParsedUsersResult,
  type ParsedUserRow,
} from '../../../utils/bulkUsers';
import {
  createUser,
  bulkCreateUsers,
  updateUser,
  deleteUser,
  setEditPermission,
  setUserStatus,
  fetchStudents,
  fetchFaculty,
} from '../../../services/userService';
import type { User, ApiResult } from '../../../types';

interface UserManagementProps {
  role: 'student' | 'faculty';
}

/**
 * Head Admin → Manage Faculty / Manage Students. Registration happens here (or via bulk Excel) — no public sign-up elsewhere in the app. Credentials
 * emails are sent server-side on account creation.
 */
export default function UserManagement({ role }: UserManagementProps) {
  const { state, dispatch } = useAuth();
  const { users, deleteUserId, addUserModal, bulkUserRole, bulkUserResult } = state;
  const [search, setSearch] = useState('');
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [editForm, setEditForm] = useState({
    name: '',
    email: '',
    roll: '',
    branch: '',
    dept: '',
    subject: '',
  });
  const [editError, setEditError] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [permBusy, setPermBusy] = useState(false);
  const [statusBusyId, setStatusBusyId] = useState<number | null>(null);

  const isStudent = role === 'student';
  const allOfRole = users.filter(u => u.role === role);
  const list = allOfRole.filter(
    u =>
      u.name.toLowerCase().includes(search.toLowerCase()) ||
      u.email.toLowerCase().includes(search.toLowerCase()),
  );
  const enabledCount = allOfRole.filter(u => u.canEditProfile).length;

  const replaceUser = (updated: User) =>
    dispatch({
      type: 'SET',
      payload: { users: users.map(u => (u.id === updated.id ? updated : u)) },
    });

  const createOne = async (user: RegisterFormValues) => {
    const res = await createUser(user);
    if (!res.success) return res;
    dispatch({ type: 'SET', payload: { users: [...users, res.user], addUserModal: null } });
    return res;
  };

  const startEdit = (u: User) => {
    setEditError('');
    setEditingUser(u);
    setEditForm({
      name: u.name,
      email: u.email,
      roll: u.roll || '',
      branch: u.branch || '',
      dept: u.dept || '',
      subject: u.subject || '',
    });
  };

  const saveEdit = async () => {
    if (!editingUser) return;
    const name = editForm.name.trim();
    const email = editForm.email.trim().toLowerCase();
    if (!name || !email) {
      setEditError('Name and email are required.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setEditError('Enter a valid email address.');
      return;
    }
    if (users.some(u => u.id !== editingUser.id && u.email.toLowerCase() === email)) {
      setEditError('That email is already used by another account.');
      return;
    }
    setEditSaving(true);
    setEditError('');
    const res = await updateUser(editingUser.id, {
      name,
      email,
      ...(isStudent
        ? { roll: editForm.roll.trim(), branch: editForm.branch.trim() }
        : { dept: editForm.dept.trim(), subject: editForm.subject.trim() }),
    });
    setEditSaving(false);
    if (!res.success) {
      setEditError(res.error || 'Could not save changes.');
      return;
    }
    replaceUser(res.user);
    setEditingUser(null);
  };

  const toggleSelect = (id: number) =>
    setSelectedIds(ids => (ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]));
  const allVisibleSelected = list.length > 0 && list.every(u => selectedIds.includes(u.id));
  const toggleSelectAllVisible = () =>
    setSelectedIds(
      allVisibleSelected
        ? selectedIds.filter(id => !list.some(u => u.id === id))
        : [...new Set([...selectedIds, ...list.map(u => u.id)])],
    );

  const setPermission = async (ids: number[] | null, canEdit: boolean) => {
    const targetIds = ids || allOfRole.map(u => u.id);
    setPermBusy(true);
    const results = await Promise.all(targetIds.map(id => setEditPermission(id, canEdit)));
    setPermBusy(false);
    const failed = results.filter(r => !r.success).length;
    if (failed > 0) alert(`${failed} update(s) failed — please retry.`);
    const updatedById = new Map(
      results
        .filter((r): r is { success: true; user: User } => r.success)
        .map(r => [r.user.id, r.user]),
    );
    dispatch({
      type: 'SET',
      payload: { users: users.map(u => updatedById.get(u.id) || u) },
    });
  };
  const setPermissionForOne = (id: number, canEdit: boolean) => setPermission([id], canEdit);
  const setPermissionForSelected = (canEdit: boolean) => {
    setPermission(selectedIds, canEdit);
    setSelectedIds([]);
  };
  const setPermissionForAll = (canEdit: boolean) => setPermission(null, canEdit);

  // Deactivates/reactivates an account — blocks sign-in without deleting any records.
  const toggleStatus = async (u: User) => {
    setStatusBusyId(u.id);
    const res = await setUserStatus(u.id, u.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE');
    setStatusBusyId(null);
    if (!res.success) {
      alert(res.error || 'Could not update account status.');
      return;
    }
    replaceUser(res.user);
  };

  const confirmDelete = async () => {
    if (deleteUserId === null) return;
    setDeleting(true);
    setDeleteError('');
    const res = await deleteUser(deleteUserId);
    setDeleting(false);
    if (!res.success) {
      setDeleteError(res.error || 'Could not delete this account.');
      return;
    }
    dispatch({
      type: 'SET',
      payload: { users: users.filter(u => u.id !== deleteUserId), deleteUserId: null },
    });
  };

  return (
    <div>
      <Card>
        <CardHead
          title={isStudent ? 'Manage Students' : 'Manage Faculty'}
          subtitle={`${list.length} registered · ${enabledCount} can edit their own profile · ${allOfRole.length - enabledCount} locked`}
          action={
            <div className="flex gap-2 flex-wrap">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => dispatch({ type: 'SET', payload: { bulkUserRole: role } })}
              >
                <i className="ti ti-table-import" aria-hidden="true" />
                Bulk Upload (Excel)
              </Button>
              <Button
                size="sm"
                variant="primary"
                onClick={() => dispatch({ type: 'SET', payload: { addUserModal: role } })}
              >
                <i className="ti ti-plus" aria-hidden="true" />
                Add {isStudent ? 'Student' : 'Faculty'}
              </Button>
            </div>
          }
        />

        <div className="bg-surface-2 border border-line rounded-lg px-3.5 py-2.5 mb-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="text-xs text-muted flex items-start sm:items-center gap-2">
            <i className="ti ti-lock text-sm text-secondary shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
            <span>
              Editing permission decides whether a {isStudent ? 'student' : 'faculty member'} can edit their own profile details. Locked by default.
            </span>
          </div>
          <div className="flex gap-1.5 flex-wrap shrink-0">
            <Button size="sm" variant="success" disabled={permBusy} onClick={() => setPermissionForAll(true)}>
              <i className="ti ti-lock-open" aria-hidden="true" />
              Enable for All
            </Button>
            <Button size="sm" variant="warning" disabled={permBusy} onClick={() => setPermissionForAll(false)}>
              <i className="ti ti-lock" aria-hidden="true" />
              Lock All
            </Button>
          </div>
        </div>

        {selectedIds.length > 0 && (
          <div className="bg-primary-light border border-[rgba(112,31,59,0.22)] rounded-lg px-3.5 py-2.5 mb-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="text-[12.5px] font-semibold text-primary">
              {selectedIds.length} account{selectedIds.length !== 1 ? 's' : ''} selected
            </div>
            <div className="flex gap-1.5 flex-wrap">
              <Button size="sm" variant="success" disabled={permBusy} onClick={() => setPermissionForSelected(true)}>
                <i className="ti ti-lock-open" aria-hidden="true" />
                Enable for Selected
              </Button>
              <Button size="sm" variant="warning" disabled={permBusy} onClick={() => setPermissionForSelected(false)}>
                <i className="ti ti-lock" aria-hidden="true" />
                Lock Selected
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setSelectedIds([])}>
                Clear
              </Button>
            </div>
          </div>
        )}

        <div className="flex items-center gap-2 bg-surface-2 border border-line-strong rounded-lg px-3 py-2 w-full sm:max-w-sm transition-colors focus-within:border-primary focus-within:bg-surface mb-3.5">
          <i className="ti ti-search text-faint text-sm" aria-hidden="true" />
          <input
            className="bg-transparent border-none outline-none text-foreground text-[13px] flex-1 font-sans placeholder:text-faint min-w-0"
            placeholder="Search by name or email…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="text-faint hover:text-foreground text-xs cursor-pointer"
              aria-label="Clear search"
            >
              <i className="ti ti-x" aria-hidden="true" />
            </button>
          )}
        </div>

        {list.length === 0 ? (
          <div className="text-center py-8 px-4 border border-dashed border-line-strong rounded-lg bg-surface-2">
            <div className="text-[13px] text-muted">
              {search
                ? 'No matching accounts found.'
                : `No ${isStudent ? 'students' : 'faculty'} registered yet. Use "Add ${isStudent ? 'Student' : 'Faculty'}" or "Bulk Upload" above.`}
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto border border-line rounded-lg">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-surface-2">
                  <th className="w-9 px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted tracking-[.5px] uppercase">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={toggleSelectAllVisible}
                      className="w-auto accent-primary cursor-pointer"
                      aria-label="Select all visible"
                    />
                  </th>
                  <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Name</th>
                  <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Email (Username)</th>
                  {isStudent ? (
                    <>
                      <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Roll No.</th>
                      <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Branch</th>
                    </>
                  ) : (
                    <>
                      <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Department</th>
                      <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Subject</th>
                    </>
                  )}
                  <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Password</th>
                  <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Edit Permission</th>
                  <th className="px-3.5 py-2.5 text-left text-[10.5px] font-bold text-muted tracking-[.5px] uppercase whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody>
                {list.map(u => (
                  <tr key={u.id} className="hover:bg-surface-2 transition-colors">
                    <td className="px-3.5 py-2.5 text-[13px] border-t border-line">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(u.id)}
                        onChange={() => toggleSelect(u.id)}
                        className="w-auto accent-primary cursor-pointer"
                        aria-label={`Select ${u.name}`}
                      />
                    </td>
                    <td className="px-3.5 py-2.5 text-[13px] border-t border-line text-foreground font-semibold whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5">
                        {u.name}
                        {u.status !== 'ACTIVE' && <Badge cls="b-red">Inactive</Badge>}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 border-t border-line text-muted font-mono text-xs whitespace-nowrap">
                      {u.email}
                    </td>
                    {isStudent ? (
                      <>
                        <td className="px-3.5 py-2.5 text-[13px] border-t border-line text-foreground whitespace-nowrap">
                          {u.roll || '—'}
                        </td>
                        <td className="px-3.5 py-2.5 text-[13px] border-t border-line whitespace-nowrap">
                          {u.branch ? <Badge cls="b-purple">{u.branch}</Badge> : '—'}
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="px-3.5 py-2.5 text-[13px] border-t border-line text-foreground whitespace-nowrap">
                          {u.dept || '—'}
                        </td>
                        <td className="px-3.5 py-2.5 text-[13px] border-t border-line text-foreground whitespace-nowrap">
                          {u.subject || '—'}
                        </td>
                      </>
                    )}
                    <td className="px-3.5 py-2.5 text-[13px] border-t border-line whitespace-nowrap">
                      {u.mustChangePassword ? (
                        <Badge cls="b-yellow">Default — not changed</Badge>
                      ) : (
                        <Badge cls="b-green">Changed</Badge>
                      )}
                    </td>
                    <td className="px-3.5 py-2.5 text-[13px] border-t border-line whitespace-nowrap">
                      <Button
                        size="sm"
                        variant={u.canEditProfile ? 'success' : 'warning'}
                        disabled={permBusy}
                        title={
                          u.canEditProfile
                            ? 'Click to lock this account\u2019s profile editing'
                            : 'Click to allow this person to edit their own profile'
                        }
                        onClick={() => setPermissionForOne(u.id, !u.canEditProfile)}
                      >
                        <i
                          className={`ti ${u.canEditProfile ? 'ti-lock-open' : 'ti-lock'}`}
                          aria-hidden="true"
                        />
                        {u.canEditProfile ? 'Enabled' : 'Locked'}
                      </Button>
                    </td>
                    <td className="px-3.5 py-2.5 text-[13px] border-t border-line">
                      <div className="flex gap-1.5 flex-wrap">
                        <Button size="sm" variant="secondary" onClick={() => startEdit(u)}>
                          <i className="ti ti-edit" aria-hidden="true" />
                          Edit
                        </Button>
                        <Button
                          size="sm"
                          variant={u.status === 'ACTIVE' ? 'warning' : 'success'}
                          disabled={statusBusyId === u.id}
                          title={
                            u.status === 'ACTIVE'
                              ? 'Deactivate — blocks sign-in without deleting any records'
                              : 'Reactivate this account'
                          }
                          onClick={() => toggleStatus(u)}
                        >
                          <i
                            className={`ti ${u.status === 'ACTIVE' ? 'ti-player-pause' : 'ti-player-play'}`}
                            aria-hidden="true"
                          />
                          {statusBusyId === u.id
                            ? '…'
                            : u.status === 'ACTIVE'
                              ? 'Deactivate'
                              : 'Activate'}
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => {
                            setDeleteError('');
                            dispatch({ type: 'SET', payload: { deleteUserId: u.id } });
                          }}
                        >
                          <i className="ti ti-trash" aria-hidden="true" />
                          Delete
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {addUserModal === role && (
        <Modal
          title={isStudent ? 'Add Student' : 'Add Faculty'}
          onClose={() => dispatch({ type: 'SET', payload: { addUserModal: null } })}
          width={480}
        >
          <Register
            role={role}
            existingUsers={users}
            onCreate={createOne}
            onCancel={() => dispatch({ type: 'SET', payload: { addUserModal: null } })}
          />
        </Modal>
      )}

      {bulkUserRole === role && (
        <BulkUserModal
          role={role}
          users={users}
          result={bulkUserResult as ParsedUsersResult | null}
          onResult={r => dispatch({ type: 'SET', payload: { bulkUserResult: r } })}
          onApply={async (newUsers: ParsedUserRow[]) => {
            const res = await bulkCreateUsers(newUsers);
            if (!res.success) return res;
            // Re-fetch so new accounts come back with their real backend IDs.
            const [students, faculty] = await Promise.all([fetchStudents(), fetchFaculty()]);
            dispatch({ type: 'SET', payload: { users: [...students, ...faculty] } });
            return res;
          }}
          onClose={() =>
            dispatch({ type: 'SET', payload: { bulkUserRole: null, bulkUserResult: null } })
          }
        />
      )}

      {editingUser && (
        <Modal
          title={isStudent ? 'Edit Student Details' : 'Edit Faculty Details'}
          onClose={() => setEditingUser(null)}
          width={480}
        >
          <Field label="Full name">
            <Input
              value={editForm.name}
              onChange={e => setEditForm({ ...editForm, name: e.target.value })}
            />
          </Field>
          <Field label="Email (username)">
            <Input
              type="email"
              value={editForm.email}
              onChange={e => setEditForm({ ...editForm, email: e.target.value })}
            />
          </Field>
          {isStudent ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Roll No.">
                <Input
                  value={editForm.roll}
                  onChange={e => setEditForm({ ...editForm, roll: e.target.value })}
                />
              </Field>
              <Field label="Branch">
                <Input
                  value={editForm.branch}
                  onChange={e => setEditForm({ ...editForm, branch: e.target.value })}
                />
              </Field>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Department">
                <Input
                  value={editForm.dept}
                  onChange={e => setEditForm({ ...editForm, dept: e.target.value })}
                />
              </Field>
              <Field label="Subject">
                <Input
                  value={editForm.subject}
                  onChange={e => setEditForm({ ...editForm, subject: e.target.value })}
                />
              </Field>
            </div>
          )}
          {editError && (
            <div className="bg-[rgba(185,28,28,0.06)] border border-[rgba(185,28,28,0.25)] rounded-lg px-3.5 py-2 mb-3.5 text-[12.5px] text-danger">
              {editError}
            </div>
          )}
          <div className="flex gap-2">
            <Button variant="primary" fullWidth disabled={editSaving} onClick={saveEdit}>
              {editSaving ? 'Saving…' : 'Save Changes'}
            </Button>
            <Button variant="secondary" onClick={() => setEditingUser(null)}>
              Cancel
            </Button>
          </div>
        </Modal>
      )}

      {deleteUserId && (
        <div className="fixed inset-0 bg-[rgba(52,48,57,0.45)] z-500 flex items-center justify-center p-4">
          <div className="bg-surface border border-line-strong rounded-xl p-6 max-h-[88vh] overflow-y-auto shadow-card-xl w-full max-w-sm text-center">
            <div className="w-11 h-11 rounded-full bg-[rgba(185,28,28,0.08)] flex items-center justify-center mx-auto mb-3">
              <i className="ti ti-alert-triangle text-xl text-danger" aria-hidden="true" />
            </div>
            <div className="font-display text-[17px] font-bold text-foreground mb-1.5">
              Delete this account?
            </div>
            <div className="text-[13px] text-muted mb-5">
              This cannot be undone — they will no longer be able to sign in.
            </div>
            {deleteError && (
              <div className="bg-[rgba(185,28,28,0.06)] border border-[rgba(185,28,28,0.25)] rounded-lg px-3.5 py-2 mb-4 text-[12.5px] text-danger text-left">
                {deleteError}
              </div>
            )}
            <div className="flex gap-2 justify-center">
              <Button variant="danger" disabled={deleting} onClick={confirmDelete}>
                {deleting ? 'Deleting…' : 'Yes, Delete'}
              </Button>
              <Button
                variant="secondary"
                onClick={() => dispatch({ type: 'SET', payload: { deleteUserId: null } })}
              >
                Cancel
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

interface BulkUserModalProps {
  role: 'student' | 'faculty';
  users: User[];
  result: ParsedUsersResult | null;
  onResult: (r: ParsedUsersResult | null) => void;
  onApply: (newUsers: ParsedUserRow[]) => Promise<ApiResult<Record<string, unknown>>>;
  onClose: () => void;
}

function BulkUserModal({ role, users, result, onResult, onApply, onClose }: BulkUserModalProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState('');
  const isStudent = role === 'student';

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    onResult(null);
    setBusy(true);
    setFileName(file.name);
    try {
      const res = await parseUserWorkbook(file, role, users);
      onResult(res);
    } catch {
      setError('Could not read that file. Make sure it is the .xlsx template downloaded from here.');
    } finally {
      setBusy(false);
    }
  };

  const apply = async () => {
    if (!result?.users?.length) return;
    setBusy(true);
    setError('');
    const res = await onApply(result.users);
    setBusy(false);
    if (res && !res.success) {
      setError(res.error || 'Could not create these accounts.');
      return;
    }
    onClose();
  };

  return (
    <Modal title={`Bulk ${isStudent ? 'Student' : 'Faculty'} Registration`} onClose={onClose} width={540}>
      <div className="text-[12.5px] text-muted mb-4 leading-[1.6]">
        Download the sheet, add new {isStudent ? 'students' : 'faculty'} on fresh rows (Name + Email — the email becomes
        their login username), then upload it back. Every new account is created with the default password and an
        automatic credentials email — existing accounts are kept and never duplicated.
      </div>

      <div className="font-bold text-xs mb-2 text-foreground">1. Download the sheet</div>
      <Button
        variant="secondary"
        fullWidth
        className="mb-4"
        onClick={() => downloadUserTemplate(role, users)}
      >
        <i className="ti ti-download" aria-hidden="true" />
        Download Excel template
      </Button>

      <div className="font-bold text-xs mb-2 text-foreground">2. Upload the filled sheet</div>
      <input
        ref={fileRef}
        type="file"
        accept=".xlsx,.xls"
        className="hidden"
        onChange={e => handleFile(e.target.files?.[0])}
      />
      <Button
        variant="primary"
        fullWidth
        disabled={busy}
        onClick={() => fileRef.current?.click()}
      >
        <i className="ti ti-upload" aria-hidden="true" />
        {busy ? 'Reading…' : fileName ? 'Choose a different file' : 'Choose Excel file'}
      </Button>
      {fileName && <div className="text-[11.5px] text-muted mt-1.5 text-center">{fileName}</div>}

      {error && (
        <div className="bg-[rgba(185,28,28,0.06)] border border-[rgba(185,28,28,0.25)] rounded-lg px-3.5 py-2.5 mt-3.5 text-[12.5px] text-danger">
          {error}
        </div>
      )}

      {result && (
        <div className="mt-4">
          <div className="flex gap-2 mb-2.5 flex-wrap">
            <Badge cls="b-green">
              {result.added} new account{result.added !== 1 ? 's' : ''}
            </Badge>
            {result.skipped > 0 && <Badge cls="b-blue">{result.skipped} existing skipped</Badge>}
            {result.errors.length > 0 && (
              <Badge cls="b-red">
                {result.errors.length} issue{result.errors.length !== 1 ? 's' : ''}
              </Badge>
            )}
          </div>
          {result.errors.length > 0 && (
            <div className="bg-surface-2 border border-line rounded-lg px-3.5 py-2.5 mb-3 text-xs text-muted max-h-28 overflow-y-auto">
              {result.errors.map((er, i) => (
                <div key={i} className="py-0.5">
                  • {er}
                </div>
              ))}
            </div>
          )}
          {result.added > 0 ? (
            <Button variant="primary" fullWidth disabled={busy} onClick={apply}>
              {busy
                ? 'Creating…'
                : `Create ${result.added} account${result.added !== 1 ? 's' : ''} & email credentials`}
            </Button>
          ) : (
            <div className="text-[12.5px] text-muted text-center py-1.5">
              No new accounts found. Add rows with a new email and upload again.
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
