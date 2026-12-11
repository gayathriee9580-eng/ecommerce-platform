import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ImageOff,
  Package,
  Pencil,
  Plus,
  Store,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import EmptyState from '../components/EmptyState.jsx';
import ErrorState from '../components/ErrorState.jsx';
import LoadingState from '../components/LoadingState.jsx';
import Pagination from '../components/Pagination.jsx';
import { DEFAULT_CATEGORIES } from '../components/ProductFilters.jsx';
import SearchBar from '../components/SearchBar.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useDebounce } from '../hooks/useDebounce.js';
import { getApiErrorMessage } from '../services/api.js';
import {
  createProduct,
  deleteProduct,
  fetchProducts,
  updateProduct,
} from '../services/productService.js';
import { formatCurrency, getStockStatus } from '../utils/formatters.js';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const PAGE_LIMIT = 12;

const EMPTY_FORM = {
  name: '',
  description: '',
  price: '',
  category: DEFAULT_CATEGORIES[0],
  stock: '0',
};

const STOCK_BADGE_CLASSES = {
  in_stock: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  low_stock: 'bg-amber-50 text-amber-700 ring-amber-200',
  out_of_stock: 'bg-rose-50 text-rose-700 ring-rose-200',
};

/**
 * Validates selected image file MIME type and size (<= 5 MB) before upload.
 * @param {File | null} file
 * @returns {string}
 */
export function validateProductImageFile(file) {
  if (!file) return '';
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    return 'Only JPEG, PNG, and WebP images are supported.';
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return 'Image file size must not exceed 5 MB.';
  }
  return '';
}

/**
 * Product management page for Admin (all products) and Sales Person (own products only).
 * Supports listing, search, pagination, create, edit, delete, and Cloudinary image uploads.
 */
