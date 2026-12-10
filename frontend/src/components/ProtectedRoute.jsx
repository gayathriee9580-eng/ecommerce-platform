import { Link, Navigate, useLocation } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import LoadingState from './LoadingState.jsx';
import { useAuth } from '../context/AuthContext.jsx';

/**
 * Reusable access-denied card shown when an authenticated user lacks the required role.
 */
export function AccessDeniedNotice({ requiredRoles = [], currentRole = '' }) {
  return (
    <section
      role="alert"
      className="mx-auto max-w-lg rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-xs"
    >
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-rose-600">
        <ShieldAlert className="h-6 w-6" aria-hidden="true" />
      </div>
      <h1 className="mt-4 text-xl font-bold text-slate-900">Access Denied</h1>
      <p className="mt-2 text-sm text-slate-600">
        Your account role (<span className="font-semibold">{currentRole || 'unknown'}</span>) does
        not have permission to view this page
        {requiredRoles.length > 0 ? ` (required: ${requiredRoles.join(' or ')})` : ''}.
      </p>
      <Link
        to="/products"
        className="mt-5 inline-flex items-center rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700"
      >
        Back to Products
      </Link>
    </section>
  );
}

/**
 * Protects routes by requiring authentication and optionally restricting to specific roles.
 * Unauthenticated visitors are redirected to /login; unauthorized roles see Access Denied.
 */
export default function ProtectedRoute({ allowedRoles, children }) {
  const { user, isAuthenticated, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <LoadingState count={3} message="Verifying access..." />;
  }

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  if (Array.isArray(allowedRoles) && allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    return <AccessDeniedNotice requiredRoles={allowedRoles} currentRole={user.role} />;
  }

  return children;
}
