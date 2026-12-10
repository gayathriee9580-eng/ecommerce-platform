import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import axios from 'axios';
import EmptyState from '../components/EmptyState.jsx';
import ErrorState from '../components/ErrorState.jsx';
import LoadingState from '../components/LoadingState.jsx';
import Pagination from '../components/Pagination.jsx';
import ProductFilters, { DEFAULT_CATEGORIES } from '../components/ProductFilters.jsx';
import ProductGrid from '../components/ProductGrid.jsx';
import SearchBar from '../components/SearchBar.jsx';
import { useDebounce } from '../hooks/useDebounce.js';
import { getApiErrorMessage } from '../services/api.js';
import { fetchProducts } from '../services/productService.js';

const PAGE_LIMIT = 12;

/**
 * Validates minimum and maximum price filter strings.
 * @param {string} minValue
 * @param {string} maxValue
 * @returns {string}
 */
export function validatePriceRange(minValue, maxValue) {
  const hasMin = minValue.trim() !== '';
  const hasMax = maxValue.trim() !== '';

  if (hasMin) {
    const min = Number(minValue);
    if (!Number.isFinite(min) || min < 0) {
      return 'Minimum price must be zero or greater.';
    }
  }

  if (hasMax) {
    const max = Number(maxValue);
    if (!Number.isFinite(max) || max < 0) {
      return 'Maximum price must be zero or greater.';
    }
  }

  if (hasMin && hasMax && Number(minValue) > Number(maxValue)) {
    return 'Minimum price cannot be greater than maximum price.';
  }

  return '';
}

/**
 * Main storefront catalog page supporting debounced keyword search,
 * category & price filters, URL query synchronization, and pagination.
 */
