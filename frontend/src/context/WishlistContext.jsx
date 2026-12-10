import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './AuthContext.jsx';
import { getApiErrorMessage } from '../services/api.js';
import {
  addToWishlist as addToWishlistApi,
  fetchWishlist as fetchWishlistApi,
  removeFromWishlist as removeFromWishlistApi,
} from '../services/wishlistService.js';

const WishlistContext = createContext(null);

/**
 * Manages backend-persisted wishlist state for authenticated users.
 */
export function WishlistProvider({ children }) {
  const { isAuthenticated } = useAuth();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [pendingIds, setPendingIds] = useState({});

  const refreshWishlist = useCallback(async () => {
    if (!isAuthenticated) {
      setItems([]);
      setError('');
      setLoading(false);
      return [];
    }

    setLoading(true);
    setError('');
    try {
      const products = await fetchWishlistApi();
      setItems(products);
      return products;
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to load wishlist.'));
      return [];
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    refreshWishlist();
  }, [refreshWishlist]);

  const wishlistIdSet = useMemo(
    () => new Set(items.map((item) => item?._id).filter(Boolean)),
    [items]
  );

  const isWishlisted = useCallback(
    (productId) => wishlistIdSet.has(productId),
    [wishlistIdSet]
  );

  const toggleWishlist = useCallback(
    async (productId) => {
      if (!isAuthenticated) {
        return {
          ok: false,
          requiresAuth: true,
          message: 'Please log in to save products to your wishlist.',
        };
      }

      if (pendingIds[productId]) {
        return { ok: false, pending: true, message: 'Request already in progress.' };
      }

      setPendingIds((prev) => ({ ...prev, [productId]: true }));

      try {
        const currentlySaved = wishlistIdSet.has(productId);
        const updatedProducts = currentlySaved
          ? await removeFromWishlistApi(productId)
          : await addToWishlistApi(productId);

        setItems(updatedProducts);
        setError('');
        return {
          ok: true,
          action: currentlySaved ? 'removed' : 'added',
          message: currentlySaved ? 'Removed from wishlist.' : 'Added to wishlist.',
        };
      } catch (err) {
        const message = getApiErrorMessage(err, 'Could not update wishlist.');
        return { ok: false, message };
      } finally {
        setPendingIds((prev) => {
          const next = { ...prev };
          delete next[productId];
          return next;
        });
      }
    },
    [isAuthenticated, pendingIds, wishlistIdSet]
  );

  const removeItem = useCallback(
    async (productId) => {
      if (!isAuthenticated) {
        return {
          ok: false,
          requiresAuth: true,
          message: 'Please log in to manage your wishlist.',
        };
      }

      if (pendingIds[productId]) {
        return { ok: false, pending: true, message: 'Request already in progress.' };
      }

      setPendingIds((prev) => ({ ...prev, [productId]: true }));

      try {
        const updatedProducts = await removeFromWishlistApi(productId);
        setItems(updatedProducts);
        setError('');
        return { ok: true, message: 'Removed from wishlist.' };
      } catch (err) {
        const message = getApiErrorMessage(err, 'Could not remove product from wishlist.');
        return { ok: false, message };
      } finally {
        setPendingIds((prev) => {
          const next = { ...prev };
          delete next[productId];
          return next;
        });
      }
    },
    [isAuthenticated, pendingIds]
  );

  const value = useMemo(
    () => ({
      items,
      count: items.length,
      loading,
      error,
      pendingIds,
      isWishlisted,
      toggleWishlist,
      removeItem,
      refreshWishlist,
    }),
    [items, loading, error, pendingIds, isWishlisted, toggleWishlist, removeItem, refreshWishlist]
  );

  return <WishlistContext.Provider value={value}>{children}</WishlistContext.Provider>;
}

/**
 * Accesses the wishlist context.
 */
export function useWishlist() {
  const context = useContext(WishlistContext);
  if (!context) {
    throw new Error('useWishlist must be used within a WishlistProvider.');
  }
  return context;
}

export default WishlistContext;
