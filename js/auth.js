import { supabase } from './config.js';

let pendingEmail = '';
export let isMfaVerified = false;
let currentOperation = null; // 'signin' | 'signup'

const SESSION_CHECK_TIMEOUT = 10000; // 10 seconds

export async function checkInitialSession() {
  const checkingEl = document.getElementById('auth-checking');
  const cardEl = document.getElementById('auth-card');

  try {
    const data = await new Promise((resolve, reject) => {
      const timeoutId = setTimeout(() => {
        reject(new Error('Session check timed out'));
      }, SESSION_CHECK_TIMEOUT);

      supabase.auth.getSession()
        .then(({ data: sessionData, error }) => {
          clearTimeout(timeoutId);
          if (error) reject(error);
          else resolve(sessionData);
        })
        .catch((err) => {
          clearTimeout(timeoutId);
          reject(err);
        });
    });

    const session = data?.session ?? null;

    if (checkingEl) {
      checkingEl.classList.add('hidden');
      checkingEl.classList.remove('text-rose-400', 'font-semibold');
    }

    if (session?.user) {
      isMfaVerified = true;
    } else if (cardEl) {
      cardEl.classList.remove('hidden');
    }

    return session;
  } catch (err) {
    console.error('Session check failed:', err);
    if (checkingEl) {
      checkingEl.textContent = 'Session check timed out. Please refresh.';
      checkingEl.classList.add('text-rose-400', 'font-semibold');
    }
    if (cardEl) {
      cardEl.classList.remove('hidden');
    }
    return null;
  }
}

export function initAuthUI(onAuthChange) {
  const stepCreds = document.getElementById('auth-step-credentials');
  const stepOtp = document.getElementById('auth-step-otp');
  const statusEl = document.getElementById('auth-status');
  const otpPromptEl = document.getElementById('auth-otp-prompt');
  const otpInputEl = document.getElementById('auth-otp-code');
  const cardEl = document.getElementById('auth-card');

  function setStatus(message, isError = true) {
    if (!statusEl) return;
    statusEl.textContent = message;
    statusEl.classList.toggle('text-rose-400', isError);
    statusEl.classList.toggle('text-emerald-400', !isError);
  }

  function resetToCredentials() {
    setStatus('');
    if (stepOtp) stepOtp.classList.add('hidden');
    if (stepCreds) stepCreds.classList.remove('hidden');
    currentOperation = null;
  }

  async function withBusy(btn, fn, onError) {
    if (!btn) {
      try {
        await fn();
      } catch (err) {
        if (onError) onError(err);
        else throw err;
      }
      return;
    }
    btn.disabled = true;
    btn.classList.add('opacity-60', 'cursor-wait');
    try {
      await fn();
    } catch (err) {
      if (onError) onError(err);
      else throw err;
    } finally {
      btn.disabled = false;
      btn.classList.remove('opacity-60', 'cursor-wait');
    }
  }

  function showOtpStep(email, message) {
    pendingEmail = email;
    if (otpInputEl) otpInputEl.value = '';
    if (otpPromptEl) otpPromptEl.textContent = `Enter the 6-digit MFA code sent to ${email}.`;
    if (stepCreds) stepCreds.classList.add('hidden');
    if (stepOtp) stepOtp.classList.remove('hidden');
    setStatus(message, false);
    if (otpInputEl) otpInputEl.focus();
  }

  const btnBack = document.getElementById('btn-auth-back');
  if (btnBack) btnBack.onclick = resetToCredentials;

  // ========== SIGN UP FLOW ==========
  const btnSignup = document.getElementById('btn-signup');
  if (btnSignup) {
    btnSignup.onclick = () => withBusy(btnSignup, async () => {
      currentOperation = 'signup';

      const username = document.getElementById('auth-username')?.value.trim() || '';
      const email = document.getElementById('auth-email')?.value.trim() || '';
      const password = document.getElementById('auth-password')?.value || '';

      if (!username || !email || !password) {
        setStatus('Username, email, and password are required.');
        currentOperation = null;
        return;
      }
      if (password.length < 6) {
        setStatus('Password must be at least 6 characters.');
        currentOperation = null;
        return;
      }

      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            username,
            mfa_type: 'email'
          }
        }
      });

      if (error) {
        currentOperation = null;
        setStatus(error.message);
        return;
      }

      if (data?.session) {
        isMfaVerified = true;
        if (cardEl) cardEl.classList.add('hidden');
        onAuthChange(data.session.user);
        resetToCredentials();
        currentOperation = null;
        return;
      }

      showOtpStep(email, 'Account created! Check your email for the 6-digit MFA code. Click "Resend" if you do not receive it within a minute.');
      currentOperation = null;
    }, () => {
      currentOperation = null;
    });
  }

  // ========== SIGN IN FLOW ==========
  const btnLogin = document.getElementById('btn-login');
  if (btnLogin) {
    btnLogin.onclick = () => withBusy(btnLogin, async () => {
      currentOperation = 'signin';

      const emailOrUsernameInput = document.getElementById('auth-email')?.value.trim() || '';
      const password = document.getElementById('auth-password')?.value || '';

      if (!emailOrUsernameInput || !password) {
        setStatus('Please enter either an email or username, and your password.');
        currentOperation = null;
        return;
      }

      const { data: authData, error: authErr } = await supabase.auth.signInWithPassword({
        email: emailOrUsernameInput,
        password
      });

      if (authErr) {
        setStatus(authErr.message);
        currentOperation = null;
        return;
      }

      const { data: otpData, error: otpErr } = await supabase.auth.signInWithOtp({
        email: emailOrUsernameInput,
        options: {
          captcha_solution: null
        }
      });

      if (otpErr && !otpData?.token) {
        showOtpStep(emailOrUsernameInput, 'Password verified! Check your email for the MFA code.');
        return;
      }

      await supabase.auth.signOut();
      isMfaVerified = false;

      showOtpStep(emailOrUsernameInput, 'Password verified! Check your email for the 6-digit MFA code. Click "Resend" if you do not receive it within 2 minutes.');
    }, () => {
      currentOperation = null;
    });
  }

  // ========== VERIFY MFA CODE ==========
  const btnVerify = document.getElementById('btn-verify-otp');
  if (btnVerify) {
    btnVerify.onclick = () => withBusy(btnVerify, async () => {
      const token = otpInputEl?.value.trim() || '';

      if (!token || token.length !== 6 || !/^\d{6}$/.test(token)) {
        setStatus('Please enter a valid 6-digit code.');
        return;
      }

      const { data, error } = await supabase.auth.verifyOtp({
        email: pendingEmail,
        token,
        type: 'email'
      });

      if (error) {
        setStatus(error.message);
        return;
      }

      isMfaVerified = true;
      if (cardEl) cardEl.classList.add('hidden');
      resetToCredentials();
      onAuthChange(data.user);
    });
  }

  // ========== RESEND CODE ==========
  const btnResend = document.getElementById('btn-resend-otp');
  if (btnResend) {
    btnResend.onclick = () => withBusy(btnResend, async () => {
      if (!pendingEmail) return;

      const { error } = await supabase.auth.signInWithOtp({
        email: pendingEmail,
        options: { shouldCreateUser: false, captcha_solution: null }
      });

      if (error) {
        setStatus(error.message);
      } else {
        setStatus('A new MFA code was sent to your email.', false);
      }
    });
  }
}