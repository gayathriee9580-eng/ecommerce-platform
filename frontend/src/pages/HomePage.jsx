import { useEffect, useState } from 'react';
import { Activity, CheckCircle2, AlertCircle } from 'lucide-react';
import { fetchHealthStatus } from '../services/healthService.js';

/**
 * Initial landing page displaying real-time backend health verification.
 */
export default function HomePage() {
  const [health, setHealth] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;

    async function loadHealth() {
      try {
        const data = await fetchHealthStatus();
        if (isMounted) {
          setHealth(data);
        }
      } catch (err) {
        if (isMounted) {
          setError(err.response?.data?.message || err.message || 'Unable to reach backend API');
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    loadHealth();
    return () => {
      isMounted = false;
    };
  }, []);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
          <Activity className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Role-Based E-Commerce Platform
          </h1>
          <p className="text-sm text-slate-600">
            Task 1 workspace initialization and service connectivity check.
          </p>
        </div>
      </div>

      <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
          Backend Health Status
        </h2>

        {loading && <p className="mt-3 text-sm text-slate-600">Checking /api/health...</p>}

        {!loading && error && (
          <div className="mt-3 flex items-center gap-2 text-sm text-amber-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {!loading && health && (
          <div className="mt-3 space-y-2 text-sm text-slate-700">
            <div className="flex items-center gap-2 font-medium text-emerald-700">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{health.message}</span>
            </div>
            <p>
              <span className="font-medium text-slate-900">Environment:</span>{' '}
              {health.environment}
            </p>
            <p>
              <span className="font-medium text-slate-900">Database:</span>{' '}
              {health.database?.status}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