export default function ManageProductsPage({ initialData = null }) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const sellerFilterId = !isAdmin && user?._id ? user._id : '';

  const [products, setProducts] = useState(initialData?.products || []);
  const [pagination, setPagination] = useState(
    initialData?.pagination || { total: 0, page: 1, limit: PAGE_LIMIT, totalPages: 1 }
  );
  const [page, setPage] = useState(1);
  const [keyword, setKeyword] = useState('');
  const debouncedKeyword = useDebounce(keyword, 350);

  const [loading, setLoading] = useState(!initialData);
  const [error, setError] = useState(initialData?.error || '');
  const [feedback, setFeedback] = useState(null);

  const [formOpen, setFormOpen] = useState(Boolean(initialData?.formOpen));
  const [editingProduct, setEditingProduct] = useState(null);
  const [formValues, setFormValues] = useState(EMPTY_FORM);
  const [imageFile, setImageFile] = useState(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState('');
  const [deletingId, setDeletingId] = useState('');

  const categoryOptions = useMemo(() => {
    const merged = new Set(DEFAULT_CATEGORIES);
    if (formValues.category) merged.add(formValues.category);
    for (const item of products) {
      if (item?.category) merged.add(item.category);
    }
    return Array.from(merged);
  }, [formValues.category, products]);

  const loadManagedProducts = useCallback(
    async (targetPage = page, searchTerm = debouncedKeyword) => {
      if (!user) return;
      setLoading(true);
      setError('');
      try {
        const data = await fetchProducts({
          keyword: searchTerm,
          seller: sellerFilterId || undefined,
          page: targetPage,
          limit: PAGE_LIMIT,
        });
        setProducts(Array.isArray(data?.products) ? data.products : []);
        setPagination(
          data?.pagination || { total: 0, page: targetPage, limit: PAGE_LIMIT, totalPages: 1 }
        );
      } catch (err) {
        setError(getApiErrorMessage(err, 'Unable to load products.'));
      } finally {
        setLoading(false);
      }
    },
    [user, sellerFilterId, page, debouncedKeyword]
  );

  useEffect(() => {
    if (!initialData) {
      loadManagedProducts(page, debouncedKeyword);
    }
  }, [initialData, page, debouncedKeyword, loadManagedProducts]);

  useEffect(() => {
    return () => {
      if (imagePreviewUrl && imagePreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(imagePreviewUrl);
      }
    };
  }, [imagePreviewUrl]);

  function resetForm() {
    if (imagePreviewUrl && imagePreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(imagePreviewUrl);
    }
    setEditingProduct(null);
    setFormValues(EMPTY_FORM);
    setImageFile(null);
    setImagePreviewUrl('');
    setFormError('');
    setFormOpen(false);
  }

  function openCreateForm() {
    resetForm();
    setFormOpen(true);
    setFeedback(null);
  }

  function openEditForm(product) {
    if (imagePreviewUrl && imagePreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(imagePreviewUrl);
    }
    setEditingProduct(product);
    setFormValues({
      name: product.name || '',
      description: product.description || '',
      price: String(product.price ?? ''),
      category: product.category || DEFAULT_CATEGORIES[0],
      stock: String(product.stock ?? 0),
    });
    setImageFile(null);
    setImagePreviewUrl(product.imageUrl || '');
    setFormError('');
    setFormOpen(true);
    setFeedback(null);
  }

  function handleFileChange(event) {
    const selected = event.target.files?.[0] || null;
    const fileError = validateProductImageFile(selected);
    if (fileError) {
      setFormError(fileError);
      setImageFile(null);
      return;
    }

    setFormError('');
    setImageFile(selected);
    if (imagePreviewUrl && imagePreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(imagePreviewUrl);
    }
    if (selected && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      setImagePreviewUrl(URL.createObjectURL(selected));
    }
  }

  async function handleFormSubmit(event) {
    event.preventDefault();
    setFormError('');
    setFeedback(null);

    const name = formValues.name.trim();
    const description = formValues.description.trim();
    const category = formValues.category.trim();
    const price = Number(formValues.price);
    const stock = Number(formValues.stock);

    if (name.length < 2 || name.length > 140) {
      setFormError('Product name must be between 2 and 140 characters.');
      return;
    }
    if (description.length < 5 || description.length > 4000) {
      setFormError('Product description must be between 5 and 4000 characters.');
      return;
    }
    if (!Number.isFinite(price) || price <= 0) {
      setFormError('Price must be greater than zero.');
      return;
    }
    if (!Number.isInteger(stock) || stock < 0) {
      setFormError('Stock must be a non-negative whole integer.');
      return;
    }
    if (!editingProduct && !imageFile) {
      setFormError('Please select a JPEG, PNG, or WebP product image.');
      return;
    }

    setSaving(true);
    try {
      if (editingProduct) {
        if (imageFile) {
          const payload = new FormData();
          payload.append('name', name);
          payload.append('description', description);
          payload.append('price', String(price));
          payload.append('category', category);
          payload.append('stock', String(stock));
          payload.append('image', imageFile);
          await updateProduct(editingProduct._id, payload);
        } else {
          await updateProduct(editingProduct._id, {
            name,
            description,
            price,
            category,
            stock,
          });
        }
        setFeedback({ ok: true, message: `"${name}" updated successfully.` });
      } else {
        const payload = new FormData();
        payload.append('name', name);
        payload.append('description', description);
        payload.append('price', String(price));
        payload.append('category', category);
        payload.append('stock', String(stock));
        payload.append('image', imageFile);
        await createProduct(payload);
        setFeedback({ ok: true, message: `"${name}" created and uploaded to Cloudinary.` });
      }

      resetForm();
      await loadManagedProducts(editingProduct ? page : 1, debouncedKeyword);
      if (!editingProduct) {
        setPage(1);
      }
    } catch (err) {
      setFormError(getApiErrorMessage(err, 'Failed to save product.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete(product) {
    setDeletingId(product._id);
    setFeedback(null);
    try {
      await deleteProduct(product._id);
      setConfirmDeleteId('');
      setFeedback({ ok: true, message: `"${product.name}" deleted.` });
      await loadManagedProducts(page, debouncedKeyword);
    } catch (err) {
      setFeedback({ ok: false, message: getApiErrorMessage(err, 'Failed to delete product.') });
    } finally {
      setDeletingId('');
    }
  }

  const pageTitle = isAdmin ? 'All Products' : 'My Products';
  const pageSubtitle = isAdmin
    ? 'Manage catalog products across all sellers.'
    : 'Create, update, and manage products you sell.';

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            <Package className="h-6 w-6 text-indigo-600" aria-hidden="true" />
            {pageTitle}
          </h1>
          <p className="mt-1 text-sm text-slate-600">{pageSubtitle}</p>
        </div>

        <button
          type="button"
          onClick={formOpen ? resetForm : openCreateForm}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700"
        >
          {formOpen ? (
            <>
              <X className="h-4 w-4" aria-hidden="true" />
              Close Form
            </>
          ) : (
            <>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add Product
            </>
          )}
        </button>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            feedback.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {feedback.message}
        </div>
      )}

      {formOpen && (
        <section
          aria-label={editingProduct ? 'Edit product form' : 'Create product form'}
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <h2 className="text-lg font-bold text-slate-900">
              {editingProduct ? `Edit: ${editingProduct.name}` : 'Add New Product'}
            </h2>
            <button
              type="button"
              onClick={resetForm}
              aria-label="Cancel product form"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {formError && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700"
            >
              {formError}
            </div>
          )}

          <form onSubmit={handleFormSubmit} className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label htmlFor="manage-product-name" className="mb-1 block text-sm font-medium text-slate-700">
                Product Name
              </label>
              <input
                id="manage-product-name"
                type="text"
                required
                minLength={2}
                maxLength={140}
                value={formValues.name}
                onChange={(e) => setFormValues((prev) => ({ ...prev, name: e.target.value }))}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div>
              <label htmlFor="manage-product-category" className="mb-1 block text-sm font-medium text-slate-700">
                Category
              </label>
              <select
                id="manage-product-category"
                value={formValues.category}
                onChange={(e) => setFormValues((prev) => ({ ...prev, category: e.target.value }))}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                {categoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="manage-product-price" className="mb-1 block text-sm font-medium text-slate-700">
                Price (INR)
              </label>
              <input
                id="manage-product-price"
                type="number"
                required
                min="0.01"
                step="0.01"
                value={formValues.price}
                onChange={(e) => setFormValues((prev) => ({ ...prev, price: e.target.value }))}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div>
              <label htmlFor="manage-product-stock" className="mb-1 block text-sm font-medium text-slate-700">
                Stock Quantity
              </label>
              <input
                id="manage-product-stock"
                type="number"
                required
                min="0"
                step="1"
                value={formValues.stock}
                onChange={(e) => setFormValues((prev) => ({ ...prev, stock: e.target.value }))}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div className="md:col-span-2">
              <label htmlFor="manage-product-description" className="mb-1 block text-sm font-medium text-slate-700">
                Description
              </label>
              <textarea
                id="manage-product-description"
                required
                rows={3}
                minLength={5}
                maxLength={4000}
                value={formValues.description}
                onChange={(e) =>
                  setFormValues((prev) => ({ ...prev, description: e.target.value }))
                }
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div className="md:col-span-2">
              <label htmlFor="manage-product-image" className="mb-1 block text-sm font-medium text-slate-700">
                Product Image {editingProduct ? '(optional — leave empty to keep current image)' : '(JPEG, PNG, or WebP, max 5 MB)'}
              </label>
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100">
                  <Upload className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                  <span>{imageFile ? imageFile.name : 'Choose Image'}</span>
                  <input
                    id="manage-product-image"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleFileChange}
                    className="sr-only"
                  />
                </label>

                {imagePreviewUrl && (
                  <img
                    src={imagePreviewUrl}
                    alt="Product preview"
                    className="h-16 w-20 rounded-xl border border-slate-200 object-cover"
                  />
                )}
              </div>
            </div>

            <div className="flex justify-end gap-3 md:col-span-2">
              <button
                type="button"
                onClick={resetForm}
                disabled={saving}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {saving
                  ? 'Saving...'
                  : editingProduct
                    ? 'Save Changes'
                    : 'Create Product'}
              </button>
            </div>
          </form>
        </section>
      )}

      <SearchBar
        value={keyword}
        onChange={(value) => {
          setKeyword(value);
          setPage(1);
        }}
        onClear={() => {
          setKeyword('');
          setPage(1);
        }}
        placeholder={`Search ${isAdmin ? 'all' : 'your'} products...`}
      />

      {loading && <LoadingState count={4} message="Loading products..." />}

      {!loading && error && (
        <ErrorState
          title="Unable to load managed products"
          message={error}
          onRetry={() => loadManagedProducts(page, debouncedKeyword)}
        />
      )}

      {!loading && !error && products.length === 0 && (
        <EmptyState
          title={keyword.trim() ? 'No matching products' : 'No products yet'}
          message={
            keyword.trim()
              ? 'Try clearing your search keyword.'
              : 'Click "Add Product" to publish your first product listing.'
          }
          hasActiveFilters={Boolean(keyword.trim())}
          onClearFilters={() => {
            setKeyword('');
            setPage(1);
          }}
        />
      )}

      {!loading && !error && products.length > 0 && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {products.map((product) => {
              const stockInfo = getStockStatus(product.stock);
              const badgeStyle = STOCK_BADGE_CLASSES[stockInfo.tone];
              const isConfirming = confirmDeleteId === product._id;
              const isDeleting = deletingId === product._id;
              const sellerName =
                typeof product.seller === 'object' && product.seller?.name
                  ? product.seller.name
                  : '';

              return (
                <article
                  key={product._id}
                  className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row"
                >
                  <div className="flex gap-4">
                    <div className="h-24 w-28 shrink-0 overflow-hidden rounded-xl bg-slate-100">
                      {product.imageUrl ? (
                        <img
                          src={product.imageUrl}
                          alt={product.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-slate-400">
                          <ImageOff className="h-6 w-6" aria-hidden="true" />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 space-y-1">
                      <span className="text-xs font-medium uppercase tracking-wide text-indigo-600">
                        {product.category}
                      </span>
                      <h2 className="truncate text-base font-semibold text-slate-900">
                        {product.name}
                      </h2>
                      <p className="line-clamp-2 text-xs text-slate-600">{product.description}</p>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <span className="text-sm font-bold text-slate-900">
                          {formatCurrency(product.price)}
                        </span>
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${badgeStyle}`}
                        >
                          {stockInfo.label}
                        </span>
                      </div>
                      {isAdmin && sellerName && (
                        <p className="flex items-center gap-1 text-xs text-slate-500">
                          <Store className="h-3 w-3" aria-hidden="true" />
                          Seller: {sellerName}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center justify-end gap-2 sm:flex-col sm:items-end sm:justify-between">
                    <button
                      type="button"
                      onClick={() => openEditForm(product)}
                      disabled={isDeleting}
                      aria-label={`Edit ${product.name}`}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      Edit
                    </button>

                    {isConfirming ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleConfirmDelete(product)}
                          disabled={isDeleting}
                          className="rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                        >
                          {isDeleting ? 'Deleting...' : 'Confirm'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId('')}
                          disabled={isDeleting}
                          className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(product._id)}
                        disabled={isDeleting}
                        aria-label={`Delete ${product.name}`}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Delete
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          <Pagination
            page={pagination.page}
            totalPages={pagination.totalPages}
            totalItems={pagination.total}
            onPageChange={setPage}
          />
        </div>
      )}
    </div>
  );
}
