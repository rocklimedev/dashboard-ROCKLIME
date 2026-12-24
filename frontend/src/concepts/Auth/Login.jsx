import './Login.styles.css';
// src/pages/auth/Login.jsx
import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useLoginMutation, useStartZohoLoginMutation } from '../../api/authApi';
import ZohoIcon from '../../components/Common/ZohoIcon';
import { useAuth } from '../../context/AuthContext';
import logo from '../../assets/img/logo.png';
import {
  MailOutlined,
  LockOutlined,
  EyeOutlined,
  EyeInvisibleOutlined,
} from '../../components/Common/AppIcons.js';
import { toast } from 'sonner';
const Login = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loginMutation, loginState] = useLoginMutation();
  const [startZoho, startState] = useStartZohoLoginMutation();
  const busy = loginState.isLoading || startState.isLoading;
  const { login: authLogin, auth } = useAuth();
  const navigate = useNavigate();

  // Redirect if already logged in
  useEffect(() => {
    if (auth?.token) {
      navigate('/', { replace: true });
    }
  }, [auth?.token, navigate]);

  // Sent here because the login expired or the account was disabled
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('expired')) {
      toast.warning('Your session has ended. Please sign in again.');
    }
  }, []);

  const signIn = React.useCallback(
    async (credentials, remember) => {
      try {
        const response = await loginMutation(credentials).unwrap();
        const token = response.accessToken;
        if (!token) throw new Error('No access token received');

        // Store token
        if (remember) {
          localStorage.setItem('token', token);
          sessionStorage.removeItem('token');
        } else {
          sessionStorage.setItem('token', token);
          localStorage.removeItem('token');
        }

        await authLogin(token, response.user || null);
        navigate('/', { replace: true });
      } catch (err) {
        // Server unreachable / down / network error
        const isServerDown =
          !err ||
          err.status === 'FETCH_ERROR' ||
          err.status === 'PARSING_ERROR' ||
          err.originalStatus === 0 ||
          err?.error === 'TypeError: Failed to fetch' ||
          !err?.data;

        if (isServerDown) {
          toast.error('Server is down. Please try again later.');
          return;
        }

        // Backend returned proper error
        toast.error(
          'Login failed! ' + (err?.data?.message || err.message || 'Something went wrong'),
        );
      }
    },
    [loginMutation, authLogin, navigate],
  );

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!busy) signIn({ email, password }, rememberMe);
  };

  const handleZoho = async () => {
    try {
      const { url, verifier, state } = await startZoho().unwrap();
      sessionStorage.setItem('zohoLogin', JSON.stringify({ verifier, state, rememberMe }));
      window.location.assign(url);
    } catch (err) {
      toast.error(err?.data?.message || 'Unable to start Zoho sign-in.');
    }
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (!params.has('code') && !params.has('error')) return;
    window.history.replaceState(window.history.state, '', window.location.pathname);
    const pending = JSON.parse(sessionStorage.getItem('zohoLogin') || 'null');
    sessionStorage.removeItem('zohoLogin');
    if (auth?.token) return;
    if (!pending?.state || pending.state !== params.get('state') || !params.get('code')) {
      toast.error('Zoho sign-in was cancelled or expired. Please try again.');
      return;
    }
    signIn(
      { provider: 'zoho', code: params.get('code'), verifier: pending.verifier },
      pending.rememberMe,
    );
  }, [auth?.token, signIn]);

  if (auth?.token) return null;

  return (
    <main className="cm-login">
      <section className="cm-login-panel" aria-labelledby="login-title">
        <form onSubmit={handleSubmit} aria-busy={busy}>
          <img className="cm-login-logo" src={logo} alt="CM Trading Co." />
          <h1 id="login-title">Welcome back</h1>
          <p>Sign in to CM Trading Co. ERP</p>

          <button
            type="button"
            className="cm-login-action cm-login-zoho"
            disabled={busy}
            onClick={handleZoho}
          >
            <span aria-hidden="true">
              <ZohoIcon style={{ width: 60, height: 20 }} />
            </span>
            {startState.isLoading ? 'Connecting to Zoho…' : 'Continue with Zoho'}
          </button>
          <div className="cm-login-divider">or sign in with email</div>

          <label htmlFor="login-email">Email address</label>
          <div className="cm-login-field">
            <MailOutlined aria-hidden="true" />
            <input
              id="login-email"
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
            />
          </div>

          <label htmlFor="login-password">Password</label>
          <div className="cm-login-field">
            <LockOutlined aria-hidden="true" />
            <input
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
            />
            <button
              type="button"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              onClick={() => setShowPassword(!showPassword)}
            >
              {showPassword ? <EyeInvisibleOutlined /> : <EyeOutlined />}
            </button>
          </div>

          <div className="cm-login-options">
            <label>
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
              />
              Remember me
            </label>
            <Link to="/forgot-password">Forgot password?</Link>
          </div>
          <button type="submit" className="cm-login-action cm-login-submit" disabled={busy}>
            {loginState.isLoading ? 'Signing in…' : 'Sign in'}
          </button>
          <p className="cm-login-signup">
            New here? <Link to="/signup">Create an account</Link>
          </p>
        </form>
      </section>
      <div className="cm-login-photo" aria-hidden="true" />
    </main>
  );
};

export default Login;
