import Navbar from '../components/Navbar.jsx';

/**
 * Root application layout with role-aware navigation header and main content container.
 */
export default function MainLayout({ children }) {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <Navbar />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">{children}</main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 py-5 text-xs text-slate-500 sm:flex-row sm:px-6">
          <span>ShopSphere — Role-Based E-Commerce Platform</span>
          <span>Powered by React, Express, MongoDB &amp; Cloudinary</span>
        </div>
      </footer>
    </div>
  );
}
