import { API_BASE_URL } from "../utils/apiBaseUrl.js";
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { requestBrowserLocation } from '../utils/browserLocation';
import { calculateBestBundleTierDiscount, calculateCartTotals, getNextBundleDiscountTier, readAppliedBundleOfferId, readAppliedCoupon, writeAppliedBundleOfferId, clearAppliedCoupon, normalizeCouponCode } from '../utils/cartCheckout';
import { loadCartItems, saveCartItems, clearCartItems } from '../utils/cartPersistence';
import FlashSaleOffer from '../components/FlashSaleOffer';
import CartOffersModal from '../components/CartOffersModal';
import { useStartupReadiness } from '../startup/StartupReadinessProvider';

const REQUEST_ADMIN_PAYMENT_METHOD = "Request to Admin";
const GFX_CREDITS_PAYMENT_METHOD = "GFX's Credits";

function formatCurrency(value, currency = null) {
  const amount = Number(value || 0);

  if (!currency) {
    return new Intl.NumberFormat('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  }

  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
  }).format(amount);
}

export default function CheckoutPage({ darkMode = false }) {
  const navigate = useNavigate();
  const { reportResource, retryKey, routeId } = useStartupReadiness();
  const isLoggedInCustomer = Boolean(localStorage.getItem('token'));
  const browserLocationRef = useRef(null);
  const browserLocationPromiseRef = useRef(null);
  const hasLoadedCart = useRef(false);
  const cartLoadPromiseRef = useRef(Promise.resolve([]));
  const previousCartRetryKey = useRef(retryKey);
  const skipCartMutationEffectsRef = useRef(false);
  const hydratedItemsRef = useRef(null);
  const [items, setItems] = useState([]);
  const [couponCode, setCouponCode] = useState('');
  const [coupon, setCoupon] = useState(null);
  const [couponMessage, setCouponMessage] = useState('');
  const [appliedFlashSale, setAppliedFlashSale] = useState(null);
  const [availableCoupons, setAvailableCoupons] = useState([]);
  const [availableCouponsError, setAvailableCouponsError] = useState('');
  const [bundleOffers, setBundleOffers] = useState([]);
  const [bundleOffersError, setBundleOffersError] = useState('');
  const [availableFlashSales, setAvailableFlashSales] = useState([]);
  const [showOffersModal, setShowOffersModal] = useState(false);
  const [selectedBundleOfferId, setSelectedBundleOfferId] = useState(readAppliedBundleOfferId);
  const [flashSaleApplyRequest, setFlashSaleApplyRequest] = useState(null);
  const [flashSaleClearRequest, setFlashSaleClearRequest] = useState(null);
  const flashSaleApplyRequestId = useRef(0);
  const flashSaleClearRequestId = useRef(0);
  const manualOfferSelection = useRef(false);
  const [billing, setBilling] = useState({ fullName: '', email: '', phone: '', address: '', city: '', state: '', country: 'India' });
  const [paymentMethod, setPaymentMethod] = useState('');
  const [hasCreditPackage, setHasCreditPackage] = useState(false);
  const hasCreditPackageRef = useRef(hasCreditPackage);
  const syncPaymentMethodsRef = useRef(null);
  hasCreditPackageRef.current = hasCreditPackage;
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const [googlePayId, setGooglePayId] = useState('');
  const [googlePayQr, setGooglePayQr] = useState(null);
  const [googlePayUtr, setGooglePayUtr] = useState('');
  const [googlePaySubmitted, setGooglePaySubmitted] = useState(false);
  const [taxSettings, setTaxSettings] = useState([{ enabled: true, rate: 18, label: 'GST', id: 1 }]);
  const [subscriptionRestricted, setSubscriptionRestricted] = useState(false);
  const [availableCredits, setAvailableCredits] = useState(null);
  const resolveEnabledPaymentMethods = (settings = {}) => {
    const normalizedSettings = settings && typeof settings === 'object' ? settings : {};
    const explicitGateways = Array.isArray(normalizedSettings.enabledGateways)
      ? normalizedSettings.enabledGateways
      : [];

    const inferredGateways = Array.isArray(normalizedSettings.enabledGateways)
      ? []
      : Object.values(normalizedSettings)
        .filter((value) => value && typeof value === 'object' && value.gateway)
        .map((value) => String(value.gateway).trim())
        .filter(Boolean);

    return [...new Set([...explicitGateways, ...inferredGateways].map((gateway) => String(gateway).trim()).filter(Boolean))];
  };

  const [availablePaymentMethods, setAvailablePaymentMethods] = useState([]);
  const clearFlashSaleSelection = useCallback(() => {
    localStorage.removeItem('appliedFlashSale');
    setAppliedFlashSale(null);
    flashSaleClearRequestId.current += 1;
    setFlashSaleClearRequest({ requestId: flashSaleClearRequestId.current });
  }, []);

  const getBrowserLocationPromise = () => {
    if (browserLocationRef.current) return Promise.resolve(browserLocationRef.current);
    if (!browserLocationPromiseRef.current) {
      browserLocationPromiseRef.current = requestBrowserLocation().then((location) => {
        if (location) {
          browserLocationRef.current = location;
        } else {
          browserLocationPromiseRef.current = null;
        }
        return location;
      });
    }
    return browserLocationPromiseRef.current;
  };

  useEffect(() => {
    let active = true;
    const isRetry = previousCartRetryKey.current !== retryKey;
    previousCartRetryKey.current = retryKey;
    hasLoadedCart.current = false;
    reportResource('cartCheckout', 'loading', '', routeId);
    cartLoadPromiseRef.current = loadCartItems({ strict: true });
    cartLoadPromiseRef.current.then((loadedItems) => {
      if (!active) return;
      skipCartMutationEffectsRef.current = isRetry;
      hydratedItemsRef.current = isRetry ? loadedItems : null;
      setItems(loadedItems);
      setHasCreditPackage(loadedItems.some((item) => item.creditPackage));
      hasLoadedCart.current = true;
      reportResource('cartCheckout', 'ready', '', routeId);
    }).catch((error) => {
      if (!active) return;
      console.error('Failed to load cart:', error);
      reportResource('cartCheckout', 'error', 'Unable to load your cart. Please retry.', routeId);
    });
    return () => {
      active = false;
      hasLoadedCart.current = false;
    };
  }, [reportResource, retryKey, routeId]);

  useEffect(() => {
    let active = true;
    axios.get(`${API_BASE_URL}/checkout/active-bundle-discounts`)
      .then((response) => {
        if (!Array.isArray(response.data?.offers)) throw new Error('Active bundle discount response was invalid.');
        if (active) setBundleOffers(response.data.offers);
      })
      .catch((error) => {
        console.error('Failed to load active bundle discounts:', error);
        if (active) setBundleOffersError(error.response?.data?.error || 'Unable to load bundle discounts.');
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!token) return;

    axios.get(`${API_BASE_URL}/checkout/available-coupons`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((response) => {
        setAvailableCoupons(Array.isArray(response.data) ? response.data : []);
      })
      .catch((error) => {
        console.error('Failed to load available coupons:', error);
        setAvailableCouponsError(error.response?.data?.error || 'Unable to load your available coupons.');
      });
  }, []);

  useEffect(() => {
    const token = localStorage.getItem('token');
    if (token) {
      axios.get(`${API_BASE_URL}/subscription-status`, { headers: { Authorization: `Bearer ${token}` } })
        .then((response) => {
          const restricted = Boolean(response.data?.active && response.data?.canPurchase);
          setSubscriptionRestricted(restricted);
        })
        .catch(() => setSubscriptionRestricted(false));
    }
    const syncPaymentMethods = async () => {
      let nextMethods = [];
      try {
        const token = localStorage.getItem('token');
        const [settingsResult, profileResult] = await Promise.allSettled([
          axios.get(`${API_BASE_URL}/payment-settings`),
          axios.get(`${API_BASE_URL}/profile`, { headers: token ? { Authorization: `Bearer ${token}` } : {} }),
        ]);
        if (settingsResult.status === 'fulfilled') {
          setGooglePayId(settingsResult.value.data?.googlePayId || '');
          nextMethods = [
            ...(hasCreditPackageRef.current ? [REQUEST_ADMIN_PAYMENT_METHOD] : []),
            ...(!hasCreditPackageRef.current ? [GFX_CREDITS_PAYMENT_METHOD] : []),
            ...resolveEnabledPaymentMethods(settingsResult.value.data || {}),
          ];
        } else if (!hasCreditPackageRef.current) {
          nextMethods = [GFX_CREDITS_PAYMENT_METHOD];
        }
        if (profileResult.status === 'fulfilled') {
          const credits = Number(profileResult.value.data?.credits);
          setAvailableCredits(Number.isFinite(credits) ? Math.max(0, credits) : null);
        } else {
          console.error('Failed to load customer credit balance:', profileResult.reason);
          setAvailableCredits(null);
        }
      } catch (error) {
        console.error('Failed to load payment settings from backend:', error);
      }
      setAvailablePaymentMethods(nextMethods);
      setPaymentMethod((currentMethod) => nextMethods.includes(currentMethod) ? currentMethod : '');
    };

    syncPaymentMethodsRef.current = syncPaymentMethods;
    syncPaymentMethods();
    const refreshInterval = setInterval(syncPaymentMethods, 5000);
    window.addEventListener('storage', syncPaymentMethods);
    window.addEventListener('payment-gateways-updated', syncPaymentMethods);
    window.addEventListener('focus', syncPaymentMethods);

    const syncSavedCoupon = async () => {
      const savedCoupon = readAppliedCoupon();
      if (!savedCoupon.code) return;

      let savedItems;
      try {
        savedItems = await cartLoadPromiseRef.current;
      } catch (error) {
        return;
      }

      try {
        const token = localStorage.getItem('token');
        const res = await axios.post(`${API_BASE_URL}/checkout/validate-coupon`, { code: savedCoupon.code, items: savedItems }, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        const nextCoupon = res.data?.coupon || null;
        setCouponCode(savedCoupon.code);
        setCoupon(nextCoupon);
        localStorage.setItem('appliedCoupon', JSON.stringify({ code: savedCoupon.code, coupon: nextCoupon }));
        setSelectedBundleOfferId('');
        writeAppliedBundleOfferId('');
        clearFlashSaleSelection();
      } catch (error) {
        setCouponCode('');
        setCoupon(null);
        setCouponMessage('');
        clearAppliedCoupon();
      }
    };

    syncSavedCoupon();

    const profile = JSON.parse(localStorage.getItem('profile') || '{}');
    setBilling((prev) => ({
      ...prev,
      fullName: profile.full_name || profile.fullName || localStorage.getItem('fullName') || '',
      email: profile.email || localStorage.getItem('email') || '',
    }));

    // Fetch tax settings from backend
    const fetchTaxSettings = async () => {
      try {
        const res = await axios.get(`${API_BASE_URL}/settings/pricing`);
        if (res.data?.tax_settings) {
          const parsed = Array.isArray(res.data.tax_settings) 
            ? res.data.tax_settings 
            : (typeof res.data.tax_settings === 'string' ? JSON.parse(res.data.tax_settings) : []);
          setTaxSettings(parsed.length > 0 ? parsed : [{ enabled: true, rate: 18, label: 'GST', id: 1 }]);
        }
      } catch (err) {
        console.error('Failed to load tax settings:', err);
      }
    };

    fetchTaxSettings();

    return () => {
      hasLoadedCart.current = false;
      clearInterval(refreshInterval);
      window.removeEventListener('storage', syncPaymentMethods);
      window.removeEventListener('payment-gateways-updated', syncPaymentMethods);
      window.removeEventListener('focus', syncPaymentMethods);
    };
  }, [clearFlashSaleSelection]);

  useEffect(() => {
    syncPaymentMethodsRef.current?.();
  }, [hasCreditPackage]);

  useEffect(() => {
    if (!subscriptionRestricted || !items.length || items.every((item) => item.creditPackage)) return;
    navigate('/pricing', { replace: true });
  }, [items, navigate, subscriptionRestricted]);

  // Persist cart to server/localStorage whenever items change after the initial cart load.
  useEffect(() => {
    if (!hasLoadedCart.current) return;
    if (skipCartMutationEffectsRef.current) return;
    if (items === hydratedItemsRef.current) return;
    saveCartItems(items);
    window.dispatchEvent(new Event('cartUpdated'));
  }, [items]);

  useEffect(() => {
    if (!hasLoadedCart.current || !items.length || items.some((item) => item.creditPackage || item.subscription)) return;
    if (skipCartMutationEffectsRef.current) return;
    const syncFirstOrderCoupon = async () => {
      try {
        const token = localStorage.getItem('token');
        const response = await axios.post(`${API_BASE_URL}/checkout/first-order-coupon`, { items }, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        const { coupon: firstOrderCoupon, eligible, message } = response.data || {};
        if (manualOfferSelection.current) return;
        if (!firstOrderCoupon) return;
        if (eligible) {
          setSelectedBundleOfferId('');
          writeAppliedBundleOfferId('');
          clearFlashSaleSelection();
          setCouponCode(firstOrderCoupon.code);
          setCoupon(firstOrderCoupon);
          setCouponMessage(message || 'Your First Order coupon has been applied automatically.');
          localStorage.setItem('appliedCoupon', JSON.stringify({ code: firstOrderCoupon.code, coupon: firstOrderCoupon }));
          return;
        }
        setCoupon(null);
        setCouponCode('');
        setCouponMessage(message || '');
        clearAppliedCoupon();
      } catch (error) {
        console.error('Failed to check First Order coupon:', error);
        setCouponMessage(error.response?.data?.error || 'Unable to check First Order coupon availability.');
      }
    };
    syncFirstOrderCoupon();
  }, [items, clearFlashSaleSelection]);

  useEffect(() => {
    if (skipCartMutationEffectsRef.current && items === hydratedItemsRef.current) {
      skipCartMutationEffectsRef.current = false;
      hydratedItemsRef.current = null;
    }
  }, [items]);

  const cartCurrency = useMemo(
    () => items.find((item) => item.currency)?.currency || null,
    [items]
  );

  const handleFlashSaleChange = useCallback((flashSale) => {
    setAppliedFlashSale(flashSale);
  }, []);
  const handleFlashSaleOffersLoaded = useCallback((sales) => {
    setAvailableFlashSales(sales);
  }, []);
  const applyFlashSaleFromOffers = useCallback((sale) => {
    manualOfferSelection.current = true;
    setCoupon(null);
    setCouponCode('');
    setCouponMessage('');
    clearAppliedCoupon();
    setSelectedBundleOfferId('');
    writeAppliedBundleOfferId('');
    setAppliedFlashSale(null);
    flashSaleApplyRequestId.current += 1;
    setFlashSaleApplyRequest({ saleId: sale.id, requestId: flashSaleApplyRequestId.current });
  }, []);
  const applyBundleFromOffers = useCallback((offerId) => {
    manualOfferSelection.current = true;
    setCoupon(null);
    setCouponCode('');
    setCouponMessage('');
    clearAppliedCoupon();
    clearFlashSaleSelection();
    const nextOfferId = String(offerId);
    setSelectedBundleOfferId(nextOfferId);
    writeAppliedBundleOfferId(nextOfferId);
  }, [clearFlashSaleSelection]);
  const totals = useMemo(() => calculateCartTotals(items, {
    coupon,
    flashSaleDiscount: appliedFlashSale?.discount || 0,
    bundleDiscount: calculateBestBundleTierDiscount(items, bundleOffers, selectedBundleOfferId).discount,
    taxSettings,
    currency: cartCurrency
  }), [items, coupon, appliedFlashSale, taxSettings, cartCurrency, bundleOffers, selectedBundleOfferId]);
  const bundleDeal = useMemo(
    () => calculateBestBundleTierDiscount(items, bundleOffers, selectedBundleOfferId),
    [items, bundleOffers, selectedBundleOfferId]
  );
  const bundleOfferActive = !coupon && !readAppliedCoupon().code && !(appliedFlashSale?.discount > 0);
  const hasOtherAppliedOffer = Boolean(
    coupon
    || (selectedBundleOfferId && bundleDeal.discount > 0)
    || readAppliedCoupon().code
  );
  const nextBundleTier = getNextBundleDiscountTier(
    bundleOffers,
    bundleDeal.assetCount,
    bundleDeal.tier?.discountPercent || 0
  );
  const creditsRequired = Math.ceil(totals.total);
  const hasEnoughCredits = availableCredits !== null && availableCredits >= creditsRequired;

  useEffect(() => {
    if (!availablePaymentMethods.length) return;

    setPaymentMethod((currentMethod) => {
      const currentIsCredits = currentMethod.toLowerCase() === GFX_CREDITS_PAYMENT_METHOD.toLowerCase();
      if (availablePaymentMethods.includes(currentMethod) && (!currentIsCredits || hasEnoughCredits)) {
        return currentMethod;
      }

      const creditsMethod = availablePaymentMethods.find(
        (method) => method.toLowerCase() === GFX_CREDITS_PAYMENT_METHOD.toLowerCase()
      );
      if (!currentMethod && creditsMethod && hasEnoughCredits) {
        return creditsMethod;
      }

      return availablePaymentMethods.find(
        (method) => method.toLowerCase() !== GFX_CREDITS_PAYMENT_METHOD.toLowerCase()
      ) || (creditsMethod && hasEnoughCredits ? creditsMethod : '');
    });
  }, [availablePaymentMethods, hasEnoughCredits]);

  const applyCoupon = async (couponCodeToApply = couponCode) => {
    const nextCode = normalizeCouponCode(couponCodeToApply);
    if (!nextCode) return false;
    try {
      const token = localStorage.getItem('token');
      const res = await axios.post(`${API_BASE_URL}/checkout/validate-coupon`, { code: nextCode, items }, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const nextCoupon = res.data.coupon || null;
      manualOfferSelection.current = true;
      setSelectedBundleOfferId('');
      writeAppliedBundleOfferId('');
      clearFlashSaleSelection();
      setCouponCode(nextCode);
      setCoupon(nextCoupon);
      setCouponMessage(res.data.message || 'Coupon applied');
      localStorage.setItem('appliedCoupon', JSON.stringify({ code: nextCode, coupon: nextCoupon }));
      return true;
    } catch (error) {
      setCoupon(null);
      setCouponMessage(error.response?.data?.error || 'Coupon could not be applied');
      clearAppliedCoupon();
      return false;
    }
  };

  const applyCouponFromOffers = async (code) => applyCoupon(code);

  const removeCoupon = () => {
    setCoupon(null);
    setCouponCode('');
    setCouponMessage('Coupon removed');
    clearAppliedCoupon();
  };

  const submitOrder = async () => {
    if (!items.length) return;
    if (subscriptionRestricted && !items.every((item) => item.creditPackage)) {
      setMessage('Your active subscription is currently valid. New purchases are available after the download limit is reached or the plan expires.');
      return;
    }
    if (totals.total > 0 && paymentMethod === 'Google Pay' && !googlePayId) {
      setMessage('Google Pay is not configured. Please contact support.');
      return;
    }
    if (totals.total > 0 && paymentMethod === GFX_CREDITS_PAYMENT_METHOD && !hasEnoughCredits) {
      setMessage(availableCredits === null
        ? 'Unable to verify your GFX Credits balance. Please refresh and try again.'
        : `Insufficient credits. This order requires ${creditsRequired} credits; your current balance is ${availableCredits}.`);
      return;
    }
    setSubmitting(true);
    setMessage('');
    try {
      const browserLocationPromise = getBrowserLocationPromise();
      let browserLocation = browserLocationRef.current;
      const token = localStorage.getItem('token');
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const payload = {
        items,
        billing,
        browserLocation,
        paymentMethod: totals.total === 0 ? 'free' : paymentMethod,
        couponCode: coupon?.code || '',
        bundleOfferId: bundleOfferActive ? selectedBundleOfferId || null : null,
        flashSaleId: !coupon ? appliedFlashSale?.sale?.id || null : null,
        flashSaleAssetIds: !coupon ? appliedFlashSale?.selectedAssetIds || [] : [],
        currency: cartCurrency,
        taxRate: totals.tax > 0
          ? Number((totals.tax / Math.max(1, totals.subtotal - totals.discount)).toFixed(4))
          : 0,
        taxBreakdown: totals.taxBreakdown || [],
      };
      let res;
      try {
        res = await axios.post(`${API_BASE_URL}/checkout/place-order`, payload, { headers });
      } catch (error) {
        const missingLocation = error.response?.status === 400
          && error.response?.data?.error
            === 'Country, state/province, and city are required. Allow browser location or enter them manually.';
        if (!missingLocation || browserLocation) throw error;

        browserLocation = await browserLocationPromise;
        if (!browserLocation) throw error;
        browserLocationRef.current = browserLocation;
        res = await axios.post(`${API_BASE_URL}/checkout/place-order`, {
          ...payload,
          browserLocation,
        }, { headers });
      }

      if (!browserLocation) {
        void browserLocationPromise.then((location) => {
          if (!location) return undefined;
          return axios.post(`${API_BASE_URL}/checkout/order-location`, {
            orderId: res.data.orderId,
            browserLocation: location,
          }, { headers }).catch((error) => {
            console.error(
              'Could not save browser location for the order:',
              error.response?.data?.error || error.message
            );
          });
        }).catch((error) => {
          console.error('Could not capture browser location for the order:', error.message || error);
        });
      }

      if (totals.total > 0 && paymentMethod === 'Google Pay') {
        const orderTotal = Number(res.data?.total ?? totals.total);
        const paymentReference = res.data.orderNumber || `Order ${res.data.orderId}`;
        const paymentUri = `upi://pay?pa=${encodeURIComponent(googlePayId)}&pn=${encodeURIComponent('GFXunlimit')}&am=${encodeURIComponent(orderTotal.toFixed(2))}&cu=INR&tn=${encodeURIComponent(paymentReference)}`;
        setGooglePayUtr('');
        setGooglePaySubmitted(false);
        setGooglePayQr({ paymentUri, amount: orderTotal, orderId: res.data.orderId, orderNumber: res.data.orderNumber || '', merchantUpiId: googlePayId });
        setMessage('');
        return;
      }
      await clearCartItems();
      clearAppliedCoupon();
      writeAppliedBundleOfferId('');
      localStorage.removeItem('appliedFlashSale');
      window.dispatchEvent(new Event('cartUpdated'));
      navigate('/orders');
      setMessage(res.data.message || 'Order placed successfully');
    } catch (error) {
      setMessage(error.response?.data?.error || 'Unable to place order');
    } finally {
      setSubmitting(false);
    }
  };

  const submitGooglePayPayment = async () => {
    const utr = googlePayUtr.trim();
    if (!utr) {
      setMessage('Enter UTR / Transaction ID.');
      return;
    }
    if (!/^\d{7,64}$/.test(utr)) {
      setMessage('Enter UTR / Transaction ID.');
      return;
    }

    setSubmitting(true);
    setMessage('');
    try {
      const token = localStorage.getItem('token');
      const response = await axios.post(`${API_BASE_URL}/checkout/submit-google-pay-payment`, {
        orderId: googlePayQr?.orderId,
        utr,
      }, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      await clearCartItems();
      clearAppliedCoupon();
      writeAppliedBundleOfferId('');
      localStorage.removeItem('appliedFlashSale');
      window.dispatchEvent(new Event('cartUpdated'));
      setGooglePaySubmitted(true);
      setMessage(response.data?.message || 'Payment details submitted. Your order is complete and downloads are available.');
    } catch (error) {
      setMessage(error.response?.data?.error || 'Unable to submit payment for verification.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', padding: '32px 20px 48px', background: darkMode ? '#020617' : '#f8fafc', color: darkMode ? '#f8fafc' : '#0f172a' }}>
      <CartOffersModal
        open={showOffersModal}
        onClose={() => setShowOffersModal(false)}
        darkMode={darkMode}
        items={items}
        coupons={availableCoupons}
        appliedCoupon={coupon}
        couponError={availableCouponsError}
        onApplyCoupon={applyCouponFromOffers}
        flashSales={availableFlashSales}
        appliedFlashSale={appliedFlashSale}
        onApplyFlashSale={applyFlashSaleFromOffers}
        bundleOffers={bundleOffers}
        appliedBundleOfferId={bundleOfferActive ? selectedBundleOfferId : ''}
        bundleApplicationActive={bundleOfferActive}
        onApplyBundle={applyBundleFromOffers}
        subscriptionRestricted={subscriptionRestricted}
      />
      <div style={{ maxWidth: 1320, margin: '0 auto', display: 'grid', gridTemplateColumns: '1.15fr 0.85fr', gap: 24 }}>
        <div style={{ display: 'grid', gap: 16 }}>
          <div style={{ padding: 24, borderRadius: 24, background: darkMode ? 'rgba(255,255,255,0.05)' : '#fff', border: darkMode ? '1px solid rgba(255,255,255,0.08)' : '1px solid rgba(226,232,240,1)' }}>
            <p style={{ color: '#ED2224', textTransform: 'uppercase', letterSpacing: '0.2em', fontWeight: 700, margin: 0 }}>Secure checkout</p>
            <h1 style={{ margin: '6px 0 16px', fontSize: '2rem' }}>Complete your order</h1>
            <div style={{ display: 'grid', gap: 12 }} onFocusCapture={() => { void getBrowserLocationPromise(); }}>
              <input placeholder="Full name" value={billing.fullName} onChange={(e) => setBilling({ ...billing, fullName: e.target.value })} style={inputStyle} />
              <input placeholder="Email" value={billing.email} onChange={(e) => setBilling({ ...billing, email: e.target.value })} style={inputStyle} />
              <input placeholder="Phone" value={billing.phone} onChange={(e) => setBilling({ ...billing, phone: e.target.value })} style={inputStyle} />
              <input placeholder="Address" value={billing.address} onChange={(e) => setBilling({ ...billing, address: e.target.value })} style={inputStyle} />
              <input required placeholder="City" value={billing.city} onChange={(e) => setBilling({ ...billing, city: e.target.value })} style={inputStyle} />
              <input required placeholder="State / Province" value={billing.state} onChange={(e) => setBilling({ ...billing, state: e.target.value })} style={inputStyle} />
              <input required placeholder="Country" value={billing.country} onChange={(e) => setBilling({ ...billing, country: e.target.value })} style={inputStyle} />
            </div>
          </div>

          <div style={{ padding: 24, borderRadius: 24, background: darkMode ? 'rgba(255,255,255,0.05)' : '#fff', border: darkMode ? '1px solid rgba(255,255,255,0.08)' : '1px solid rgba(226,232,240,1)' }}>
            <h2 style={{ marginTop: 0 }}>Payment</h2>
            <div style={{ display: 'grid', gap: 10 }}>
              {totals.total > 0 ? (
                availablePaymentMethods.length > 0 ? (
                  availablePaymentMethods.map((method) => {
                    const isCreditsMethod = method.toLowerCase() === GFX_CREDITS_PAYMENT_METHOD.toLowerCase();
                    const creditsUnavailable = isCreditsMethod && !hasEnoughCredits;
                    return (
                      <label key={method} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '12px 14px', borderRadius: 14, border: paymentMethod === method ? '1px solid #ED2224' : '1px solid #cbd5e1', opacity: creditsUnavailable ? 0.65 : 1 }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <input type="radio" name="paymentMethod" value={method} aria-label={method} checked={paymentMethod === method} disabled={creditsUnavailable} onChange={() => setPaymentMethod(method)} />
                          <span>{method}</span>
                        </span>
                        {isCreditsMethod && (
                          <span style={{ opacity: 0.5, textAlign: 'right' }}>
                            ({availableCredits === null ? 'balance unavailable' : `${availableCredits} available; ${creditsRequired} required`})
                          </span>
                        )}
                      </label>
                    );
                  })
                ) : (
                  <div style={{ padding: '12px 14px', borderRadius: 14, border: '1px solid #cbd5e1' }}>No payment methods enabled by admin</div>
                )
              ) : (
                <div style={{ padding: '12px 14px', borderRadius: 14, border: '1px solid #cbd5e1' }}>No payment required for zero total</div>
              )}
            </div>
          </div>
        </div>

        <div style={{ display: 'grid', gap: 16 }}>
          <div style={{ padding: 24, borderRadius: 24, background: darkMode ? 'rgba(255,255,255,0.05)' : '#fff', border: darkMode ? '1px solid rgba(255,255,255,0.08)' : '1px solid rgba(226,232,240,1)', position: 'sticky', top: 24 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <h2 style={{ marginTop: 0 }}>Order summary</h2>
              {isLoggedInCustomer && (
                <button type="button" onClick={() => setShowOffersModal(true)} style={{ border: '1px solid #d9212b', borderRadius: 10, padding: '9px 12px', background: 'transparent', color: darkMode ? '#ff8b91' : '#c91d28', cursor: 'pointer', fontWeight: 700 }}>
                  View all offers
                </button>
              )}
            </div>
            {items.map((item) => (
              <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10, color: darkMode ? '#cbd5e1' : '#475569' }}>
                <span>{item.title || 'Asset'} x{item.quantity || 1}</span>
                <span>{formatCurrency((item.unitPrice || item.price || 0) * (item.quantity || 1), item.currency || cartCurrency)}</span>
              </div>
            ))}
            <div style={{ marginTop: 12, display: 'grid', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Subtotal</span><span>{formatCurrency(totals.subtotal, cartCurrency)}</span></div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Discount</span><span style={{ color: totals.discount > 0 ? '#16a34a' : 'inherit' }}>-{formatCurrency(totals.discount, cartCurrency)}</span></div>
              {bundleOfferActive && bundleDeal.discount > 0 ? (
                <div style={{ color: darkMode ? '#6ee7b7' : '#047857', fontSize: '0.9rem' }}>
                  {bundleDeal.offer.name}: {bundleDeal.assetCount} paid assets qualify for {bundleDeal.tier.discountPercent}% off
                  {" "}(-{formatCurrency(bundleDeal.discount, cartCurrency)})
                </div>
              ) : null}
              {nextBundleTier && (
                <div style={{ color: darkMode ? '#cbd5e1' : '#64748b', fontSize: '0.9rem' }}>
                  Add {Math.max(0, nextBundleTier.assetCount - bundleDeal.assetCount)} more paid asset{nextBundleTier.assetCount - bundleDeal.assetCount === 1 ? '' : 's'} to unlock {nextBundleTier.discountPercent}% off.
                </div>
              )}
              {bundleOffersError && <div role="alert" style={{ color: '#DC2626', fontSize: '0.9rem' }}>{bundleOffersError}</div>}
              <div style={{ display: 'grid', gap: 6 }}>
                {(totals.taxBreakdown || []).map((tax, idx) => (
                  <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.95rem', color: darkMode ? '#cbd5e1' : '#64748b' }}>
                    <span>{tax.label} {tax.type === 'fixed' ? `(${formatCurrency(tax.amount, cartCurrency)})` : `(${tax.rate}%)`}</span>
                    <span>{formatCurrency(tax.value, cartCurrency)}</span>
                  </div>
                ))}
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}><span>Total tax</span><span>{formatCurrency(totals.tax, cartCurrency)}</span></div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: '1.08rem', paddingTop: 8, borderTop: darkMode ? '1px solid rgba(255,255,255,0.12)' : '1px solid rgba(226,232,240,1)' }}><span>Total</span><span>{formatCurrency(totals.total, cartCurrency)}</span></div>
            </div>

            <FlashSaleOffer
              items={items}
              subscriptionRestricted={subscriptionRestricted}
              darkMode={darkMode}
              onChange={handleFlashSaleChange}
              onOffersLoaded={handleFlashSaleOffersLoaded}
              applySaleRequest={flashSaleApplyRequest}
              clearSelectionRequest={flashSaleClearRequest}
              hasOtherAppliedOffer={hasOtherAppliedOffer}
              variant="checkout"
              currency={cartCurrency}
            />

            {!(appliedFlashSale?.discount > 0) && (
              <div style={{ marginTop: 16 }}>
                <label style={{ display: 'block', fontWeight: 700, marginBottom: 8 }}>Coupon</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input value={couponCode} onChange={(e) => setCouponCode(e.target.value)} placeholder="WELCOME10" style={{ flex: 1, borderRadius: 12, border: '1px solid #cbd5e1', padding: '10px 12px' }} />
                  {coupon ? (
                    <button onClick={removeCoupon} style={{ border: 'none', background: '#64748b', color: '#fff', borderRadius: 12, padding: '10px 14px', cursor: 'pointer', fontWeight: 700 }}>Remove coupon</button>
                  ) : (
                    <button onClick={applyCoupon} style={{ border: 'none', background: '#ED2224', color: '#fff', borderRadius: 12, padding: '10px 14px', cursor: 'pointer', fontWeight: 700 }}>Apply</button>
                  )}
                </div>
                {couponMessage ? <div style={{ marginTop: 8, color: coupon ? '#16a34a' : '#DC2626', fontSize: '0.95rem' }}>{couponMessage}</div> : null}
                {availableCouponsError ? <div role="alert" style={{ marginTop: 8, color: '#DC2626', fontSize: '0.95rem' }}>{availableCouponsError}</div> : null}
                {availableCoupons.length > 0 ? (
                  <div style={{ display: 'grid', gap: 8, marginTop: 12 }}>
                    <strong>Your available coupons</strong>
                    {availableCoupons.map((availableCoupon) => {
                      const isApplied = String(coupon?.id) === String(availableCoupon.id);
                      return (
                        <div key={availableCoupon.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: 10, borderRadius: 12, background: darkMode ? 'rgba(255,255,255,0.06)' : '#f8fafc' }}>
                          <div>
                            <div>{availableCoupon.code}</div>
                            <div style={{ fontSize: '0.8rem', color: darkMode ? '#cbd5e1' : '#64748b' }}>
                              {String(availableCoupon.discount_type || '').toLowerCase() === 'percentage'
                                ? `${Number(availableCoupon.discount_value || 0)}% off`
                                : String(availableCoupon.discount_type || '').toLowerCase() === 'free_asset'
                                  ? 'Free asset'
                                  : `${String(availableCoupon.discount_type || 'Discount').replace(/_/g, ' ')}: ${Number(availableCoupon.discount_value || 0)}`}
                            </div>
                          </div>
                          <button
                            type="button"
                            aria-label={`Apply coupon ${availableCoupon.code}`}
                            disabled={isApplied}
                            onClick={() => applyCoupon(availableCoupon.code)}
                            style={{ border: 'none', background: isApplied ? '#64748b' : '#ED2224', color: '#fff', borderRadius: 10, padding: '8px 12px', cursor: isApplied ? 'default' : 'pointer', fontWeight: 700 }}
                          >
                            {isApplied ? 'Applied' : 'Apply'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            )}

            <button disabled={submitting || !items.length || (totals.total > 0 && (!paymentMethod || (paymentMethod === GFX_CREDITS_PAYMENT_METHOD && !hasEnoughCredits)))} onClick={submitOrder} style={{ width: '100%', marginTop: 18, border: 'none', borderRadius: 16, padding: '14px 16px', background: '#ED2224', color: '#fff', fontWeight: 800, cursor: 'pointer' }}>
              {submitting ? 'Placing order…' : 'Place order'}
            </button>
            {message ? <div style={{ marginTop: 12, color: '#16a34a', fontWeight: 600 }}>{message}</div> : null}
          </div>
        </div>
      </div>
      {googlePayQr ? (
        <div role="dialog" aria-modal="true" aria-labelledby="google-pay-qr-title" style={{ position: 'fixed', inset: 0, zIndex: 20, display: 'grid', placeItems: 'center', padding: 20, background: 'rgba(15, 23, 42, 0.65)' }}>
          <div style={{ width: 'min(420px, 100%)', maxHeight: '90vh', overflowY: 'auto', padding: 24, borderRadius: 20, background: darkMode ? '#0f172a' : '#fff', color: darkMode ? '#f8fafc' : '#0f172a', textAlign: 'center', boxShadow: '0 20px 60px rgba(15, 23, 42, 0.3)' }}>
            <h2 id="google-pay-qr-title" style={{ marginTop: 0, fontSize: '1.35rem' }}>Google Pay / UPI</h2>
            <p>Amount: {formatCurrency(googlePayQr.amount, 'INR')}</p>
            <img src={`https://api.qrserver.com/v1/create-qr-code/?size=260x260&data=${encodeURIComponent(googlePayQr.paymentUri)}`} alt="Google Pay payment QR code" width="260" height="260" />
            <p style={{ color: darkMode ? '#cbd5e1' : '#475569' }}>Scan the QR code using Google Pay or another supported UPI app.</p>
            {googlePaySubmitted ? (
              <div role="status" style={{ padding: 14, borderRadius: 12, background: darkMode ? '#1e293b' : '#f1f5f9' }}>
                <strong>Order complete</strong>
                <p style={{ margin: '6px 0 12px' }}>{message || 'Payment details submitted. Your downloads are available.'}</p>
                <button type="button" onClick={() => navigate('/orders')} style={{ border: 'none', borderRadius: 12, padding: '10px 16px', background: '#1976d2', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>View orders</button>
              </div>
            ) : (
              <>
                <p style={{ margin: '12px 0 8px', fontWeight: 700 }}>Payment completed?</p>
                <label style={{ display: 'grid', gap: 6, marginBottom: 10, textAlign: 'left', fontWeight: 700 }}>
                  UTR / Transaction ID
                  <input value={googlePayUtr} onChange={(event) => setGooglePayUtr(event.target.value)} placeholder="Enter UTR / Transaction ID" inputMode="numeric" maxLength={64} required style={inputStyle} />
                </label>
                {message ? <p role="alert" style={{ color: '#dc2626', fontWeight: 600 }}>{message}</p> : null}
                <button type="button" onClick={submitGooglePayPayment} disabled={submitting} style={{ width: '100%', border: 'none', borderRadius: 12, padding: '12px 18px', marginTop: 12, background: '#16a34a', color: '#fff', fontWeight: 700, cursor: submitting ? 'not-allowed' : 'pointer' }}>{submitting ? 'Submitting…' : 'Submit Payment'}</button>
              </>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

const inputStyle = {
  width: '100%',
  borderRadius: 14,
  border: '1px solid #cbd5e1',
  padding: '12px 14px',
  fontSize: '0.96rem',
};