export default function ProductsPage() {
  const [searchParams, setSearchParams] = useSearchParams();

  const urlKeyword = searchParams.get('keyword') || '';
  const urlCategory = searchParams.get('category') || '';
  const urlMinPrice = searchParams.get('minPrice') || '';
  const urlMaxPrice = searchParams.get('maxPrice') || '';
  const parsedPage = Number(searchParams.get('page') || '1');
  const urlPage = Number.isInteger(parsedPage) && parsedPage >= 1 ? parsedPage : 1;

  const [keywordInput, setKeywordInput] = useState(urlKeyword);
  const [minPriceInput, setMinPriceInput] = useState(urlMinPrice);
  const [maxPriceInput, setMaxPriceInput] = useState(urlMaxPrice);

  const debouncedKeyword = useDebounce(keywordInput, 350);
  const debouncedMinPrice = useDebounce(minPriceInput, 300);
  const debouncedMaxPrice = useDebounce(maxPriceInput, 300);

  const [products, setProducts] = useState([]);
  const [pagination, setPagination] = useState({
    total: 0,
    page: 1,
    limit: PAGE_LIMIT,
    totalPages: 1,
  });
  const [knownCategories, setKnownCategories] = useState(DEFAULT_CATEGORIES);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retryCount, setRetryCount] = useState(0);

  // Sync local inputs when browser navigation modifies URL search params
  useEffect(() => {
    setKeywordInput(urlKeyword);
  }, [urlKeyword]);

  useEffect(() => {
    setMinPriceInput(urlMinPrice);
  }, [urlMinPrice]);

  useEffect(() => {
    setMaxPriceInput(urlMaxPrice);
  }, [urlMaxPrice]);

  const priceError = useMemo(
    () => validatePriceRange(minPriceInput, maxPriceInput),
    [minPriceInput, maxPriceInput]
  );

  const updateUrlParams = useCallback(
    (updates, resetPage = true) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);

        for (const [key, value] of Object.entries(updates)) {
          const clean = value !== undefined && value !== null ? String(value).trim() : '';
          if (clean) {
            next.set(key, clean);
          } else {
            next.delete(key);
          }
        }

        if (resetPage) {
          next.delete('page');
        }

        return next;
      });
    },
    [setSearchParams]
  );

  // Sync debounced keyword to URL query params
  useEffect(() => {
    const cleanDebounced = debouncedKeyword.trim();
    if (cleanDebounced !== urlKeyword) {
      updateUrlParams({ keyword: cleanDebounced }, true);
    }
  }, [debouncedKeyword, urlKeyword, updateUrlParams]);

  // Sync debounced price filters to URL query params when valid
  useEffect(() => {
    if (validatePriceRange(debouncedMinPrice, debouncedMaxPrice)) {
      return;
    }

    const cleanMin = debouncedMinPrice.trim();
    const cleanMax = debouncedMaxPrice.trim();

    if (cleanMin !== urlMinPrice || cleanMax !== urlMaxPrice) {
      updateUrlParams({ minPrice: cleanMin, maxPrice: cleanMax }, true);
    }
  }, [debouncedMinPrice, debouncedMaxPrice, urlMinPrice, urlMaxPrice, updateUrlParams]);

  // Fetch products whenever synchronized URL query parameters change
  useEffect(() => {
    if (priceError) {
      return undefined;
    }

    const controller = new AbortController();
    let active = true;

    async function loadProducts() {
      setLoading(true);
      setError('');

      try {
        const data = await fetchProducts(
          {
            keyword: urlKeyword,
            category: urlCategory,
            minPrice: urlMinPrice,
            maxPrice: urlMaxPrice,
            page: urlPage,
            limit: PAGE_LIMIT,
          },
          { signal: controller.signal }
        );

        if (!active) return;

        const fetchedProducts = Array.isArray(data?.products) ? data.products : [];
        setProducts(fetchedProducts);
        setPagination(
          data?.pagination || {
            total: fetchedProducts.length,
            page: urlPage,
            limit: PAGE_LIMIT,
            totalPages: 1,
          }
        );

        if (fetchedProducts.length > 0) {
          setKnownCategories((prev) => {
            const merged = new Set(prev);
            for (const item of fetchedProducts) {
              if (item?.category) merged.add(item.category);
            }
            return Array.from(merged);
          });
        }
      } catch (err) {
        if (axios.isCancel(err) || err?.name === 'CanceledError' || err?.name === 'AbortError') {
          return;
        }
        if (active) {
          setError(getApiErrorMessage(err, 'Failed to fetch products from the server.'));
          setProducts([]);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadProducts();

    return () => {
      active = false;
      controller.abort();
    };
  }, [urlKeyword, urlCategory, urlMinPrice, urlMaxPrice, urlPage, priceError, retryCount]);

  const hasActiveFilters = Boolean(
    keywordInput.trim() || urlCategory || minPriceInput.trim() || maxPriceInput.trim()
  );

  const handleClearFilters = useCallback(() => {
    setKeywordInput('');
    setMinPriceInput('');
    setMaxPriceInput('');
    setSearchParams({});
  }, [setSearchParams]);

  const handlePageChange = useCallback(
    (nextPage) => {
      updateUrlParams({ page: nextPage > 1 ? String(nextPage) : '' }, false);
      if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [updateUrlParams]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Product Catalog
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Browse verified seller listings with live search, category, and price filters.
          </p>
        </div>

        {!loading && !error && (
          <p className="text-sm font-medium text-slate-600">
            Showing <span className="font-semibold text-slate-900">{products.length}</span> of{' '}
            <span className="font-semibold text-slate-900">{pagination.total}</span> products
          </p>
        )}
      </div>

      <div className="space-y-4">
        <SearchBar
          value={keywordInput}
          onChange={setKeywordInput}
          onClear={() => {
            setKeywordInput('');
            updateUrlParams({ keyword: '' }, true);
          }}
        />

        <ProductFilters
          category={urlCategory}
          minPrice={minPriceInput}
          maxPrice={maxPriceInput}
          categories={knownCategories}
          hasActiveFilters={hasActiveFilters}
          priceError={priceError}
          onCategoryChange={(nextCategory) => updateUrlParams({ category: nextCategory }, true)}
          onMinPriceChange={setMinPriceInput}
          onMaxPriceChange={setMaxPriceInput}
          onClearFilters={handleClearFilters}
        />
      </div>

      {loading && <LoadingState />}

      {!loading && error && (
        <ErrorState
          message={error}
          onRetry={() => setRetryCount((count) => count + 1)}
        />
      )}

      {!loading && !error && products.length === 0 && (
        <EmptyState
          hasActiveFilters={hasActiveFilters}
          onClearFilters={handleClearFilters}
        />
      )}

      {!loading && !error && products.length > 0 && (
        <div className="space-y-6">
          <ProductGrid products={products} />
          <Pagination
            page={pagination.page}
            totalPages={pagination.totalPages}
            totalItems={pagination.total}
            onPageChange={handlePageChange}
          />
        </div>
      )}
    </div>
  );
}
