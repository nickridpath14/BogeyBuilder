import { supabase } from './config.js';

let pendingEmail = '';
let suppressAuthEvents = false;
export let isMfaVerified = false;

let currentOperation = null; // 'signin' | 'signup'

// Check and restore session when module loads with timeout handling
const SESSION_CHECK_TIMEOUT = 10000; // 10 seconds

async function checkSessionWithTimeout() {
  return new Promise((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      reject(new Error('Session check timed out'));
    }, SESSION_CHECK_TIMEOUT);
    
    supabase.auth.getSession()
      .then(({ data }) => {
        clearTimeout(timeoutId);
        resolve(data);
      })
      .catch(err => {
        clearTimeout(timeoutId);
        reject(err);
      });
  });
}

try {
  const { session } = await checkSessionWithTimeout();
  
  if (session?.user) {
    isMfaVerified = true;
    const checkingEl = document.getElementById('auth-checking');
    const cardEl = document.getElementById('auth-card');
    
    // Hide the checking indicator
    if (checkingEl) checkingEl.classList.add('hidden');
    
    // Show the auth card and trigger change callback immediately
    if (cardEl) cardEl.classList.remove('hidden');
    
    // Trigger initial auth state change with the logged-in user
    onAuthChange(session.user);
  } else {
    const checkingEl = document.getElementById('auth-checking');
    const cardEl = document.getElementById('auth-card');
    
    // Hide the checking indicator  
    if (checkingEl) checkingEl.classList.add('hidden');
    
    // Show auth card for login/signup
    if (cardEl) cardEl.classList.remove('hidden');
  }
} catch (err) {
  console.error('Session check failed:', err);
  
  // Update the UI to show error state
  const checkingEl = document.getElementById('auth-checking');
  if (checkingEl) {
    checkingEl.textContent = 'Session check timed out. Please refresh.';
    checkingEl.classList.add('text-rose-400', 'font-semibold');
  }
}

export function initAuthUI(onAuthChange) {
  const checkingEl = document.getElementById('auth-checking');
  const cardEl = document.getElementById('auth-card');
  const stepCreds = document.getElementById('auth-step-credentials');
  const stepOtp = document.getElementById('auth-step-otp');
  const statusEl = document.getElementById('auth-status');
  const otpPromptEl = document.getElementById('auth-otp-prompt');
  const otpInputEl = document.getElementById('auth-otp-code');

  function setStatus(message, isError = true) {
    statusEl.textContent = message;
    statusEl.classList.toggle('text-rose-400', isError);
    statusEl.classList.toggle('text-emerald-400', !isError);
  }

  function resetToCredentials() {
    setStatus('');
    stepOtp.classList.add('hidden');
    stepCreds.classList.remove('hidden');
    currentOperation = null;
  }

  async function withBusy(btn, fn) {
    btn.disabled = true;
    btn.classList.add('opacity-60', 'cursor-wait');
    try {
      await fn();
    } finally {
      btn.disabled = false;
      btn.classList.remove('opacity-60', 'cursor-wait');
    }
  }

  function showOtpStep(email, message) {
    pendingEmail = email;
    otpInputEl.value = '';
    otpPromptEl.textContent = `Enter the 6-digit MFA code sent to ${email}.`;
    stepCreds.classList.add('hidden');
    stepOtp.classList.remove('hidden');
    setStatus(message, false);
    otpInputEl.focus();
  }

  document.getElementById('btn-auth-back').onclick = resetToCredentials;

  // ========== SIGN UP FLOW ==========
  const btnSignup = document.getElementById('btn-signup');
  btnSignup.onclick = () => withBusy(btnSignup, async () => {
    currentOperation = 'signup';
    
    const username = document.getElementById('auth-username').value.trim();
    const email = document.getElementById('auth-email').value.trim();
    const password = document.getElementById('auth-password').value;

    if (!username || !email || !password) {
      setStatus('Username, email, and password are required.');
      return;
    }
    if (password.length < 6) {
      setStatus('Password must be at least 6 characters.');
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

    // If session exists in response, use it directly
    if (data?.session) {
      isMfaVerified = true;
      onAuthChange(data.session.user);
      resetToCredentials();
      currentOperation = null;
      return;
    }

    showOtpStep(email, 'Account created! Check your email for the 6-digit MFA code. Click "Resend" if you do not receive it within a minute.');
    currentOperation = null;
  });

  // ========== SIGN IN FLOW ==========
  const btnLogin = document.getElementById('btn-login');
  btnLogin.onclick = () => withBusy(btnLogin, async () => {
    currentOperation = 'signin';

    const emailOrUsernameInput = document.getElementById('auth-email').value.trim();
    const password = document.getElementById('auth-password').value;

    if (!emailOrUsernameInput || !password) {
      setStatus('Please enter either an email or username, and your password.');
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

    showOtpStep(emailOrUsernameInput, 'Password verified! Check your email for the 6-digit MFA code. Click "Resend" if you do not receive it within 2 minutes.');
    
  }, () => { currentOperation = null; });
});

  // ========== VERIFY MFA CODE ==========
  const btnVerify = document.getElementById('btn-verify-otp');
  btnVerify.onclick = () => withBusy(btnVerify, async () => {
    const token = otpInputEl.value.trim();
    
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
    resetToCredentials();
    onAuthChange(data.user);
  });

  // ========== RESEND CODE ==========
  const btnResend = document.getElementById('btn-resend-otp');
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
