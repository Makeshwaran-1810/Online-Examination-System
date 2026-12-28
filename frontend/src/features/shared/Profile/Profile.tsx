import React, { useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { Badge } from '../../../components/Badge/Badge';
import { Card, CardHead, Field, Input, Button } from '../../../components/ui';
import { changePassword, updateMyProfile } from '../../../services/authService';
import type { User } from '../../../types';

const ROLE_LABEL: Record<string, string> = {
  superadmin: 'Head Admin',
  faculty: 'Faculty',
  student: 'Student',
};

/** Unified Profile page — renders Head Admin / Faculty / Student variant based on role */
export default function Profile() {
  const { state } = useAuth();
  if (state.role === 'superadmin' || state.role === 'faculty') return <StaffProfile />;
  return <StudentProfile />;
}

function getHeadAdminEmail(users: User[]): string {
  return users.find(u => u.role === 'superadmin')?.email || 'headadmin@testnexus.com';
}

function LockedNotice({ users }: { users: User[] }) {
  const adminEmail = getHeadAdminEmail(users);
  return (
    <div className="bg-surface-2 border border-line rounded-lg px-3.5 py-2.5 mb-4 text-[12.5px] text-muted leading-[1.6] flex items-start gap-2.5">
      <i className="ti ti-lock text-base text-secondary shrink-0 mt-0.5" aria-hidden="true" />
      <span>
        Your profile details are managed by the Head Admin and can&apos;t be edited here. To request any changes,
        please email{' '}
        <a href={`mailto:${adminEmail}`} className="text-primary font-semibold hover:underline">
          {adminEmail}
        </a>
        .
      </span>
    </div>
  );
}

function StaffProfile() {
  const { state, dispatch } = useAuth();
  const { adminInfo, editAdmin, adminPwOk, userName, role, userEmail, users, currentUser } = state;
  const roleLabel = ROLE_LABEL[role] || 'Faculty';
  const p: Partial<User> = adminInfo || {
    name: userName,
    email: userEmail,
    phone: '',
    institute: 'AssessIQ Institute',
  };
  const [form, setForm] = useState<Partial<User>>({ ...p });
  const [pw, setPw] = useState({ cur: '', nw: '', cf: '' });
  const [pwErr, setPwErr] = useState('');

  // Head Admin can always edit their own profile; Faculty only if the Head
  // Admin has granted them editing permission (see Manage Faculty).
  const canEdit = role === 'superadmin' || !!currentUser?.canEditProfile;

  const savePw = async () => {
    setPwErr('');
    if (!pw.cur) {
      setPwErr('Enter your current password.');
      return;
    }
    if (pw.nw.length < 6) {
      setPwErr('New password must be at least 6 characters.');
      return;
    }
    if (pw.nw !== pw.cf) {
      setPwErr('Passwords do not match.');
      return;
    }
    const res = await changePassword(pw.cur, pw.nw);
    if (!res.success) {
      setPwErr(res.error);
      return;
    }
    dispatch({
      type: 'SET',
      payload: {
        currentUser: currentUser ? { ...currentUser, mustChangePassword: false } : null,
        adminPwOk: true,
      },
    });
    setPw({ cur: '', nw: '', cf: '' });
    setTimeout(() => dispatch({ type: 'SET', payload: { adminPwOk: false } }), 3000);
  };

  const [infoErr, setInfoErr] = useState('');
  const [infoSaving, setInfoSaving] = useState(false);

  const saveInfo = async () => {
    setInfoErr('');
    setInfoSaving(true);
    const res = await updateMyProfile(
      role === 'superadmin'
        ? { name: form.name, phone: form.phone, institute: form.institute }
        : { name: form.name, dept: form.dept, subject: form.subject },
    );
    setInfoSaving(false);
    if (!res.success) {
      setInfoErr(res.error);
      return;
    }
    dispatch({
      type: 'SET',
      payload: {
        adminInfo: res.user,
        editAdmin: false,
        userName: res.user.name,
        currentUser: currentUser ? { ...currentUser, ...res.user } : res.user,
      },
    });
  };

  return (
    <div>
      <Card className="p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-primary flex items-center justify-center text-[22px] font-extrabold text-white font-display shrink-0">
            {(userName || 'A')[0]}
          </div>
          <div className="flex-1 min-w-0">
            <div className="font-display text-lg font-bold text-foreground truncate">{p.name}</div>
            <div className="text-[13px] text-muted mt-0.5 truncate">
              {p.email} · {roleLabel}
            </div>
            <div className="flex gap-1.5 mt-2 flex-wrap">
              <Badge cls="b-purple">{roleLabel}</Badge>
              {p.institute && <Badge cls="b-blue">{p.institute}</Badge>}
            </div>
          </div>
          {canEdit && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => dispatch({ type: 'SET', payload: { editAdmin: !editAdmin } })}
            >
              <i className={`ti ${editAdmin ? 'ti-x' : 'ti-edit'}`} aria-hidden="true" />
              {editAdmin ? 'Cancel' : 'Edit Profile'}
            </Button>
          )}
        </div>
      </Card>

      {!canEdit && <LockedNotice users={users} />}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="mb-0">
          <CardHead title={`${roleLabel} Information`} />
          {editAdmin && canEdit ? (
            <>
              <Field label="Full Name">
                <Input
                  value={form.name || ''}
                  onChange={e => setForm({ ...form, name: e.target.value })}
                />
              </Field>
              <Field label="Email">
                <Input value={form.email || ''} disabled />
              </Field>
              {role === 'superadmin' ? (
                <>
                  <Field label="Phone">
                    <Input
                      value={form.phone || ''}
                      onChange={e => setForm({ ...form, phone: e.target.value })}
                    />
                  </Field>
                  <Field label="Institute">
                    <Input
                      value={form.institute || ''}
                      onChange={e => setForm({ ...form, institute: e.target.value })}
                    />
                  </Field>
                </>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field label="Department">
                    <Input
                      value={form.dept || ''}
                      onChange={e => setForm({ ...form, dept: e.target.value })}
                    />
                  </Field>
                  <Field label="Subject">
                    <Input
                      value={form.subject || ''}
                      onChange={e => setForm({ ...form, subject: e.target.value })}
                    />
                  </Field>
                </div>
              )}
              {infoErr && (
                <div className="bg-[rgba(185,28,28,0.06)] border border-[rgba(185,28,28,0.25)] rounded-lg px-3 py-2 mb-3 text-[12.5px] text-danger">
                  {infoErr}
                </div>
              )}
              <Button variant="primary" size="sm" disabled={infoSaving} onClick={saveInfo}>
                {infoSaving ? 'Saving…' : 'Save Changes'}
              </Button>
            </>
          ) : (
            (
              [
                ['Name', p.name],
                ['Email (Username)', p.email],
                ...(role === 'superadmin'
                  ? [
                      ['Phone', p.phone || '—'],
                      ['Institute', p.institute || '—'],
                    ]
                  : [
                      ['Department', currentUser?.dept || '—'],
                      ['Subject', currentUser?.subject || '—'],
                    ]),
                ['Role', roleLabel],
              ] as Array<[string, string | undefined]>
            ).map(([k, v], i, arr) => (
              <div
                key={k}
                className={`flex items-center justify-between gap-4 py-2.5 ${i === arr.length - 1 ? '' : 'border-b border-line'}`}
              >
                <span className="text-xs text-muted">{k}</span>
                <span className="text-[13px] font-semibold text-foreground text-right">{v}</span>
              </div>
            ))
          )}
        </Card>

        <Card className="mb-0">
          <CardHead title="Change Password" />
          <Field label="Current Password">
            <Input
              type="password"
              value={pw.cur}
              onChange={e => setPw({ ...pw, cur: e.target.value })}
              placeholder="••••••••"
            />
          </Field>
          <Field label="New Password">
            <Input
              type="password"
              value={pw.nw}
              onChange={e => setPw({ ...pw, nw: e.target.value })}
              placeholder="••••••••"
            />
          </Field>
          <Field label="Confirm Password">
            <Input
              type="password"
              value={pw.cf}
              onChange={e => setPw({ ...pw, cf: e.target.value })}
              placeholder="••••••••"
            />
          </Field>
          {adminPwOk && (
            <div className="bg-[rgba(15,118,110,0.08)] border border-[rgba(15,118,110,0.25)] rounded-lg px-3 py-2 mb-3 text-[12.5px] text-accent">
              Password updated successfully.
            </div>
          )}
          {pwErr && (
            <div className="bg-[rgba(185,28,28,0.06)] border border-[rgba(185,28,28,0.25)] rounded-lg px-3 py-2 mb-3 text-[12.5px] text-danger">
              {pwErr}
            </div>
          )}
          <Button variant="primary" size="sm" onClick={savePw}>
            Update Password
          </Button>
        </Card>
      </div>
    </div>
  );
}

