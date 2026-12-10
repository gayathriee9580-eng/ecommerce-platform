import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AUTH_TOKEN_KEY } from '../services/api.js';
import { fetchCurrentUser } from '../services/authService.js';

const AuthContext = createContext(null);

/**
 * Provides backend-verified authentication state and role helpers to the UI.
 */
export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => {
    if (typeof window === 'undefined') return null;
    return window.localStorage.getItem(AUTH_TOKEN_KEY);
  });
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(token));

  const clearSession = useCallback(() => {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(AUTH_TOKEN_KEY);
    }
    setToken(null);
    setUser(null);
  }, []);

  const verifySession = useCallback(async () => {
    if (!token) {
      setUser(null);
      setLoading(false);
      return null;
    }

    setLoading(true);
    try {
      const verifiedUser = await fetchCurrentUser();
      setUser(verifiedUser);
      return verifiedUser;
    } catch {
      clearSession();
      return null;
    } finally {
      setLoading(false);
    }
  }, [token, clearSession]);

  useEffect(() => {
    verifySession();
  }, [verifySession]);

  const setSession = useCallback((nextToken, nextUser = null) => {
    if (typeof window !== 'undefined' && nextToken) {
      window.localStorage.setItem(AUTH_TOKEN_KEY, nextToken);
    }
    setToken(nextToken);
    if (nextUser) {
      setUser(nextUser);
    }
  }, []);

  const value = useMemo(
    () => ({
      user,
      token,
      loading,
      isAuthenticated: Boolean(user && token),
      setSession,
      logout: clearSession,
      refreshUser: verifySession,
    }),
    [user, token, loading, setSession, clearSession, verifySession]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/**
 * Accesses the current authentication context.
 */
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider.');
  }
  return context;
}

export default AuthContext;
