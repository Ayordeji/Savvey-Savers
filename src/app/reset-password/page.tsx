'use client';

import { useState, useEffect, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { Eye, EyeOff, CheckCircle2, ShieldCheck } from 'lucide-react';
import Link from 'next/link';

function ResetPasswordContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get('token');

  const [verifying, setVerifying] = useState(true);
  const [tokenError, setTokenError] = useState('');
  const [hasSecurityQuestions, setHasSecurityQuestions] = useState(true);
  const [savedQuestions, setSavedQuestions] = useState<string[]>([]);
  const [availableQuestions, setAvailableQuestions] = useState<string[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [selectedQuestions, setSelectedQuestions] = useState<string[]>([]);

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    if (!token) {
      setTokenError('No reset token provided. Please use the link sent to your email.');
      setVerifying(false);
      return;
    }

    fetch(`/api/auth/reset-password?token=${encodeURIComponent(token)}`)
      .then((res) => res.json())
      .then((data) => {
        if (!data.valid) {
          setTokenError(data.error || 'This password reset link is invalid or has expired.');
        } else {
          setHasSecurityQuestions(Boolean(data.hasSecurityQuestions));
          setSavedQuestions(data.questions || []);
          setAvailableQuestions(data.availableQuestions || []);
        }
      })
      .catch(() => {
        setTokenError('Unable to verify your reset link. Please try again.');
      })
      .finally(() => setVerifying(false));
  }, [token]);

  // Real-time password complexity validation checks
  const ruleLength = password.length >= 8;
  const ruleCase = /[a-z]/.test(password) && /[A-Z]/.test(password);
  const ruleNumber = /[0-9]/.test(password);
  const passwordsMatch = password.length > 0 && password === confirmPassword;

  const toggleQuestion = (q: string) => {
    setSelectedQuestions((prev) => {
      if (prev.includes(q)) return prev.filter((item) => item !== q);
      if (prev.length >= 2) return [prev[1], q];
      return [...prev, q];
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      setError('No reset token provided. Please use the link sent to your email.');
      return;
    }

    if (hasSecurityQuestions) {
      const missing = savedQuestions.some((q) => !answers[q] || !answers[q].trim());
      if (missing) {
        setError('Please answer all your security questions.');
        return;
      }
    } else {
      if (selectedQuestions.length < 2) {
        setError('Please select and answer two security questions.');
        return;
      }
      const missing = selectedQuestions.some((q) => !answers[q] || !answers[q].trim());
      if (missing) {
        setError('Please provide an answer for both selected security questions.');
        return;
      }
    }

    if (!ruleLength || !ruleCase || !ruleNumber) {
      setError('Please meet all password requirements.');
      return;
    }

    if (!passwordsMatch) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token,
          password,
          securityAnswers: hasSecurityQuestions ? answers : undefined,
          newSecurityQuestions: !hasSecurityQuestions
            ? selectedQuestions.map((q) => ({ question: q, answer: answers[q].trim() }))
            : undefined
        })
      });

      const data = await res.json();

      if (res.ok) {
        setSuccess(true);
        setTimeout(() => {
          router.push('/login');
        }, 2500);
      } else {
        setError(data.error || 'Failed to reset password.');
      }
    } catch {
      setError('A network error occurred. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  if (verifying) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#f8fafc' }}>
        <div style={{ color: '#475569', fontSize: '0.95rem', fontWeight: 500 }}>Verifying reset link...</div>
      </div>
    );
  }

  if (tokenError) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#f8fafc', padding: '24px' }}>
        <div className="glass-panel" style={{ padding: '40px', textAlign: 'center', maxWidth: '450px', width: '100%', backgroundColor: '#ffffff', borderRadius: '16px', boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.08)' }}>
          <h2 style={{ fontSize: '1.4rem', fontWeight: 800, marginBottom: '12px', color: '#1e293b' }}>Invalid Reset Link</h2>
          <p style={{ color: '#64748b', fontSize: '0.95rem', lineHeight: 1.6, marginBottom: '24px' }}>{tokenError}</p>
          <Link
            href="/login"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '11px 24px',
              backgroundColor: '#2E5A44',
              color: '#ffffff',
              borderRadius: '10px',
              fontWeight: 700,
              fontSize: '0.9rem',
              textDecoration: 'none'
            }}
          >
            Back to Login
          </Link>
        </div>
      </div>
    );
  }

  if (success) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#f8fafc' }}>
        <div className="glass-panel" style={{ padding: '48px', textAlign: 'center', maxWidth: '450px', backgroundColor: '#ffffff', borderRadius: '16px', boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.08)' }}>
          <CheckCircle2 size={64} color="#10b981" style={{ margin: '0 auto 24px auto' }} />
          <h2 style={{ fontSize: '1.75rem', fontWeight: 800, marginBottom: '16px', color: '#1e293b' }}>
            Password Reset Complete
          </h2>
          <p style={{ color: '#64748b', fontSize: '1rem', lineHeight: 1.6, marginBottom: '24px' }}>
            Your password has been successfully updated. You will be redirected to the login page shortly.
          </p>
          <Link
            href="/login"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '12px 28px',
              backgroundColor: '#2E5A44',
              color: '#ffffff',
              borderRadius: '10px',
              fontWeight: 700,
              fontSize: '0.92rem',
              textDecoration: 'none',
              boxShadow: '0 4px 12px rgba(46, 90, 68, 0.25)'
            }}
          >
            Go to Login Now
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#f8fafc', padding: '24px' }}>
      <div className="glass-panel" style={{ padding: '40px', maxWidth: '480px', width: '100%', backgroundColor: '#ffffff', borderRadius: '16px', boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)' }}>
        <div style={{ textAlign: 'center', marginBottom: '28px' }}>
          <h1 style={{ fontSize: '1.75rem', fontWeight: 800, color: '#1e293b', marginBottom: '8px' }}>Reset Password</h1>
          <p style={{ color: '#64748b', fontSize: '0.95rem' }}>
            {hasSecurityQuestions
              ? 'Answer your onboarding security questions and create a new password.'
              : 'Your account has no security questions saved yet. Please select and answer 2 questions for future resets.'}
          </p>
        </div>

        {error && (
          <div style={{ padding: '12px', backgroundColor: '#fee2e2', color: '#ef4444', borderRadius: '8px', fontSize: '0.9rem', marginBottom: '20px', textAlign: 'center' }}>
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Mandatory Security Questions Section */}
          <div style={{ backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '16px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700, fontSize: '0.9rem', color: '#0E4F45' }}>
              <ShieldCheck size={18} />
              <span>{hasSecurityQuestions ? 'Security Verification' : 'Set Security Questions (Select 2)'}</span>
            </div>

            {hasSecurityQuestions ? (
              savedQuestions.map((q) => (
                <div key={q}>
                  <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>
                    {q}
                  </label>
                  <input
                    type="text"
                    required
                    value={answers[q] || ''}
                    onChange={(e) => setAnswers((prev) => ({ ...prev, [q]: e.target.value }))}
                    placeholder="Enter your answer..."
                    style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.9rem', outline: 'none', boxSizing: 'border-box' }}
                  />
                </div>
              ))
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {availableQuestions.map((q) => {
                  const checked = selectedQuestions.includes(q);
                  return (
                    <div key={q} style={{ border: checked ? '1px solid #0E4F45' : '1px solid #e2e8f0', borderRadius: '8px', padding: '10px', backgroundColor: '#ffffff' }}>
                      <label style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', cursor: 'pointer', fontSize: '0.84rem', fontWeight: 600, color: '#334155' }}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleQuestion(q)}
                          style={{ marginTop: '3px', accentColor: '#0E4F45' }}
                        />
                        <span>{q}</span>
                      </label>
                      {checked && (
                        <input
                          type="text"
                          required
                          value={answers[q] || ''}
                          onChange={(e) => setAnswers((prev) => ({ ...prev, [q]: e.target.value }))}
                          placeholder="Your answer..."
                          style={{ width: '100%', marginTop: '8px', padding: '8px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.86rem', outline: 'none', boxSizing: 'border-box' }}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="form-group">
            <label className="form-label" style={{ fontWeight: 600, color: '#334155', fontSize: '0.9rem', marginBottom: '6px', display: 'block' }}>New Password</label>
            <div style={{ position: 'relative' }}>
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="form-input"
                style={{ width: '100%', padding: '12px', borderRadius: '8px', border: '1px solid #cbd5e1', outline: 'none', boxSizing: 'border-box' }}
                placeholder="Enter new password"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                style={{ position: 'absolute', right: '12px', top: '12px', background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
            
            {/* Password strength indicators */}
            <div style={{ marginTop: '12px', fontSize: '0.8rem', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: ruleLength ? '#10b981' : '#64748b' }}>
                <CheckCircle2 size={14} /> <span>At least 8 characters</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: ruleCase ? '#10b981' : '#64748b' }}>
                <CheckCircle2 size={14} /> <span>Uppercase & lowercase letters</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: ruleNumber ? '#10b981' : '#64748b' }}>
                <CheckCircle2 size={14} /> <span>At least one number</span>
              </div>
            </div>
          </div>

          <div className="form-group">
            <label className="form-label" style={{ fontWeight: 600, color: '#334155', fontSize: '0.9rem', marginBottom: '6px', display: 'block' }}>Confirm Password</label>
            <div style={{ position: 'relative' }}>
              <input
                type={showConfirmPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="form-input"
                style={{ width: '100%', padding: '12px', borderRadius: '8px', border: '1px solid #cbd5e1', outline: 'none', boxSizing: 'border-box' }}
                placeholder="Confirm new password"
                required
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                style={{ position: 'absolute', right: '12px', top: '12px', background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}
              >
                {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
            {confirmPassword.length > 0 && (
              <div style={{ marginTop: '8px', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '8px', color: passwordsMatch ? '#10b981' : '#ef4444' }}>
                <CheckCircle2 size={14} /> <span>{passwordsMatch ? 'Passwords match' : 'Passwords do not match'}</span>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={loading || !ruleLength || !ruleCase || !ruleNumber || !passwordsMatch || !token}
            style={{
              marginTop: '8px',
              padding: '12px',
              backgroundColor: (loading || !ruleLength || !ruleCase || !ruleNumber || !passwordsMatch || !token) ? '#94a3b8' : '#0E4F45',
              color: 'white',
              border: 'none',
              borderRadius: '8px',
              fontWeight: 600,
              fontSize: '1rem',
              cursor: (loading || !ruleLength || !ruleCase || !ruleNumber || !passwordsMatch || !token) ? 'not-allowed' : 'pointer',
              transition: 'background-color 0.2s'
            }}
          >
            {loading ? 'Resetting Password...' : 'Reset Password'}
          </button>
        </form>
        
        <div style={{ marginTop: '24px', textAlign: 'center' }}>
          <Link href="/login" style={{ color: '#0E4F45', fontSize: '0.9rem', textDecoration: 'none', fontWeight: 500 }}>
            Back to Login
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>Loading...</div>}>
      <ResetPasswordContent />
    </Suspense>
  );
}
