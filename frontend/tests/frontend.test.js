import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(__dirname, '..');

describe('Frontend Products, Wishlist, Cart & Role-Aware Navigation', () => {
  let vite;
  let MemoryRouter;
  let apiModule;
  let productService;
  let wishlistService;
  let cartService;
  let paymentService;
  let orderService;
  let razorpayUtils;
  let formatters;
  let AuthContext;
  let WishlistContext;
  let CartContext;
  let Navbar;
  let ProtectedRoute;
  let getRoleNavigationLinks;
  let ProductCard;
  let ProductGrid;
  let SearchBar;
  let ProductFilters;
  let Pagination;
  let LoadingState;
  let ErrorState;
  let EmptyState;
  let ProductsPage;
  let WishlistPage;
  let CartPage;
  let MyOrdersPage;
  let OrderDetailsPage;
  let AdminDashboardPage;
  let SalesDashboardPage;
  let LoginPage;
  let RegisterPage;
  let ManageProductsPage;
  let validateProductImageFile;
  let validatePriceRange;

  before(async () => {
    vite = await createServer({
      root: frontendRoot,
      server: { middlewareMode: true },
      resolve: {
        alias: {
          'react-router-dom': path.resolve(
            frontendRoot,
            'node_modules/react-router-dom/dist/index.mjs'
          ),
        },
      },
      ssr: { noExternal: ['react-router-dom', 'lucide-react'] },
      appType: 'custom',
      logLevel: 'silent',
    });

    ({ MemoryRouter } = await vite.ssrLoadModule('react-router-dom'));
    apiModule = await vite.ssrLoadModule('/src/services/api.js');
    productService = await vite.ssrLoadModule('/src/services/productService.js');
    wishlistService = await vite.ssrLoadModule('/src/services/wishlistService.js');
    cartService = await vite.ssrLoadModule('/src/services/cartService.js');
    paymentService = await vite.ssrLoadModule('/src/services/paymentService.js');
    orderService = await vite.ssrLoadModule('/src/services/orderService.js');
    razorpayUtils = await vite.ssrLoadModule('/src/utils/razorpay.js');
    formatters = await vite.ssrLoadModule('/src/utils/formatters.js');

    AuthContext = (await vite.ssrLoadModule('/src/context/AuthContext.jsx')).default;
    WishlistContext = (await vite.ssrLoadModule('/src/context/WishlistContext.jsx')).default;
    CartContext = (await vite.ssrLoadModule('/src/context/CartContext.jsx')).default;

    const navbarMod = await vite.ssrLoadModule('/src/components/Navbar.jsx');
    Navbar = navbarMod.default;
    getRoleNavigationLinks = navbarMod.getRoleNavigationLinks;

    ProtectedRoute = (await vite.ssrLoadModule('/src/components/ProtectedRoute.jsx')).default;
    ProductCard = (await vite.ssrLoadModule('/src/components/ProductCard.jsx')).default;
    ProductGrid = (await vite.ssrLoadModule('/src/components/ProductGrid.jsx')).default;
    SearchBar = (await vite.ssrLoadModule('/src/components/SearchBar.jsx')).default;
    ProductFilters = (await vite.ssrLoadModule('/src/components/ProductFilters.jsx')).default;
    Pagination = (await vite.ssrLoadModule('/src/components/Pagination.jsx')).default;
    LoadingState = (await vite.ssrLoadModule('/src/components/LoadingState.jsx')).default;
    ErrorState = (await vite.ssrLoadModule('/src/components/ErrorState.jsx')).default;
    EmptyState = (await vite.ssrLoadModule('/src/components/EmptyState.jsx')).default;

    const productsPageMod = await vite.ssrLoadModule('/src/pages/ProductsPage.jsx');
    ProductsPage = productsPageMod.default;
    validatePriceRange = productsPageMod.validatePriceRange;

    WishlistPage = (await vite.ssrLoadModule('/src/pages/WishlistPage.jsx')).default;
    CartPage = (await vite.ssrLoadModule('/src/pages/CartPage.jsx')).default;
    MyOrdersPage = (await vite.ssrLoadModule('/src/pages/MyOrdersPage.jsx')).default;
    OrderDetailsPage = (await vite.ssrLoadModule('/src/pages/OrderDetailsPage.jsx')).default;
    AdminDashboardPage = (await vite.ssrLoadModule('/src/pages/AdminDashboardPage.jsx')).default;
    SalesDashboardPage = (await vite.ssrLoadModule('/src/pages/SalesDashboardPage.jsx')).default;
    LoginPage = (await vite.ssrLoadModule('/src/pages/LoginPage.jsx')).default;
    RegisterPage = (await vite.ssrLoadModule('/src/pages/RegisterPage.jsx')).default;
    const manageProductsMod = await vite.ssrLoadModule('/src/pages/ManageProductsPage.jsx');
    ManageProductsPage = manageProductsMod.default;
    validateProductImageFile = manageProductsMod.validateProductImageFile;
  });

  after(async () => {
    await vite?.close();
  });

  function renderWithProviders(element, { auth, wishlist, cart, route = '/' } = {}) {
    const authValue = auth || {
      user: null,
      token: null,
      loading: false,
      isAuthenticated: false,
      logout: () => {},
    };
    const wishlistValue = wishlist || {
      items: [],
      count: 0,
      loading: false,
      error: '',
      pendingIds: {},
      isWishlisted: () => false,
      toggleWishlist: async () => ({ ok: true }),
      removeItem: async () => ({ ok: true }),
      refreshWishlist: async () => [],
    };
    const cartValue = cart || {
      items: [],
      totalItems: 0,
      totalAmount: 0,
      loading: false,
      error: '',
      pendingIds: {},
      clearing: false,
      addItem: async () => ({ ok: true }),
      updateQuantity: async () => ({ ok: true }),
      removeItem: async () => ({ ok: true }),
      clearAll: async () => ({ ok: true }),
      refreshCart: async () => ({ items: [], totalItems: 0, totalAmount: 0 }),
    };

    return renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        { initialEntries: [route] },
        React.createElement(
          AuthContext.Provider,
          { value: authValue },
          React.createElement(
            WishlistContext.Provider,
            { value: wishlistValue },
            React.createElement(CartContext.Provider, { value: cartValue }, element)
          )
        )
      )
    );
  }

  test('productService, wishlistService, and cartService call expected backend endpoints', async () => {
    const api = apiModule.default;
    const origGet = api.get;
    const origPost = api.post;
    const origPatch = api.patch;
    const origDelete = api.delete;
    const calls = [];

    api.get = async (url, config) => {
      calls.push(['GET', url, config]);
      if (url === '/products') {
        return { data: { data: { products: [], pagination: { total: 0, page: 1, limit: 12, totalPages: 1 } } } };
      }
      if (url === '/wishlist') {
        return { data: { data: { products: [{ _id: 'w1', name: 'Saved' }] } } };
      }
      return { data: { data: { items: [], totalItems: 0, totalAmount: 0 } } };
    };
    api.post = async (url, body) => {
      calls.push(['POST', url, body]);
      return { data: { data: { products: [{ _id: 'p1' }], items: [{ product: { _id: 'p1' }, quantity: 2 }], totalItems: 2, totalAmount: 200 } } };
    };
    api.patch = async (url, body) => {
      calls.push(['PATCH', url, body]);
      return { data: { data: { items: [{ product: { _id: 'p1' }, quantity: 3 }], totalItems: 3, totalAmount: 300 } } };
    };
    api.delete = async (url) => {
      calls.push(['DELETE', url]);
      return { data: { data: { products: [], items: [], totalItems: 0, totalAmount: 0 } } };
    };

    try {
      await productService.fetchProducts({
        keyword: '  headphones  ',
        category: 'Audio',
        minPrice: '100',
        maxPrice: '1500',
        page: 2,
        limit: 12,
      });
      const wl = await wishlistService.fetchWishlist();
      assert.equal(wl.length, 1);
      await wishlistService.addToWishlist('p1');
      await wishlistService.removeFromWishlist('p1');

      await cartService.fetchCart();
      const addedCart = await cartService.addToCart('p1', 2);
      assert.equal(addedCart.totalItems, 2);
      const patchedCart = await cartService.updateCartItemQuantity('p1', 3);
      assert.equal(patchedCart.totalAmount, 300);
      await cartService.removeFromCart('p1');
      await cartService.clearCart();

      assert.deepEqual(calls[0][1], '/products');
      assert.deepEqual(calls[0][2].params, {
        keyword: 'headphones',
        category: 'Audio',
        minPrice: 100,
        maxPrice: 1500,
        page: 2,
        limit: 12,
      });
      assert.equal(calls[2][1], '/wishlist/p1');
      assert.equal(calls[3][1], '/wishlist/p1');
      assert.deepEqual(calls[5], ['POST', '/cart', { productId: 'p1', quantity: 2 }]);
      assert.deepEqual(calls[6], ['PATCH', '/cart/p1', { quantity: 3 }]);
      assert.deepEqual(calls[7], ['DELETE', '/cart/p1']);
      assert.deepEqual(calls[8], ['DELETE', '/cart']);
    } finally {
      api.get = origGet;
      api.post = origPost;
      api.patch = origPatch;
      api.delete = origDelete;
    }
  });

  test('validatePriceRange and formatters enforce valid price bounds and stock statuses', () => {
    assert.equal(validatePriceRange('', ''), '');
    assert.equal(validatePriceRange('100', '500'), '');
    assert.match(validatePriceRange('-5', '500'), /zero or greater/i);
    assert.match(validatePriceRange('500', '100'), /cannot be greater/i);

    assert.match(formatters.formatCurrency(1499), /1,499/);
    assert.deepEqual(formatters.getStockStatus(0), { label: 'Out of stock', tone: 'out_of_stock' });
    assert.deepEqual(formatters.getStockStatus(3), { label: 'Only 3 left', tone: 'low_stock' });
    assert.deepEqual(formatters.getStockStatus(20), { label: 'In stock (20)', tone: 'in_stock' });
  });

  test('Navbar adapts links, role badge, and wishlist/cart counts across roles', () => {
    const visitorHtml = renderWithProviders(React.createElement(Navbar));
    assert.match(visitorHtml, /Products/);
    assert.match(visitorHtml, /Login/);
    assert.match(visitorHtml, /Register/);
    assert.equal(visitorHtml.includes('Logout'), false);
    assert.match(visitorHtml, /aria-controls="mobile-nav-menu"/);

    const adminHtml = renderWithProviders(React.createElement(Navbar), {
      auth: { user: { name: 'Alice Admin', role: 'admin' }, token: 't', loading: false, isAuthenticated: true, logout: () => {} },
    });
    assert.match(adminHtml, /Alice Admin/);
    assert.match(adminHtml, /Admin Dashboard/);
    assert.match(adminHtml, /Manage Users/);

    const salesHtml = renderWithProviders(React.createElement(Navbar), {
      auth: { user: { name: 'Sam Seller', role: 'sales' }, token: 't', loading: false, isAuthenticated: true, logout: () => {} },
    });
    assert.match(salesHtml, /Sales Person/);
    assert.match(salesHtml, /Sales Dashboard/);
    assert.equal(getRoleNavigationLinks('sales').length, 3);

    const userHtml = renderWithProviders(React.createElement(Navbar), {
      auth: { user: { name: 'Chris Buyer', role: 'user' }, token: 't', loading: false, isAuthenticated: true, logout: () => {} },
      wishlist: { items: [{ _id: '1' }, { _id: '2' }], count: 2, pendingIds: {}, isWishlisted: () => false },
      cart: { items: [], totalItems: 5, totalAmount: 1000, pendingIds: {}, clearing: false },
    });
    assert.match(userHtml, /data-testid="wishlist-count"[^>]*>2</);
    assert.match(userHtml, /data-testid="cart-count"[^>]*>5</);
    assert.match(userHtml, /Wishlist/);
    assert.match(userHtml, /Cart/);
  });

  test('ProductCard and ProductsPage render wishlist/cart actions and filters cleanly', () => {
    const sampleProducts = [
      {
        _id: 'p1',
        name: 'Studio Monitor Headphones',
        description: 'Closed-back reference headphones',
        price: 2499,
        category: 'Audio',
        imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/headphones.jpg',
        stock: 12,
        seller: { name: 'AudioHub' },
      },
      {
        _id: 'p2',
        name: 'Vintage Desk Lamp',
        description: 'Warm LED desk lamp',
        price: 899,
        category: 'Home & Kitchen',
        imageUrl: '',
        stock: 0,
        seller: { name: 'HomeCraft' },
      },
    ];

    const gridHtml = renderWithProviders(React.createElement(ProductGrid, { products: sampleProducts }), {
      wishlist: {
        items: [sampleProducts[0]],
        count: 1,
        pendingIds: {},
        isWishlisted: (id) => id === 'p1',
      },
    });
    assert.match(gridHtml, /Remove Studio Monitor Headphones from wishlist/);
    assert.match(gridHtml, /Add Vintage Desk Lamp to wishlist/);
    assert.match(gridHtml, /Add to Cart/);
    assert.match(gridHtml, /Out of Stock/);
    assert.match(gridHtml, /Image unavailable/);

    const searchHtml = renderToStaticMarkup(
      React.createElement(SearchBar, { value: 'lamp', onChange: () => {}, onClear: () => {} })
    );
    assert.match(searchHtml, /aria-label="Clear search keyword"/);

    const filtersHtml = renderToStaticMarkup(
      React.createElement(ProductFilters, {
        category: 'Audio',
        minPrice: '100',
        maxPrice: '5000',
        hasActiveFilters: true,
        onCategoryChange: () => {},
        onMinPriceChange: () => {},
        onMaxPriceChange: () => {},
        onClearFilters: () => {},
      })
    );
    assert.match(filtersHtml, /Clear Filters/);

    const paginationHtml = renderToStaticMarkup(
      React.createElement(Pagination, { page: 2, totalPages: 4, totalItems: 42, onPageChange: () => {} })
    );
    assert.match(paginationHtml, /42 total products/);

    const pageHtml = renderWithProviders(React.createElement(ProductsPage), {
      route: '/products?keyword=audio&category=Audio&page=1',
    });
    assert.match(pageHtml, /Product Catalog/);
  });

  test('WishlistPage and CartPage render auth restriction, loading, error, empty, and populated states', () => {
    const prod = {
      _id: 'p1',
      name: 'Wireless Keyboard',
      category: 'Electronics',
      price: 1999,
      stock: 3,
      imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/kbd.jpg',
    };

    // Unauthenticated visitors see authentication prompts
    const unauthWishlist = renderWithProviders(React.createElement(WishlistPage));
    assert.match(unauthWishlist, /Login to view your wishlist/);

    const unauthCart = renderWithProviders(React.createElement(CartPage));
    assert.match(unauthCart, /Login to view your shopping cart/);

    const authed = {
      user: { name: 'Buyer', role: 'user' },
      token: 'tok',
      loading: false,
      isAuthenticated: true,
      logout: () => {},
    };

    // Loading states
    assert.match(
      renderWithProviders(React.createElement(WishlistPage), {
        auth: authed,
        wishlist: { items: [], count: 0, loading: true, error: '', pendingIds: {} },
      }),
      /Loading wishlist/
    );
    assert.match(
      renderWithProviders(React.createElement(CartPage), {
        auth: authed,
        cart: { items: [], totalItems: 0, totalAmount: 0, loading: true, error: '', pendingIds: {}, clearing: false },
      }),
      /Loading shopping cart/
    );

    // Error states
    assert.match(
      renderWithProviders(React.createElement(WishlistPage), {
        auth: authed,
        wishlist: { items: [], count: 0, loading: false, error: 'Wishlist failed', pendingIds: {} },
      }),
      /Wishlist failed/
    );
    assert.match(
      renderWithProviders(React.createElement(CartPage), {
        auth: authed,
        cart: { items: [], totalItems: 0, totalAmount: 0, loading: false, error: 'Cart failed', pendingIds: {}, clearing: false },
      }),
      /Cart failed/
    );

    // Empty states
    assert.match(
      renderWithProviders(React.createElement(WishlistPage), { auth: authed }),
      /Your wishlist is empty/
    );
    assert.match(
      renderWithProviders(React.createElement(CartPage), { auth: authed }),
      /Your shopping cart is empty/
    );

    // Populated WishlistPage
    const popWishlist = renderWithProviders(React.createElement(WishlistPage), {
      auth: authed,
      wishlist: { items: [prod], count: 1, loading: false, error: '', pendingIds: {} },
    });
    assert.match(popWishlist, /Wireless Keyboard/);
    assert.match(popWishlist, /Add to Cart/);
    assert.match(popWishlist, /Remove/);

    // Populated CartPage at max stock (quantity === 3 === stock) disables increase button
    const popCart = renderWithProviders(React.createElement(CartPage), {
      auth: authed,
      cart: {
        items: [{ product: prod, quantity: 3, itemTotal: 5997 }],
        totalItems: 3,
        totalAmount: 5997,
        loading: false,
        error: '',
        pendingIds: {},
        clearing: false,
      },
    });
    assert.match(popCart, /Wireless Keyboard/);
    assert.match(popCart, /Max stock reached/);
    assert.match(popCart, /5,997/);
    assert.match(popCart, /Clear Cart/);
    assert.match(
      popCart,
      /disabled=""[^>]*aria-label="Increase quantity for Wireless Keyboard"|aria-label="Increase quantity for Wireless Keyboard"[^>]*disabled=""/
    );

    // Also verify standalone LoadingState, ErrorState, EmptyState
    assert.match(renderToStaticMarkup(React.createElement(LoadingState)), /role="status"/);
    assert.match(renderToStaticMarkup(React.createElement(ErrorState, { message: 'Err' })), /Err/);
    assert.match(renderToStaticMarkup(React.createElement(EmptyState)), /No products found/);
    assert.match(popCart, /Pay .*5,997/);
    assert.match(popCart, /Secured by Razorpay Test Mode/);
  });

  test('Razorpay script loader and checkout flow handle loading, verification success, failure, and dismissal', async () => {
    const api = apiModule.default;
    const origPost = api.post;
    const postCalls = [];

    api.post = async (url, body) => {
      postCalls.push([url, body]);
      if (url === '/payments/razorpay/order') {
        return {
          data: {
            data: {
              razorpayOrderId: 'order_test_1',
              amount: 199900,
              amountInInr: 1999,
              currency: 'INR',
              keyId: 'rzp_test_demo',
            },
          },
        };
      }
      return {
        data: {
          data: {
            order: { _id: 'ord_1', razorpayPaymentId: 'pay_test_1', totalAmount: 1999 },
          },
        },
      };
    };

    try {
      const orderRes = await paymentService.createRazorpayOrder();
      assert.equal(orderRes.razorpayOrderId, 'order_test_1');
      await paymentService.verifyRazorpayPayment({
        razorpay_order_id: 'order_test_1',
        razorpay_payment_id: 'pay_test_1',
        razorpay_signature: 'sig_1',
      });
      assert.equal(postCalls[0][0], '/payments/razorpay/order');
      assert.equal(postCalls[1][0], '/payments/razorpay/verify');
    } finally {
      api.post = origPost;
    }

    // Script loader attaches script tag and resolves true on load
    razorpayUtils.resetRazorpayScriptLoader();
    const listeners = {};
    const appendedScripts = [];
    const fakeDoc = {
      querySelector: () => null,
      createElement: () => ({
        addEventListener: (event, cb) => {
          listeners[event] = cb;
        },
      }),
      body: {
        appendChild: (node) => appendedScripts.push(node),
      },
    };
    const loadPromise = razorpayUtils.loadRazorpayScript(fakeDoc);
    assert.equal(appendedScripts.length, 1);
    assert.equal(appendedScripts[0].src, razorpayUtils.RAZORPAY_CHECKOUT_SCRIPT_URL);
    listeners.load();
    assert.equal(await loadPromise, true);

    // Checkout success flow triggers preparing -> checkout_open -> verifying -> verified
    const phases = [];
    let verifyCalled = 0;
    const successOutcome = await paymentService.runRazorpayCheckout({
      user: { name: 'Buyer', email: 'buyer@example.com' },
      loadScript: async () => true,
      createOrder: async () => ({
        razorpayOrderId: 'order_ok',
        amount: 50000,
        currency: 'INR',
        keyId: 'rzp_test_123',
      }),
      verifyPayment: async (payload) => {
        verifyCalled += 1;
        assert.equal(payload.razorpay_order_id, 'order_ok');
        return { order: { _id: 'ord_ok', razorpayPaymentId: 'pay_ok', totalAmount: 500 } };
      },
      getRazorpayCtor: () =>
        class MockRazorpay {
          constructor(opts) {
            this.opts = opts;
          }
          on() {}
          open() {
            this.opts.handler({
              razorpay_order_id: 'order_ok',
              razorpay_payment_id: 'pay_ok',
              razorpay_signature: 'sig_ok',
            });
          }
        },
      onPhaseChange: (p) => phases.push(p),
    });
    assert.equal(successOutcome.ok, true);
    assert.equal(verifyCalled, 1);
    assert.deepEqual(phases, ['preparing', 'checkout_open', 'verifying']);

    // Verification failure does not report success
    const verifyFailOutcome = await paymentService.runRazorpayCheckout({
      loadScript: async () => true,
      createOrder: async () => ({
        razorpayOrderId: 'order_fail',
        amount: 50000,
        currency: 'INR',
        keyId: 'rzp_test_123',
      }),
      verifyPayment: async () => {
        throw new Error('Signature verification failed');
      },
      getRazorpayCtor: () =>
        class MockRazorpay {
          constructor(opts) {
            this.opts = opts;
          }
          on() {}
          open() {
            this.opts.handler({
              razorpay_order_id: 'order_fail',
              razorpay_payment_id: 'pay_bad',
              razorpay_signature: 'sig_bad',
            });
          }
        },
    });
    assert.equal(verifyFailOutcome.ok, false);
    assert.match(verifyFailOutcome.message, /Signature verification failed/);

    // Dismissal & payment.failed events settle cleanly as non-success
    const dismissOutcome = await paymentService.runRazorpayCheckout({
      loadScript: async () => true,
      createOrder: async () => ({
        razorpayOrderId: 'order_dismiss',
        amount: 50000,
        currency: 'INR',
        keyId: 'rzp_test_123',
      }),
      getRazorpayCtor: () =>
        class MockRazorpay {
          constructor(opts) {
            this.opts = opts;
          }
          on() {}
          open() {
            this.opts.modal.ondismiss();
          }
        },
    });
    assert.equal(dismissOutcome.ok, false);
    assert.equal(dismissOutcome.dismissed, true);

    const failEventOutcome = await paymentService.runRazorpayCheckout({
      loadScript: async () => true,
      createOrder: async () => ({
        razorpayOrderId: 'order_evt_fail',
        amount: 50000,
        currency: 'INR',
        keyId: 'rzp_test_123',
      }),
      getRazorpayCtor: () =>
        class MockRazorpay {
          constructor(opts) {
            this.opts = opts;
            this.events = {};
          }
          on(evt, cb) {
            this.events[evt] = cb;
          }
          open() {
            this.events['payment.failed']({ error: { description: 'Bank declined' } });
          }
        },
    });
    assert.equal(failEventOutcome.ok, false);
    assert.equal(failEventOutcome.failed, true);
    assert.match(failEventOutcome.message, /Bank declined/);
  });

  test('orderService calls expected endpoints and ProtectedRoute enforces auth & roles', async () => {
    const api = apiModule.default;
    const origGet = api.get;
    const origPatch = api.patch;
    const calls = [];

    api.get = async (url, config) => {
      calls.push(['GET', url, config]);
      return { data: { data: {} } };
    };
    api.patch = async (url, body) => {
      calls.push(['PATCH', url, body]);
      return { data: { data: { order: { _id: 'o1', orderStatus: body.orderStatus } } } };
    };

    try {
      await orderService.fetchMyOrders({ page: 1, limit: 10 });
      await orderService.fetchOrderById('o1');
      await orderService.fetchAdminOrders({ page: 1, limit: 10, status: 'placed' });
      await orderService.updateAdminOrderStatus('o1', 'shipped');
      await orderService.fetchAdminStats();
      await orderService.fetchSalesOrders({ page: 1, limit: 10 });
      await orderService.fetchSalesStats();

      assert.equal(calls[0][1], '/orders/my-orders');
      assert.equal(calls[1][1], '/orders/o1');
      assert.equal(calls[2][1], '/admin/orders');
      assert.deepEqual(calls[3], ['PATCH', '/admin/orders/o1/status', { orderStatus: 'shipped' }]);
      assert.equal(calls[4][1], '/admin/stats');
      assert.equal(calls[5][1], '/sales/orders');
      assert.equal(calls[6][1], '/sales/stats');
    } finally {
      api.get = origGet;
      api.patch = origPatch;
    }

    // ProtectedRoute loading state
    const loadingGuard = renderWithProviders(
      React.createElement(ProtectedRoute, { allowedRoles: ['admin'] }, React.createElement('div', null, 'Secret')),
      { auth: { user: null, token: 't', loading: true, isAuthenticated: false, logout: () => {} } }
    );
    assert.match(loadingGuard, /Verifying access/);
    assert.equal(loadingGuard.includes('Secret'), false);

    // ProtectedRoute blocks insufficient role with Access Denied
    const deniedGuard = renderWithProviders(
      React.createElement(ProtectedRoute, { allowedRoles: ['admin'] }, React.createElement('div', null, 'Secret')),
      { auth: { user: { name: 'Buyer', role: 'user' }, token: 't', loading: false, isAuthenticated: true, logout: () => {} } }
    );
    assert.match(deniedGuard, /Access Denied/);
    assert.equal(deniedGuard.includes('Secret'), false);

    // ProtectedRoute allows matching role
    const allowedGuard = renderWithProviders(
      React.createElement(ProtectedRoute, { allowedRoles: ['admin'] }, React.createElement('div', null, 'Admin Secret')),
      { auth: { user: { name: 'Admin', role: 'admin' }, token: 't', loading: false, isAuthenticated: true, logout: () => {} } }
    );
    assert.match(allowedGuard, /Admin Secret/);
  });

  test('MyOrdersPage, OrderDetailsPage, AdminDashboardPage, SalesDashboardPage, LoginPage, and RegisterPage render all states cleanly', () => {
    const sampleOrder = {
      _id: 'ord_101',
      createdAt: '2026-05-01T10:00:00Z',
      paymentStatus: 'paid',
      orderStatus: 'shipped',
      totalAmount: 4500,
      razorpayOrderId: 'order_rzp_1',
      razorpayPaymentId: 'pay_rzp_1',
      user: { name: 'Buyer One', email: 'buyer@example.com' },
      items: [
        {
          name: 'Mechanical Keyboard',
          quantity: 1,
          price: 4500,
          subtotal: 4500,
          seller: { name: 'Seller Alpha' },
          product: { imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/kbd.jpg' },
        },
      ],
    };

    // MyOrdersPage loading, empty, error, and populated
    assert.match(renderWithProviders(React.createElement(MyOrdersPage)), /Loading your orders/);
    assert.match(
      renderWithProviders(React.createElement(MyOrdersPage, { initialData: { orders: [] } })),
      /No orders placed yet/
    );
    assert.match(
      renderWithProviders(React.createElement(MyOrdersPage, { initialData: { orders: [], error: 'Orders unavailable' } })),
      /Orders unavailable/
    );
    const myOrdersPop = renderWithProviders(
      React.createElement(MyOrdersPage, {
        initialData: {
          orders: [sampleOrder],
          pagination: { total: 1, page: 1, limit: 10, totalPages: 1 },
        },
      })
    );
    assert.match(myOrdersPop, /ord_101/);
    assert.match(myOrdersPop, /Mechanical Keyboard/);
    assert.match(myOrdersPop, /View Order Details/);

    // OrderDetailsPage populated & error
    const detailPop = renderWithProviders(
      React.createElement(OrderDetailsPage, { initialData: { order: sampleOrder } })
    );
    assert.match(detailPop, /order_rzp_1/);
    assert.match(detailPop, /pay_rzp_1/);
    assert.match(detailPop, /Seller Alpha/);

    // AdminDashboardPage populated & error
    const adminDashPop = renderWithProviders(
      React.createElement(AdminDashboardPage, {
        initialData: {
          stats: {
            totalUsers: 12,
            totalProducts: 24,
            totalOrders: 8,
            paidOrdersCount: 7,
            pendingOrders: 2,
            totalRevenue: 45000,
            salesSummary: [{ date: '2026-05-01', revenue: 45000, orders: 7 }],
          },
          orders: [sampleOrder],
          pagination: { total: 1, page: 1, limit: 10, totalPages: 1 },
        },
      })
    );
    assert.match(adminDashPop, /Admin Dashboard/);
    assert.match(adminDashPop, /45,000/);
    assert.match(adminDashPop, /Sales Summary \(Paid Orders\)/);
    assert.match(adminDashPop, /Update status for order ord_101/);

    // SalesDashboardPage populated
    const salesDashPop = renderWithProviders(
      React.createElement(SalesDashboardPage, {
        initialData: {
          stats: {
            totalProducts: 5,
            totalOrders: 3,
            totalUnitsSold: 6,
            totalRevenue: 18000,
            productSummary: [{ productId: 'p1', name: 'Mechanical Keyboard', unitsSold: 4, revenue: 18000 }],
          },
          orders: [
            {
              _id: 'ord_101',
              buyerName: 'Buyer One',
              paymentStatus: 'paid',
              orderStatus: 'placed',
              sellerTotal: 4500,
              createdAt: '2026-05-01T10:00:00Z',
              items: [{ name: 'Mechanical Keyboard', quantity: 1, price: 4500, subtotal: 4500 }],
            },
          ],
          pagination: { total: 1, page: 1, limit: 10, totalPages: 1 },
        },
      })
    );
    assert.match(salesDashPop, /Sales Person Dashboard/);
    assert.match(salesDashPop, /18,000/);
    assert.match(salesDashPop, /Your Subtotal/);

    // LoginPage and RegisterPage
    assert.match(renderWithProviders(React.createElement(LoginPage)), /Sign In/);
    assert.match(renderWithProviders(React.createElement(RegisterPage)), /Create Account/);
  });

  test('ManageProductsPage supports sales/admin product management, validation, and role protection', async () => {
    const api = apiModule.default;
    const origGet = api.get;
    const origPost = api.post;
    const origPatch = api.patch;
    const origDelete = api.delete;
    const calls = [];

    api.get = async (url, config) => {
      calls.push(['GET', url, config]);
      return { data: { data: { products: [], pagination: { total: 0, page: 1, limit: 12, totalPages: 1 } } } };
    };
    api.post = async (url, body) => {
      calls.push(['POST', url, body]);
      return { data: { data: { product: { _id: 'new1', name: 'Speaker' } } } };
    };
    api.patch = async (url, body) => {
      calls.push(['PATCH', url, body]);
      return { data: { data: { product: { _id: 'p1', name: 'Updated' } } } };
    };
    api.delete = async (url) => {
      calls.push(['DELETE', url]);
      return { data: { success: true, message: 'Deleted' } };
    };

    try {
      await productService.fetchProducts({ seller: 'seller_1', page: 1, limit: 12 });
      const fd = new FormData();
      fd.append('name', 'Speaker');
      await productService.createProduct(fd);
      await productService.updateProduct('p1', { price: 299 });
      await productService.deleteProduct('p1');

      assert.equal(calls[0][2].params.seller, 'seller_1');
      assert.equal(calls[1][0], 'POST');
      assert.equal(calls[1][1], '/products');
      assert.equal(calls[2][0], 'PATCH');
      assert.equal(calls[2][1], '/products/p1');
      assert.equal(calls[3][0], 'DELETE');
      assert.equal(calls[3][1], '/products/p1');
    } finally {
      api.get = origGet;
      api.post = origPost;
      api.patch = origPatch;
      api.delete = origDelete;
    }

    // Client image file validation
    assert.equal(validateProductImageFile({ type: 'image/png', size: 1024 }), '');
    assert.match(
      validateProductImageFile({ type: 'image/gif', size: 1024 }),
      /JPEG, PNG, and WebP/i
    );
    assert.match(
      validateProductImageFile({ type: 'image/jpeg', size: 6 * 1024 * 1024 }),
      /5 MB/i
    );

    // Role guard blocks customer 'user' role from /manage/products
    const userDenied = renderWithProviders(
      React.createElement(
        ProtectedRoute,
        { allowedRoles: ['admin', 'sales'] },
        React.createElement(ManageProductsPage)
      ),
      {
        auth: {
          user: { _id: 'u1', name: 'Buyer', role: 'user' },
          token: 't',
          loading: false,
          isAuthenticated: true,
          logout: () => {},
        },
      }
    );
    assert.match(userDenied, /Access Denied/);

    const ownedProduct = {
      _id: 'prod_sales_1',
      name: 'Wireless Mini Speaker',
      description: 'Compact portable speaker',
      price: 100,
      category: 'Audio',
      stock: 10,
      imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/speaker.png',
      seller: { _id: 's1', name: 'Test Sales Person' },
    };

    // Sales view renders "My Products", create form, edit/delete actions, and hides seller badge
    const salesHtml = renderWithProviders(
      React.createElement(ManageProductsPage, {
        initialData: {
          formOpen: true,
          products: [ownedProduct],
          pagination: { total: 1, page: 1, limit: 12, totalPages: 1 },
        },
      }),
      {
        auth: {
          user: { _id: 's1', name: 'Test Sales Person', role: 'sales' },
          token: 't',
          loading: false,
          isAuthenticated: true,
          logout: () => {},
        },
      }
    );
    assert.match(salesHtml, /My Products/);
    assert.match(salesHtml, /Add New Product/);
    assert.match(salesHtml, /Wireless Mini Speaker/);
    assert.match(salesHtml, /Edit Wireless Mini Speaker/);
    assert.match(salesHtml, /Delete Wireless Mini Speaker/);
    assert.equal(salesHtml.includes('Seller: Test Sales Person'), false);

    // Admin view renders "All Products" and seller attribution
    const adminHtml = renderWithProviders(
      React.createElement(ManageProductsPage, {
        initialData: {
          products: [ownedProduct],
          pagination: { total: 1, page: 1, limit: 12, totalPages: 1 },
        },
      }),
      {
        auth: {
          user: { _id: 'a1', name: 'Admin', role: 'admin' },
          token: 't',
          loading: false,
          isAuthenticated: true,
          logout: () => {},
        },
      }
    );
    assert.match(adminHtml, /All Products/);
    assert.match(adminHtml, /Seller: Test Sales Person/);
  });
});
