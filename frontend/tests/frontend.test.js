import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(__dirname, '..');

describe('Frontend Products UI, Services & Role-Aware Navigation', () => {
  let vite;
  let MemoryRouter;
  let apiModule;
  let productService;
  let formatters;
  let AuthContext;
  let Navbar;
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
    formatters = await vite.ssrLoadModule('/src/utils/formatters.js');
    const authCtxMod = await vite.ssrLoadModule('/src/context/AuthContext.jsx');
    AuthContext = authCtxMod.default;
    const navbarMod = await vite.ssrLoadModule('/src/components/Navbar.jsx');
    Navbar = navbarMod.default;
    getRoleNavigationLinks = navbarMod.getRoleNavigationLinks;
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
  });

  after(async () => {
    await vite?.close();
  });

  test('productService.fetchProducts serializes keyword, category, price range, and pagination params', async () => {
    const api = apiModule.default;
    const originalGet = api.get;
    let capturedCall = null;

    api.get = async (url, config) => {
      capturedCall = { url, config };
      return {
        data: {
          success: true,
          data: {
            products: [{ _id: '1', name: 'Test Product', price: 999 }],
            pagination: { total: 1, page: 2, limit: 12, totalPages: 1 },
          },
        },
      };
    };

    try {
      const result = await productService.fetchProducts({
        keyword: '  headphones  ',
        category: 'Audio',
        minPrice: '100',
        maxPrice: '1500',
        page: 2,
        limit: 12,
      });

      assert.equal(capturedCall.url, '/products');
      assert.deepEqual(capturedCall.config.params, {
        keyword: 'headphones',
        category: 'Audio',
        minPrice: 100,
        maxPrice: 1500,
        page: 2,
        limit: 12,
      });
      assert.equal(result.products.length, 1);
      assert.equal(result.pagination.page, 2);
    } finally {
      api.get = originalGet;
    }
  });

  test('validatePriceRange and formatters enforce valid price bounds and stock statuses', () => {
    assert.equal(validatePriceRange('', ''), '');
    assert.equal(validatePriceRange('100', '500'), '');
    assert.match(validatePriceRange('-5', '500'), /zero or greater/i);
    assert.match(validatePriceRange('500', '100'), /cannot be greater/i);

    assert.match(formatters.formatCurrency(1499), /1,499/);
    assert.deepEqual(formatters.getStockStatus(0), {
      label: 'Out of stock',
      tone: 'out_of_stock',
    });
    assert.deepEqual(formatters.getStockStatus(3), {
      label: 'Only 3 left',
      tone: 'low_stock',
    });
    assert.deepEqual(formatters.getStockStatus(20), {
      label: 'In stock (20)',
      tone: 'in_stock',
    });
  });

  test('Navbar adapts links and user role display for visitor, admin, sales, and user roles', () => {
    const renderNavbar = (authValue) =>
      renderToStaticMarkup(
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(
            AuthContext.Provider,
            { value: authValue },
            React.createElement(Navbar)
          )
        )
      );

    // Unauthenticated visitor
    const visitorHtml = renderNavbar({
      user: null,
      token: null,
      loading: false,
      isAuthenticated: false,
      logout: () => {},
    });
    assert.match(visitorHtml, /Products/);
    assert.match(visitorHtml, /Login/);
    assert.match(visitorHtml, /Register/);
    assert.equal(visitorHtml.includes('Logout'), false);
    assert.match(visitorHtml, /aria-controls="mobile-nav-menu"/);

    // Admin user
    const adminHtml = renderNavbar({
      user: { name: 'Alice Admin', role: 'admin' },
      token: 'tok',
      loading: false,
      isAuthenticated: true,
      logout: () => {},
    });
    assert.match(adminHtml, /Alice Admin/);
    assert.match(adminHtml, /Admin Dashboard/);
    assert.match(adminHtml, /Manage Users/);
    assert.match(adminHtml, /Logout/);

    // Sales user
    const salesHtml = renderNavbar({
      user: { name: 'Sam Seller', role: 'sales' },
      token: 'tok',
      loading: false,
      isAuthenticated: true,
      logout: () => {},
    });
    assert.match(salesHtml, /Sam Seller/);
    assert.match(salesHtml, /Sales Person/);
    assert.match(salesHtml, /Sales Dashboard/);
    assert.match(salesHtml, /My Products/);
    assert.equal(salesHtml.includes('Manage Users'), false);

    // Customer user
    const userHtml = renderNavbar({
      user: { name: 'Chris Buyer', role: 'user' },
      token: 'tok',
      loading: false,
      isAuthenticated: true,
      logout: () => {},
    });
    assert.match(userHtml, /Chris Buyer/);
    assert.match(userHtml, /Wishlist/);
    assert.match(userHtml, /Cart/);
    assert.match(userHtml, /My Orders/);
    assert.equal(userHtml.includes('Admin Dashboard'), false);
    assert.equal(getRoleNavigationLinks('sales').length, 3);
  });

  test('ProductCard, ProductGrid, SearchBar, ProductFilters, Pagination, and UI state components render cleanly', () => {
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

    const gridHtml = renderToStaticMarkup(
      React.createElement(ProductGrid, { products: sampleProducts })
    );
    assert.match(gridHtml, /Studio Monitor Headphones/);
    assert.match(gridHtml, /AudioHub/);
    assert.match(gridHtml, /In stock \(12\)/);
    assert.match(gridHtml, /Out of stock/);
    assert.match(gridHtml, /Image unavailable/);
    assert.match(gridHtml, /sm:grid-cols-2/);
    assert.match(gridHtml, /lg:grid-cols-3/);
    assert.match(gridHtml, /xl:grid-cols-4/);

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
    assert.match(filtersHtml, /All Categories/);
    assert.match(filtersHtml, /Clear Filters/);

    const paginationHtml = renderToStaticMarkup(
      React.createElement(Pagination, {
        page: 2,
        totalPages: 4,
        totalItems: 42,
        onPageChange: () => {},
      })
    );
    assert.match(paginationHtml, /42 total products/);
    assert.match(paginationHtml, /Previous/);
    assert.match(paginationHtml, /Next/);

    const loadingHtml = renderToStaticMarkup(React.createElement(LoadingState, { count: 4 }));
    assert.match(loadingHtml, /role="status"/);

    const errorHtml = renderToStaticMarkup(
      React.createElement(ErrorState, { message: 'API offline', onRetry: () => {} })
    );
    assert.match(errorHtml, /API offline/);
    assert.match(errorHtml, /Try again/);

    const emptyHtml = renderToStaticMarkup(
      React.createElement(EmptyState, { hasActiveFilters: true, onClearFilters: () => {} })
    );
    assert.match(emptyHtml, /No products found/);
    assert.match(emptyHtml, /Clear all filters/);

    const pageHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        { initialEntries: ['/products?keyword=audio&category=Audio&page=1'] },
        React.createElement(ProductsPage)
      )
    );
    assert.match(pageHtml, /Product Catalog/);
    assert.match(pageHtml, /value="audio"/);
  });
});
