import React, { useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { LogoFull, LogoMark } from '../../../components/Logo/Logo';
import { login } from '../../../services/authService';
import { Button, Field, Input } from '../../../components/ui';

export default function Login() {
  const { dispatch } = useAuth();
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const go = async () => {
    if (!email.trim()) { setError('Enter your email address.'); return; }
    setBusy(true); setError('');
    const res = await login(email.trim(), pass);
    setBusy(false);
    if (!res.success) { setError(res.error); return; }
    dispatch({
      type: 'LOGIN',
      role: res.user.role,
      name: res.user.name,
      email: res.user.email,
      user: res.user,
    });
  };

  const handleKey = (e: React.KeyboardEvent<HTMLInputElement>) => { if (e.key === 'Enter') go(); };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4 sm:p-8">
      <div className="w-full max-w-[920px] grid grid-cols-1 md:grid-cols-[1.12fr_1fr] bg-surface border border-line rounded-xl overflow-hidden shadow-card-lg animate-card-in">
        {/* Left editorial burgundy panel */}
        <div className="hidden md:flex flex-col justify-between bg-primary text-white p-10">
          <div>
            <div className="flex items-center gap-2.5 mb-12">
              <div className="w-9 h-9 rounded-md bg-[rgba(255,255,255,0.14)] flex items-center justify-center shrink-0">
                <LogoMark size={20} />
              </div>
              <span className="font-display text-[24px] font-semibold tracking-[-0.02em] leading-none">
                AssessIQ
              </span>
            </div>

            <h1 className="font-display text-[32px] font-medium leading-[1.2] tracking-[-0.02em] text-white m-0 mb-3 max-w-[18ch]">
              Intelligent coding assessment and skill evaluation.
            </h1>
            <p className="text-[13.5px] text-[rgba(255,255,255,0.82)] leading-relaxed m-0 mb-8 max-w-[36ch]">
              Assess. Analyze. Improve.
            </p>

            <div className="border-t border-[rgba(255,255,255,0.18)] pt-6 flex flex-col gap-3.5 text-[13px] text-[rgba(255,255,255,0.88)]">
              <div className="flex items-start gap-2.5">
                <i className="ti ti-code text-[15px] mt-0.5 shrink-0 opacity-85" aria-hidden="true" />
                <span>Multiple-choice, coding, SQL, and web development exams in one place.</span>
              </div>
              <div className="flex items-start gap-2.5">
                <i className="ti ti-chart-bar text-[15px] mt-0.5 shrink-0 opacity-85" aria-hidden="true" />
                <span>Topic-level skill gap analysis grounded in graded results.</span>
              </div>
              <div className="flex items-start gap-2.5">
                <i className="ti ti-shield-check text-[15px] mt-0.5 shrink-0 opacity-85" aria-hidden="true" />
                <span>Monitored examination sessions with role-based review.</span>
              </div>
            </div>
          </div>

          <div className="text-[11.5px] text-[rgba(255,255,255,0.68)] pt-6">
            Institutional examination portal
          </div>
        </div>

        {/* Right sign-in form */}
        <div className="p-7 sm:p-10 flex flex-col justify-center">
          <div className="md:hidden mb-7">
            <LogoFull />
          </div>
          <h2 className="font-display text-[26px] font-semibold text-foreground tracking-[-0.015em] m-0 mb-1.5 leading-tight">
            Sign in
          </h2>
          <p className="text-muted text-[13.5px] m-0 mb-6 leading-snug">
            Use the email and password issued by your administrator.
          </p>

          <Field label="Email address">
            <Input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              onKeyDown={handleKey}
              placeholder="name@institution.edu"
              autoComplete="email"
            />
          </Field>

          <Field label="Password">
            <Input
              type="password"
              value={pass}
              onChange={e => setPass(e.target.value)}
              onKeyDown={handleKey}
              placeholder="Enter password"
              autoComplete="current-password"
            />
          </Field>

          {error && (
            <div
              role="alert"
              className="bg-[rgba(185,28,28,0.06)] border border-[rgba(185,28,28,0.22)] rounded-md px-3 py-2 mb-3.5 text-[12.5px] text-danger"
            >
              {error}
            </div>
          )}

          <Button variant="primary" fullWidth className="mt-1 py-2.5 text-[13.5px]" disabled={busy} onClick={go}>
            {busy ? 'Signing in…' : 'Sign in'}
          </Button>

          <p className="text-[12px] text-muted leading-relaxed mt-6 pt-5 border-t border-line m-0">
            Accounts are provisioned by the Head Admin. Contact your department office if you need access or a password reset.
          </p>
        </div>
      </div>
    </div>
  );
}
