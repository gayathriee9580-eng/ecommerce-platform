import { useContext, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import {
  Heart,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Package,
  ShoppingBag,
  ShoppingCart,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import CartContext from '../context/CartContext.jsx';
import WishlistContext from '../context/WishlistContext.jsx';

const ROLE_BADGES = {
  admin: { label: 'Admin', className: 'bg-purple-50 text-purple-700 ring-purple-200' },
  sales: { label: 'Sales Person', className: 'bg-amber-50 text-amber-700 ring-amber-200' },
  user: { label: 'Customer', className: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
};

/**
 * Returns navigation links tailored to the authenticated user's role.
 * @param {string | undefined} role
 * @returns {Array<{ to: string, label: string, icon: React.ComponentType<{ className?: string }>, badgeKey?: 'wishlist' | 'cart' }>}
 */
export function getRoleNavigationLinks(role) {
  const baseLinks = [{ to: '/products', label: 'Products', icon: Package }];

  if (role === 'admin') {
    return [
      ...baseLinks,
      { to: '/admin/dashboard', label: 'Admin Dashboard', icon: LayoutDashboard },
      { to: '/admin/users', label: 'Manage Users', icon: Users },
      { to: '/manage/products', label: 'All Products', icon: ShoppingBag },
    ];
  }

  if (role === 'sales') {
    return [
      ...baseLinks,
      { to: '/sales/dashboard', label: 'Sales Dashboard', icon: LayoutDashboard },
      { to: '/manage/products', label: 'My Products', icon: ShoppingBag },
    ];
  }

  if (role === 'user') {
    return [
      ...baseLinks,
      { to: '/wishlist', label: 'Wishlist', icon: Heart, badgeKey: 'wishlist' },
      { to: '/cart', label: 'Cart', icon: ShoppingCart, badgeKey: 'cart' },
      { to: '/orders', label: 'My Orders', icon: ShoppingBag },
    ];
  }

  return baseLinks;
}

/**
 * Responsive role-aware navigation header with desktop bar, live wishlist/cart
 * counts, and mobile drawer.
 */
export default function Navbar() {
  const { user, isAuthenticated, logout } = useAuth();
  const wishlistCtx = useContext(WishlistContext);
  const cartCtx = useContext(CartContext);
  const [mobileOpen, setMobileOpen] = useState(false);

  const wishlistCount = wishlistCtx?.count ?? 0;
  const cartCount = cartCtx?.totalItems ?? 0;

  const badgeCounts = {
    wishlist: wishlistCount,
    cart: cartCount,
  };

  const navLinks = getRoleNavigationLinks(isAuthenticated ? user?.role : undefined);
  const roleBadge = user?.role ? ROLE_BADGES[user.role] || ROLE_BADGES.user : null;

  const linkClassName = ({ isActive }) =>
    `inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium transition ${
      isActive
        ? 'bg-indigo-50 text-indigo-700'
        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
    }`;

  function renderNavBadge(badgeKey) {
    if (!badgeKey) return null;
    const count = badgeCounts[badgeKey] ?? 0;
    return (
      <span
        data-testid={`${badgeKey}-count`}
        className="ml-0.5 inline-flex min-w-5 items-center justify-center rounded-full bg-indigo-100 px-1.5 py-0.5 text-xs font-semibold text-indigo-700"
      >
        {count}
      </span>
    );
  }

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <Link
          to="/products"
          className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-slate-900"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
            <ShoppingBag className="h-5 w-5" aria-hidden="true" />
          </span>
          <span>ShopSphere</span>
        </Link>

        {/* Desktop navigation */}
        <nav aria-label="Main navigation" className="hidden items-center gap-1 md:flex">
          {navLinks.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink key={item.to} to={item.to} className={linkClassName}>
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{item.label}</span>
                {renderNavBadge(item.badgeKey)}
              </NavLink>
            );
          })}
        </nav>

        {/* Desktop auth controls */}
        <div className="hidden items-center gap-3 md:flex">
          {isAuthenticated && user ? (
            <>
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5">
                <span className="text-sm font-medium text-slate-900">{user.name}</span>
                {roleBadge && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${roleBadge.className}`}
                  >
                    {roleBadge.label}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={logout}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Logout
              </button>
            </>
          ) : (
            <>
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100"
              >
                <LogIn className="h-4 w-4" aria-hidden="true" />
                Login
              </Link>
              <Link
                to="/register"
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-indigo-700"
              >
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                Register
              </Link>
            </>
          )}
        </div>

        {/* Mobile menu toggle */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          aria-controls="mobile-nav-menu"
          aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
          className="inline-flex items-center justify-center rounded-xl border border-slate-200 p-2 text-slate-700 transition hover:bg-slate-100 md:hidden focus:outline-none focus:ring-2 focus:ring-indigo-500"
        >
          {mobileOpen ? (
            <X className="h-5 w-5" aria-hidden="true" />
          ) : (
            <Menu className="h-5 w-5" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div
          id="mobile-nav-menu"
          className="border-t border-slate-200 bg-white px-4 py-4 md:hidden"
        >
          <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
            {navLinks.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileOpen(false)}
                  className={linkClassName}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span>{item.label}</span>
                  {renderNavBadge(item.badgeKey)}
                </NavLink>
              );
            })}
          </nav>

          <div className="mt-4 border-t border-slate-100 pt-4">
            {isAuthenticated && user ? (
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-slate-900">{user.name}</span>
                  {roleBadge && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${roleBadge.className}`}
                    >
                      {roleBadge.label}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    logout();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  Logout
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <Link
                  to="/login"
                  onClick={() => setMobileOpen(false)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  <LogIn className="h-4 w-4" aria-hidden="true" />
                  Login
                </Link>
                <Link
                  to="/register"
                  onClick={() => setMobileOpen(false)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-700"
                >
                  <UserPlus className="h-4 w-4" aria-hidden="true" />
                  Register
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
