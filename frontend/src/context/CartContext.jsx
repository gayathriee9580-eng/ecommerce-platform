import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './AuthContext.jsx';
import { getApiErrorMessage } from '../services/api.js';
import {
  addToCart as addToCartApi,
  clearCart as clearCartApi,
  fetchCart as fetchCartApi,
  removeFromCart as removeFromCartApi,
  updateCartItemQuantity as updateCartQuantityApi,
} from '../services/cartService.js';

const EMPTY_CART = { items: [], totalItems: 0, totalAmount: 0 };

const CartContext = createContext(null);

/**
 * Manages backend-persisted shopping cart state and server-calculated totals.
 */
export function CartProvider({ children }) {
  const { isAuthenticated } = useAuth();
  const [cart, setCart] = useState(EMPTY_CART);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [pendingIds, setPendingIds] = useState({});
  const [clearing, setClearing] = useState(false);

  const applyCartData = useCallback((data) => {
    setCart({
      items: Array.isArray(data?.items) ? data.items : [],
      totalItems: Number(data?.totalItems) || 0,
      totalAmount: Number(data?.totalAmount) || 0,
    });
  }, []);

  const refreshCart = useCallback(async () => {
    if (!isAuthenticated) {
      setCart(EMPTY_CART);
      setError('');
      setLoading(false);
      return EMPTY_CART;
    }

    setLoading(true);
    setError('');
    try {
      const data = await fetchCartApi();
      applyCartData(data);
      return data;
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to load shopping cart.'));
      return EMPTY_CART;
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, applyCartData]);

  useEffect(() => {
    refreshCart();
  }, [refreshCart]);

  const setItemPending = useCallback((productId, flag) => {
    setPendingIds((prev) => {
      const next = { ...prev };
      if (flag) {
        next[productId] = true;
      } else {
        delete next[productId];
      }
      return next;
    });
  }, []);

  const addItem = useCallback(
    async (productId, quantity = 1) => {
      if (!isAuthenticated) {
        return {
          ok: false,
          requiresAuth: true,
          message: 'Please log in to add products to your cart.',
        };
      }

      if (pendingIds[productId] || clearing) {
        return { ok: false, pending: true, message: 'Request already in progress.' };
      }

      setItemPending(productId, true);
      try {
        const data = await addToCartApi(productId, quantity);
        applyCartData(data);
        setError('');
        return { ok: true, message: 'Added to cart.' };
      } catch (err) {
        return { ok: false, message: getApiErrorMessage(err, 'Could not add item to cart.') };
      } finally {
        setItemPending(productId, false);
      }
    },
    [isAuthenticated, pendingIds, clearing, setItemPending, applyCartData]
  );

  const updateQuantity = useCallback(
    async (productId, quantity) => {
      if (!isAuthenticated) {
        return {
          ok: false,
          requiresAuth: true,
          message: 'Please log in to update your cart.',
        };
      }

      if (pendingIds[productId] || clearing) {
        return { ok: false, pending: true, message: 'Request already in progress.' };
      }

      setItemPending(productId, true);
      try {
        const data = await updateCartQuantityApi(productId, quantity);
        applyCartData(data);
        setError('');
        return { ok: true, message: 'Cart quantity updated.' };
      } catch (err) {
        return { ok: false, message: getApiErrorMessage(err, 'Could not update quantity.') };
      } finally {
        setItemPending(productId, false);
      }
    },
    [isAuthenticated, pendingIds, clearing, setItemPending, applyCartData]
  );

  const removeItem = useCallback(
    async (productId) => {
      if (!isAuthenticated) {
        return {
          ok: false,
          requiresAuth: true,
          message: 'Please log in to update your cart.',
        };
      }

      if (pendingIds[productId] || clearing) {
        return { ok: false, pending: true, message: 'Request already in progress.' };
      }

      setItemPending(productId, true);
      try {
        const data = await removeFromCartApi(productId);
        applyCartData(data);
        setError('');
        return { ok: true, message: 'Item removed from cart.' };
      } catch (err) {
        return { ok: false, message: getApiErrorMessage(err, 'Could not remove item.') };
      } finally {
        setItemPending(productId, false);
      }
    },
    [isAuthenticated, pendingIds, clearing, setItemPending, applyCartData]
  );

  const clearAll = useCallback(async () => {
    if (!isAuthenticated) {
      return {
        ok: false,
        requiresAuth: true,
        message: 'Please log in to clear your cart.',
      };
    }

    if (clearing) {
      return { ok: false, pending: true, message: 'Clear cart already in progress.' };
    }

    setClearing(true);
    try {
      const data = await clearCartApi();
      applyCartData(data);
      setError('');
      return { ok: true, message: 'Cart cleared.' };
    } catch (err) {
      return { ok: false, message: getApiErrorMessage(err, 'Could not clear cart.') };
    } finally {
      setClearing(false);
    }
  }, [isAuthenticated, clearing, applyCartData]);

  const value = useMemo(
    () => ({
      items: cart.items,
      totalItems: cart.totalItems,
      totalAmount: cart.totalAmount,
      loading,
      error,
      pendingIds,
      clearing,
      addItem,
      updateQuantity,
      removeItem,
      clearAll,
      refreshCart,
    }),
    [cart, loading, error, pendingIds, clearing, addItem, updateQuantity, removeItem, clearAll, refreshCart]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

/**
 * Accesses the shopping cart context.
 */
export function useCart() {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error('useCart must be used within a CartProvider.');
  }
  return context;
}

export default CartContext;
