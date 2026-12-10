import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.jsx';
import { CartProvider } from './context/CartContext.jsx';
import { WishlistProvider } from './context/WishlistContext.jsx';
import MainLayout from './layouts/MainLayout.jsx';
import CartPage from './pages/CartPage.jsx';
import HomePage from './pages/HomePage.jsx';
import ProductsPage from './pages/ProductsPage.jsx';
import WishlistPage from './pages/WishlistPage.jsx';

function RouteUnavailablePage() {
  return (
    <section className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs">
      <h1 className="text-xl font-bold text-slate-900">Section Coming Soon</h1>
      <p className="mt-2 text-sm text-slate-600">
        This page will be implemented in an upcoming task. You can continue browsing the product
        catalog in the meantime.
      </p>
      <Link
        to="/products"
        className="mt-5 inline-flex items-center rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700"
      >
        Browse Products
      </Link>
    </section>
  );
}

/**
 * Root application router wrapped with auth, wishlist, and cart providers.
 */
export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <WishlistProvider>
          <CartProvider>
            <MainLayout>
              <Routes>
                <Route path="/" element={<ProductsPage />} />
                <Route path="/products" element={<ProductsPage />} />
                <Route path="/wishlist" element={<WishlistPage />} />
                <Route path="/cart" element={<CartPage />} />
                <Route path="/system-status" element={<HomePage />} />
                <Route path="*" element={<RouteUnavailablePage />} />
              </Routes>
            </MainLayout>
          </CartProvider>
        </WishlistProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
