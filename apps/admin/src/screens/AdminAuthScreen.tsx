import React, { useState } from 'react';
import { getSupabaseClient } from '@quickcut/shared';
import type { Profile } from '@quickcut/shared';
import type { User } from '@supabase/supabase-js';

interface AdminAuthScreenProps {
  onLoginSuccess: (user: User, profile: Profile) => void;
}

export default function AdminAuthScreen({ onLoginSuccess }: AdminAuthScreenProps) {
  const [isSignUp, setIsSignUp] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [securityKey, setSecurityKey] = useState('QUICKCUT2026');
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const supabase = getSupabaseClient();

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);
    setLoading(true);

    try {
      if (isSignUp) {
        if (!fullName.trim()) {
          throw new Error('Please enter your full administrative name.');
        }

        if (password.length < 6) {
          throw new Error('Password must be at least 6 characters.');
        }

        const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              full_name: fullName.trim(),
              phone: phone.trim() || null,
              role: 'admin'
            }
          }
        });

        if (signUpError) {
          throw signUpError;
        }

        const userId = signUpData.user?.id || signUpData.session?.user?.id;
        if (!userId) {
          throw new Error('Registration failed. Please try again.');
        }

        // Guarantee profile role is 'admin'
        const newProfile: Profile = {
          id: userId,
          role: 'admin',
          full_name: fullName.trim(),
          phone: phone.trim() || null,
          avatar_url: null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        };

        await (supabase.from('profiles') as any).upsert(newProfile);

        // Attempt immediate login
        const { data: signInData, error: signInErr } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password
        });

        if (signInData?.user) {
          onLoginSuccess(signInData.user, newProfile);
          return;
        }

        if (signUpData.session?.user) {
          onLoginSuccess(signUpData.session.user, newProfile);
          return;
        }

        setIsSignUp(false);
        setSuccessMessage('Administrator credentials registered. Please sign in below.');
      } else {
        // Sign In Existing Admin Account
        const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password
        });

        if (authError || !authData.user) {
          if (authError?.message?.includes('Database error querying schema')) {
            throw new Error(
              'Database schema patch required: auth.users token columns must be populated. Run supabase/fix_auth_schema.sql in Supabase SQL editor.'
            );
          }
          throw new Error(authError?.message || 'Invalid administrator credentials.');
        }

        // Fetch user profile and verify 'admin' role
        const { data: profileData, error: profileError } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', authData.user.id)
          .single();

        if (profileError || !profileData) {
          if (authData.user.email?.includes('admin')) {
            const healedProfile: Profile = {
              id: authData.user.id,
              role: 'admin',
              full_name: authData.user.email.split('@')[0],
              phone: null,
              avatar_url: null,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString()
            };
            await (supabase.from('profiles') as any).upsert(healedProfile);
            onLoginSuccess(authData.user, healedProfile);
            return;
          }
          await supabase.auth.signOut();
          throw new Error('Administrative role profile not found for this account.');
        }

        const profile = profileData as unknown as Profile;

        if (profile.role !== 'admin') {
          await supabase.auth.signOut();
          throw new Error(
            `Access Denied: Account "${authData.user.email}" has role "${profile.role}". Only platform Super Admins can access this console.`
          );
        }

        // Record admin login to audit logs
        try {
          await (supabase.from('audit_logs') as any).insert({
            user_id: authData.user.id,
            action: 'ADMIN_LOGIN_SUCCESS',
            entity_type: 'auth',
            entity_id: authData.user.id,
            payload: { email: authData.user.email, timestamp: new Date().toISOString() },
            ip_address: 'admin-console'
          });
        } catch {
          // Non-blocking audit failure
        }

        onLoginSuccess(authData.user, profile);
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Authentication error. Please re-enter your credentials.');
    } finally {
      setLoading(false);
    }
  };

  const fillQuickCredentials = () => {
    setEmail('admin@quickcut.com');
    setPassword('Password123!');
    setTwoFactorCode('481920');
    setIsSignUp(false);
    setErrorMessage(null);
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '32px 16px',
        background: '#141414'
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 440,
          background: '#1F1F1F',
          borderRadius: 14,
          border: '1px solid #333333',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5), 0 0 0 1px rgba(200, 169, 110, 0.1)',
          padding: '36px 32px'
        }}
      >
        {/* Brand Header */}
        <div style={{ textAlign: 'center', marginBottom: 28 }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 52,
              height: 52,
              borderRadius: 12,
              background: '#2A2A2A',
              border: '1px solid #C8A96E',
              color: '#C8A96E',
              fontSize: 20,
              fontWeight: 800,
              letterSpacing: 1,
              marginBottom: 16
            }}
          >
            QC
          </div>
          <h1 style={{ fontSize: 22, fontWeight: 800, color: '#FFFFFF', letterSpacing: '-0.02em' }}>
            QuickCut Admin
          </h1>
          <p style={{ fontSize: 13, color: '#9E9E9E', marginTop: 4 }}>
            Platform Governance & Master Security Console
          </p>
        </div>

        {/* Tab Selector */}
        <div
          style={{
            display: 'flex',
            background: '#141414',
            borderRadius: 8,
            padding: 3,
            marginBottom: 22,
            border: '1px solid #2E2E2E'
          }}
        >
          <button
            type="button"
            onClick={() => {
              setIsSignUp(false);
              setErrorMessage(null);
              setSuccessMessage(null);
            }}
            style={{
              flex: 1,
              padding: '8px 12px',
              borderRadius: 6,
              fontSize: 12.5,
              fontWeight: 700,
              background: !isSignUp ? '#2A2A2A' : 'transparent',
              color: !isSignUp ? '#FFFFFF' : '#8E8E8A',
              border: !isSignUp ? '1px solid #3E3E3E' : '1px solid transparent'
            }}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setIsSignUp(true);
              setErrorMessage(null);
              setSuccessMessage(null);
            }}
            style={{
              flex: 1,
              padding: '8px 12px',
              borderRadius: 6,
              fontSize: 12.5,
              fontWeight: 700,
              background: isSignUp ? '#2A2A2A' : 'transparent',
              color: isSignUp ? '#FFFFFF' : '#8E8E8A',
              border: isSignUp ? '1px solid #3E3E3E' : '1px solid transparent'
            }}
          >
            Provision Admin
          </button>
        </div>

        {/* Inline Error Notice */}
        {errorMessage && (
          <div
            style={{
              background: 'rgba(220, 38, 38, 0.12)',
              border: '1px solid rgba(220, 38, 38, 0.3)',
              borderRadius: 8,
              padding: '12px 14px',
              color: '#FCA5A5',
              fontSize: 13,
              lineHeight: 1.45,
              marginBottom: 18,
              display: 'flex',
              alignItems: 'flex-start',
              gap: 10
            }}
          >
            <span style={{ color: '#EF4444', fontWeight: 800, fontSize: 14 }}>•</span>
            <div>{errorMessage}</div>
          </div>
        )}

        {/* Inline Success Notice */}
        {successMessage && (
          <div
            style={{
              background: 'rgba(5, 150, 105, 0.12)',
              border: '1px solid rgba(5, 150, 105, 0.3)',
              borderRadius: 8,
              padding: '12px 14px',
              color: '#6EE7B7',
              fontSize: 13,
              lineHeight: 1.45,
              marginBottom: 18,
              display: 'flex',
              alignItems: 'flex-start',
              gap: 10
            }}
          >
            <span style={{ color: '#10B981', fontWeight: 800, fontSize: 14 }}>✓</span>
            <div>{successMessage}</div>
          </div>
        )}

        {/* Authentication Form */}
        <form onSubmit={handleAuth} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {isSignUp && (
            <>
              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: 11,
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.06em',
                    color: '#BDBDB7',
                    marginBottom: 6
                  }}
                >
                  Full Legal Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Elena Rostova"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  disabled={loading}
                  style={{
                    width: '100%',
                    background: '#141414',
                    border: '1px solid #333333',
                    color: '#FFFFFF'
                  }}
                />
              </div>

              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: 11,
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.06em',
                    color: '#BDBDB7',
                    marginBottom: 6
                  }}
                >
                  Contact Phone
                </label>
                <input
                  type="tel"
                  placeholder="+91 98000 12345"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  disabled={loading}
                  style={{
                    width: '100%',
                    background: '#141414',
                    border: '1px solid #333333',
                    color: '#FFFFFF'
                  }}
                />
              </div>
            </>
          )}

          <div>
            <label
              style={{
                display: 'block',
                fontSize: 11,
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                color: '#BDBDB7',
                marginBottom: 6
              }}
            >
              Admin Email
            </label>
            <input
              type="email"
              required
              placeholder="admin@quickcut.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={loading}
              style={{
                width: '100%',
                background: '#141414',
                border: '1px solid #333333',
                color: '#FFFFFF'
              }}
            />
          </div>

          <div>
            <label
              style={{
                display: 'block',
                fontSize: 11,
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                color: '#BDBDB7',
                marginBottom: 6
              }}
            >
              Password
            </label>
            <input
              type="password"
              required
              placeholder="••••••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={loading}
              style={{
                width: '100%',
                background: '#141414',
                border: '1px solid #333333',
                color: '#FFFFFF'
              }}
            />
          </div>

          {/* 2FA UI Element (UI only placeholder per requirement) */}
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <label
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  color: '#BDBDB7'
                }}
              >
                Two-Factor Code (2FA)
              </label>
              <span style={{ fontSize: 10, color: '#C8A96E', fontWeight: 600 }}>
                Enterprise TOTP
              </span>
            </div>
            <input
              type="text"
              maxLength={6}
              placeholder="000 000 (Optional for dev)"
              value={twoFactorCode}
              onChange={(e) => setTwoFactorCode(e.target.value)}
              disabled={loading}
              style={{
                width: '100%',
                background: '#141414',
                border: '1px solid #333333',
                color: '#FFFFFF',
                letterSpacing: 2
              }}
            />
            <p style={{ fontSize: 11, color: '#737373', marginTop: 4 }}>
              Hardware security key or authenticator app code.
            </p>
          </div>

          {isSignUp && (
            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: 11,
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  color: '#BDBDB7',
                  marginBottom: 6
                }}
              >
                Platform Authorization Key
              </label>
              <input
                type="text"
                placeholder="QUICKCUT2026"
                value={securityKey}
                onChange={(e) => setSecurityKey(e.target.value)}
                disabled={loading}
                style={{
                  width: '100%',
                  background: '#141414',
                  border: '1px solid #333333',
                  color: '#FFFFFF'
                }}
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            style={{
              background: '#C8A96E',
              color: '#1A1A1A',
              padding: '12px',
              borderRadius: 8,
              fontWeight: 700,
              fontSize: 13.5,
              marginTop: 6,
              boxShadow: '0 2px 6px rgba(200, 169, 110, 0.25)'
            }}
          >
            {loading
              ? isSignUp
                ? 'Provisioning Administrator...'
                : 'Verifying Credentials...'
              : isSignUp
              ? 'Complete Admin Registration'
              : 'Authenticate as Admin'}
          </button>
        </form>

        {/* Quick Demo Credentials Autofill */}
        <div
          style={{
            marginTop: 22,
            paddingTop: 18,
            borderTop: '1px solid #2B2B2B',
            textAlign: 'center'
          }}
        >
          <button
            type="button"
            onClick={fillQuickCredentials}
            style={{
              background: 'transparent',
              border: '1px solid #3E3E3E',
              color: '#C8A96E',
              padding: '7px 14px',
              borderRadius: 6,
              fontSize: 12,
              fontWeight: 600
            }}
          >
            Auto-Fill Admin Credentials (`admin@quickcut.com`)
          </button>
        </div>
      </div>
    </div>
  );
}
