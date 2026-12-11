'use client';

import { useState, useEffect, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { Eye, EyeOff, CheckCircle2, Mail } from 'lucide-react';
import Link from 'next/link';

const GREEN = '#1F5E3B';
const inputStyle: React.CSSProperties = {
  width: '100%', padding: '12px', borderRadius: '8px', border: '1px solid #cbd5e1', outline: 'none', boxSizing: 'border-box', fontSize: '0.95rem',
};
const labelStyle: React.CSSProperties = { fontWeight: 600, color: '#334155', fontSize: '0.9rem', marginBottom: '6px', display: 'block' };

function ResetPasswordContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get('token'); // legacy links sent before codes were introduced

  const [email, setEmail] = useState(searchParams.get('email') || '');
  const [codeSent, setCodeSent] = useState(!!searchParams.get('email'));
  const [code, setCode] = useState('');

  const [verifying, setVerifying] = useState(!!token);
  const [tokenError, setTokenError] = useState('');

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    if (!token) return;
    fetch(`/api/auth/reset-password?token=${encodeURIComponent(token)}`)
      .then((res) => res.json())
      .then((data) => {
        if (!data.valid) setTokenError(data.error || 'This password reset link is invalid or has expired.');
        else setEmail(data.email || '');
      })
      .catch(() => setTokenError('Unable to verify your reset link. Please try again.'))
      .finally(() => setVerifying(false));
  }, [token]);

  useEffect(() => {
    if (!success) return;
    const t = setTimeout(() => router.push('/login'), 4000);
    return () => clearTimeout(t);
  }, [success, router]);

  const ruleLength = password.length >= 8;
  const ruleCase = /[a-z]/.test(password) && /[A-Z]/.test(password);
  const ruleNumber = /[0-9]/.test(password);
  const ruleSpecial = /[^A-Za-z0-9\s]/.test(password);
  const passwordsMatch = password.length > 0 && password === confirmPassword;
  const codeValid = /^\d{6}$/.test(code);
  const canSubmit = ruleLength && ruleCase && ruleNumber && ruleSpecial && passwordsMatch && (token ? true : codeValid);

  const sendCode = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError('');
    setInfo('');
    if (!email.trim()) {
      setError('Please enter your email address.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to send the code. Please try again.');
        return;
      }
      setCodeSent(true);
      setCode('');
      setInfo(data.message || 'We have sent a 6-digit code to your email.');
    } catch {
      setError('A network error occurred. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    if (!canSubmit) return;
    setLoading(true);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(token ? { token, password } : { email: email.trim(), code, password }),
      });
      const data = await res.json();
      if (res.ok) setSuccess(true);
      else setError(data.error || 'Failed to reset password.');
    } catch {
      setError('A network error occurred. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const shell = (children: React.ReactNode) => (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#f8fafc', padding: '24px' }}>
      <div style={{ padding: '36px 28px', maxWidth: '460px', width: '100%', backgroundColor: '#ffffff', borderRadius: '16px', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1), 0 2px 4px -1px rgba(0,0,0,0.06)' }}>
        {children}
      </div>
    </div>
  );

  const primaryButton = (label: string, disabled: boolean) => (
    <button
      type="submit"
      disabled={disabled}
      style={{
        padding: '12px', backgroundColor: disabled ? '#94a3b8' : GREEN, color: 'white', border: 'none', borderRadius: '8px',
        fontWeight: 600, fontSize: '1rem', cursor: disabled ? 'not-allowed' : 'pointer',
      }}
    >
      {label}
    </button>
  );

  if (verifying) return shell(<p style={{ textAlign: 'center', color: '#64748b' }}>Checking your reset link…</p>);

  if (tokenError) {
    return shell(
      <div style={{ textAlign: 'center' }}>
        <h2 style={{ fontSize: '1.4rem', fontWeight: 800, color: '#1e293b', marginBottom: '12px' }}>Link no longer valid</h2>
        <p style={{ color: '#64748b', fontSize: '0.95rem', lineHeight: 1.6, marginBottom: '24px' }}>{tokenError}</p>
        <Link href="/reset-password" style={{ display: 'inline-block', padding: '11px 24px', backgroundColor: GREEN, color: '#fff', borderRadius: '10px', fontWeight: 700, textDecoration: 'none' }}>
          Get a new code
        </Link>
      </div>
    );
  }

  if (success) {
    return shell(
      <div style={{ textAlign: 'center' }}>
        <CheckCircle2 size={64} color="#10b981" style={{ margin: '0 auto 20px auto' }} />
        <h2 style={{ fontSize: '1.6rem', fontWeight: 800, marginBottom: '12px', color: '#1e293b' }}>Password Reset Complete</h2>
        <p style={{ color: '#64748b', lineHeight: 1.6, marginBottom: '24px' }}>
          Your password has been updated. You&apos;ll be taken to the login page shortly.
        </p>
        <Link href="/login" style={{ display: 'inline-block', padding: '12px 28px', backgroundColor: GREEN, color: '#fff', borderRadius: '10px', fontWeight: 700, textDecoration: 'none' }}>
          Go to Login Now
        </Link>
      </div>
    );
  }

  const messages = (
    <>
      {error && <div style={{ padding: '12px', backgroundColor: '#fee2e2', color: '#b91c1c', borderRadius: '8px', fontSize: '0.9rem', textAlign: 'center' }}>{error}</div>}
      {info && <div style={{ padding: '12px', backgroundColor: '#ecfdf5', color: '#065f46', borderRadius: '8px', fontSize: '0.9rem', textAlign: 'center' }}>{info}</div>}
    </>
  );

  // Step 1: ask for the email address.
  if (!token && !codeSent) {
    return shell(
      <>
        <div style={{ textAlign: 'center', marginBottom: '24px' }}>
          <Mail size={40} color={GREEN} style={{ margin: '0 auto 12px auto' }} />
          <h1 style={{ fontSize: '1.6rem', fontWeight: 800, color: '#1e293b', marginBottom: '8px' }}>Reset Password</h1>
          <p style={{ color: '#475569', fontSize: '0.95rem', lineHeight: 1.5 }}>
            Enter the email address you use for Savvey Savers. We&apos;ll email you a 6-digit code.
          </p>
        </div>
        <form onSubmit={sendCode} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {messages}
          <div>
            <label style={labelStyle}>Email Address</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} style={inputStyle} placeholder="you@example.com" required autoComplete="email" />
          </div>
          {primaryButton(loading ? 'Sending code…' : 'Send code', loading)}
        </form>
        <div style={{ marginTop: '24px', textAlign: 'center' }}>
          <Link href="/login" style={{ color: GREEN, fontSize: '0.9rem', textDecoration: 'none', fontWeight: 500 }}>Back to Login</Link>
        </div>
      </>
    );
  }

  const rule = (ok: boolean, text: string) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#000000' }}>
      <CheckCircle2 size={14} color={ok ? '#10b981' : '#ef4444'} /> <span>{text}</span>
    </div>
  );

  // Step 2: enter the code (or use a legacy link) and choose a new password.
  return shell(
    <>
      <div style={{ textAlign: 'center', marginBottom: '24px' }}>
        <h1 style={{ fontSize: '1.6rem', fontWeight: 800, color: '#1e293b', marginBottom: '8px' }}>Choose a New Password</h1>
        <p style={{ color: '#475569', fontSize: '0.95rem', lineHeight: 1.5 }}>
          {token
            ? <>Create a new password for <strong>{email}</strong>.</>
            : <>Enter the 6-digit code we emailed to <strong>{email}</strong>, then choose a new password. Check your spam folder if you can&apos;t see it.</>}
        </p>
      </div>

      <form onSubmit={handleReset} style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
        {messages}

        {!token && (
          <div>
            <label style={labelStyle}>Verification Code</label>
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              style={{ ...inputStyle, fontSize: '1.4rem', letterSpacing: '8px', textAlign: 'center', fontWeight: 700 }}
              placeholder="••••••"
              required
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '8px', fontSize: '0.85rem' }}>
              <button type="button" onClick={() => sendCode()} disabled={loading} style={{ background: 'none', border: 'none', color: GREEN, fontWeight: 600, cursor: 'pointer', padding: 0 }}>
                Resend code
              </button>
              <button type="button" onClick={() => { setCodeSent(false); setInfo(''); setError(''); }} style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', padding: 0 }}>
                Use a different email
              </button>
            </div>
          </div>
        )}

        <div>
          <label style={labelStyle}>New Password</label>
          <div style={{ position: 'relative' }}>
            <input type={showPassword ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} style={inputStyle} placeholder="Enter new password" required autoComplete="new-password" />
            <button type="button" onClick={() => setShowPassword(!showPassword)} style={{ position: 'absolute', right: '12px', top: '12px', background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}>
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
          <div style={{ marginTop: '12px', fontSize: '0.82rem', display: 'flex', flexDirection: 'column', gap: '6px', backgroundColor: '#F4F8F5', border: '1px solid #D3E6D8', borderRadius: '8px', padding: '10px 12px' }}>
            {rule(ruleLength, 'At least 8 characters')}
            {rule(ruleCase, 'Uppercase & lowercase letters')}
            {rule(ruleNumber, 'At least one number')}
            {rule(ruleSpecial, 'At least one special character (e.g. ! @ # $ % £ & *)')}
          </div>
        </div>

        <div>
          <label style={labelStyle}>Confirm Password</label>
          <div style={{ position: 'relative' }}>
            <input type={showConfirmPassword ? 'text' : 'password'} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} style={inputStyle} placeholder="Confirm new password" required autoComplete="new-password" />
            <button type="button" onClick={() => setShowConfirmPassword(!showConfirmPassword)} style={{ position: 'absolute', right: '12px', top: '12px', background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}>
              {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
          {confirmPassword.length > 0 && (
            <div style={{ marginTop: '8px', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '8px', color: passwordsMatch ? '#10b981' : '#ef4444' }}>
              <CheckCircle2 size={14} /> <span>{passwordsMatch ? 'Passwords match' : 'Passwords do not match'}</span>
            </div>
          )}
        </div>

        {primaryButton(loading ? 'Resetting password…' : 'Reset Password', loading || !canSubmit)}
      </form>

      <div style={{ marginTop: '24px', textAlign: 'center' }}>
        <Link href="/login" style={{ color: GREEN, fontSize: '0.9rem', textDecoration: 'none', fontWeight: 500 }}>Back to Login</Link>
      </div>
    </>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>Loading...</div>}>
      <ResetPasswordContent />
    </Suspense>
  );
}
