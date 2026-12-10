import { Link } from 'react-router-dom';
import { Lock, LogIn, UserPlus } from 'lucide-react';

/**
 * Reusable prompt shown when an unauthenticated visitor opens a protected page.
 */
export default function AuthPromptCard({
  title = 'Sign in required',
  message = 'Please log in or create an account to access your saved items and shopping cart.',
}) {
  return (
    <section className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
        <Lock className="h-6 w-6" aria-hidden="true" />
      </div>
      <h1 className="mt-4 text-xl font-bold text-slate-900">{title}</h1>
      <p className="mt-2 text-sm text-slate-600">{message}</p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-indigo-700"
        >
          <LogIn className="h-4 w-4" aria-hidden="true" />
          Login
        </Link>
        <Link
          to="/register"
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
        >
          <UserPlus className="h-4 w-4" aria-hidden="true" />
          Register
        </Link>
      </div>
    </section>
  );
}
