import React, { useState } from 'react';
import { Lock, Mail } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';

interface LoginViewProps {
  onOpenPublicForm: () => void;
}

export const LoginView: React.FC<LoginViewProps> = ({ onOpenPublicForm }) => {
  const { signInWithGoogle, signInWithEmail, authError } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [localError, setLocalError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const formatAuthError = (err: unknown): string => {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('auth/operation-not-allowed')) {
      return 'Email/Password sign-in is not enabled in Firebase Console yet. Use "Continue with Google" (with your invited email), or ask the Owner to enable Email/Password under Firebase Console → Authentication → Sign-in method.';
    }
    if (msg.includes('auth/invalid-credential') || msg.includes('auth/wrong-password') || msg.includes('auth/user-not-found')) {
      return 'Incorrect email or password. If you were invited with Google, click "Continue with Google" above.';
    }
    if (msg.includes('auth/popup-blocked')) {
      return 'Sign-in popup was blocked by your browser. Please allow popups and try again.';
    }
    return msg || 'Sign-in failed.';
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    setSubmitting(true);
    try {
      await signInWithEmail(email, password);
    } catch (err) {
      setLocalError(formatAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setLocalError('');
    setSubmitting(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setLocalError(formatAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const displayError = localError || authError;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col lg:grid lg:grid-cols-12">
      {/* Visual Studio Panel */}
      <div className="relative lg:col-span-7 min-h-[220px] lg:min-h-screen bg-slate-900 overflow-hidden flex items-end p-6 lg:p-12">
        <img
          src="./src/assets/images/studio_detailing_bay_1796549793429.jpg"
          alt="3M Car Care Studio detailing bay in Aundh Balewadi"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-slate-950/20" />
        <div className="relative z-10 max-w-xl">
          <p className="text-xs font-semibold tracking-wide text-red-400">
            3M Car Care Studio · Aundh Balewadi
          </p>
          <h1 className="mt-2 font-display text-2xl sm:text-4xl font-bold text-white leading-tight [text-wrap:balance]">
            Every enquiry, follow-up, bay slot, and vehicle delivery in one studio workspace.
          </h1>
        </div>
      </div>

      {/* Auth Panel */}
      <div className="lg:col-span-5 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-sm space-y-6">
          <div>
            <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              Team Sign In
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Sign in with your studio Google or team email account.
            </p>
          </div>

          {displayError && (
            <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 p-3 text-xs text-red-700 dark:text-red-300">
              {displayError}
            </div>
          )}

          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleGoogleLogin()}
            className="w-full min-h-[46px] flex items-center justify-center gap-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 text-sm font-semibold text-slate-900 dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-50"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.9-5.4 3.9-3.2 0-5.9-2.7-5.9-6s2.7-6 5.9-6c1.8 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.1-1.1-.2-1.6H12z"
              />
            </svg>
            <span>Continue with Google</span>
          </button>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
            <span className="mx-3 text-xs text-slate-400">or email &amp; password</span>
            <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
          </div>

          <form onSubmit={handleEmailLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Work Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="advisor@3mpune.in"
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-red-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-red-600"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[46px] rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-semibold transition-colors disabled:opacity-50"
            >
              {submitting ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
            <span>Customer enquiry?</span>
            <button
              type="button"
              onClick={onOpenPublicForm}
              className="font-semibold text-red-600 dark:text-red-400 hover:underline py-1"
            >
              Open Public Lead Form
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
