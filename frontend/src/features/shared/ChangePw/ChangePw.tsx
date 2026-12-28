import React, { useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { changePassword } from '../../../services/authService';
import { Button, Card, CardHead, Field, Input } from '../../../components/ui';

export default function ChangePw() {
  const { state, dispatch } = useAuth();
  const [pw, setPw] = useState({ cur: '', nw: '', cf: '' });
  const [ok, setOk] = useState(false);
  const [err, setErr] = useState('');

  const save = async () => {
    if (!pw.cur) { setErr('Enter your current password'); return; }
    if (pw.nw.length < 6) { setErr('New password must be at least 6 characters'); return; }
    if (pw.nw !== pw.cf) { setErr('Passwords do not match'); return; }
    const res = await changePassword(pw.cur, pw.nw);
    if (!res.success) { setErr(res.error); return; }
    dispatch({ type: 'SET', payload: { currentUser: state.currentUser ? { ...state.currentUser, mustChangePassword: false } : null } });
    setErr(''); setOk(true);
    setTimeout(() => { setOk(false); setPw({ cur: '', nw: '', cf: '' }); }, 3000);
  };

  return (
    <div className="max-w-lg w-full">
      {state.currentUser?.mustChangePassword && (
        <div className="bg-[rgba(180,83,9,0.08)] border border-[rgba(180,83,9,0.24)] rounded-lg px-3.5 py-2.5 mb-4 text-[12.5px] text-warning leading-relaxed">
          You're still using the default password your Head Admin emailed you. Please set your own password below.
        </div>
      )}
      <Card>
        <CardHead
          title="Change Password"
          subtitle="Update your AssessIQ account credentials"
        />
        <Field label="Current Password">
          <Input
            type="password"
            value={pw.cur}
            onChange={e => setPw({ ...pw, cur: e.target.value })}
            placeholder="••••••••"
            autoComplete="current-password"
          />
        </Field>
        <Field label="New Password">
          <Input
            type="password"
            value={pw.nw}
            onChange={e => setPw({ ...pw, nw: e.target.value })}
            placeholder="••••••••"
            autoComplete="new-password"
          />
        </Field>
        <Field label="Confirm New Password">
          <Input
            type="password"
            value={pw.cf}
            onChange={e => setPw({ ...pw, cf: e.target.value })}
            placeholder="••••••••"
            autoComplete="new-password"
          />
        </Field>
        {ok && (
          <div className="bg-[rgba(15,118,110,0.08)] border border-[rgba(15,118,110,0.24)] rounded-lg px-3.5 py-2 mb-3 text-[12.5px] text-accent">
            Password updated successfully.
          </div>
        )}
        {err && (
          <div className="bg-[rgba(185,28,28,0.06)] border border-[rgba(185,28,28,0.22)] rounded-lg px-3.5 py-2 mb-3 text-[12.5px] text-danger">
            {err}
          </div>
        )}
        <Button variant="primary" onClick={save}>Update Password</Button>
      </Card>
      <Card>
        <CardHead title="Password Guidelines" className="mb-2" />
        <ul className="m-0 p-0 list-none flex flex-col gap-1.5 text-[13px] text-muted">
          {[
            'At least 6 characters long',
            'Use a mix of letters and numbers',
            'Avoid common passwords',
            'Do not share your password with anyone',
          ].map(r => (
            <li key={r} className="flex items-center gap-2">
              <i className="ti ti-check text-primary text-[13px] shrink-0" aria-hidden="true" />
              <span>{r}</span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