function StudentProfile() {
  const { state, dispatch } = useAuth();
  const { userName, userEmail, currentUser, examHistory, users } = state;
  const roll = currentUser?.roll || '—';
  const branch = currentUser?.branch || '—';
  const avgScore =
    examHistory.length > 0
      ? Math.round(examHistory.reduce((s, r) => s + r.pct, 0) / examHistory.length)
      : null;
  const passCount = examHistory.filter(r => r.pass).length;

  const canEdit = !!currentUser?.canEditProfile;
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({
    name: userName,
    roll: currentUser?.roll || '',
    branch: currentUser?.branch || '',
  });

  const [saveErr, setSaveErr] = useState('');
  const [saving, setSaving] = useState(false);

  const startEdit = () => {
    setForm({
      name: userName,
      roll: currentUser?.roll || '',
      branch: currentUser?.branch || '',
    });
    setEditing(true);
    setSaveErr('');
  };

  const save = async () => {
    setSaveErr('');
    setSaving(true);
    const res = await updateMyProfile({
      name: form.name.trim() || userName,
      roll: form.roll.trim(),
      branch: form.branch.trim(),
    });
    setSaving(false);
    if (!res.success) {
      setSaveErr(res.error);
      return;
    }
    dispatch({
      type: 'SET',
      payload: {
        userName: res.user.name,
        currentUser: currentUser ? { ...currentUser, ...res.user } : res.user,
      },
    });
    setEditing(false);
  };

  return (
    <div>
      <Card className="p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-primary flex items-center justify-center text-[22px] font-extrabold text-white font-display shrink-0">
            {(userName || 'S')[0]}
          </div>
          <div className="flex-1 min-w-0">
            <div className="font-display text-lg font-bold text-foreground truncate">{userName}</div>
            <div className="text-[13px] text-muted mt-0.5 truncate">
              {userEmail} · {roll}
            </div>
            <div className="flex gap-1.5 mt-2 flex-wrap">
              <Badge cls="b-blue">{branch}</Badge>
              <Badge cls="b-purple">Student</Badge>
            </div>
          </div>
          {canEdit && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => (editing ? setEditing(false) : startEdit())}
            >
              <i className={`ti ${editing ? 'ti-x' : 'ti-edit'}`} aria-hidden="true" />
              {editing ? 'Cancel' : 'Edit Profile'}
            </Button>
          )}
        </div>
      </Card>

      {!canEdit && <LockedNotice users={users} />}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="mb-0">
          <CardHead title="Personal Info" />
          {editing && canEdit ? (
            <>
              <Field label="Full Name">
                <Input
                  value={form.name}
                  onChange={e => setForm({ ...form, name: e.target.value })}
                />
              </Field>
              <Field label="Email">
                <Input value={userEmail} disabled />
              </Field>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Roll No.">
                  <Input
                    value={form.roll}
                    onChange={e => setForm({ ...form, roll: e.target.value })}
                  />
                </Field>
                <Field label="Branch">
                  <Input
                    value={form.branch}
                    onChange={e => setForm({ ...form, branch: e.target.value })}
                  />
                </Field>
              </div>
              {saveErr && (
                <div className="bg-[rgba(185,28,28,0.06)] border border-[rgba(185,28,28,0.25)] rounded-lg px-3 py-2 mb-3 text-[12.5px] text-danger">
                  {saveErr}
                </div>
              )}
              <Button variant="primary" size="sm" disabled={saving} onClick={save}>
                {saving ? 'Saving…' : 'Save Changes'}
              </Button>
            </>
          ) : (
            (
              [
                ['Name', userName],
                ['Email (Username)', userEmail],
                ['Roll', roll],
                ['Branch', branch],
              ] as Array<[string, string]>
            ).map(([k, v], i, arr) => (
              <div
                key={k}
                className={`flex justify-between gap-4 py-2.5 ${i === arr.length - 1 ? '' : 'border-b border-line'}`}
              >
                <span className="text-xs text-muted">{k}</span>
                <span className="text-[13px] font-semibold text-foreground text-right">{v}</span>
              </div>
            ))
          )}
        </Card>

        <Card className="mb-0">
          <CardHead title="Exam Stats" />
          {(
            [
              ['Exams Taken', examHistory.length],
              ['Avg Score', avgScore !== null ? avgScore + '%' : '—'],
              ['Passed', passCount],
            ] as Array<[string, string | number]>
          ).map(([k, v], i, arr) => (
            <div
              key={k}
              className={`flex justify-between gap-4 py-2.5 ${i === arr.length - 1 ? '' : 'border-b border-line'}`}
            >
              <span className="text-xs text-muted">{k}</span>
              <span className="text-[13px] font-bold text-primary">{v}</span>
            </div>
          ))}
        </Card>
      </div>
    </div>
  );
}
