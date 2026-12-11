/**
 * @tiniwish/shared
 * Shared domain constants, currency utilities, and type contracts.
 */

export const STORE_CURRENCY = "INR" as const;

export const GST_RATES = {
  JEWELLERY: 3.0,
  HOME_DECOR: 12.0,
  GIFTS: 18.0,
} as const;

export const SHIPPING_THRESHOLDS = {
  FREE_SHIPPING_MIN_AMOUNT: 999,
  STANDARD_FEE: 99,
  EXPRESS_FEE: 199,
} as const;

export const COD_RULES = {
  MIN_ORDER_AMOUNT: 499,
  MAX_ORDER_AMOUNT: 5000,
  CONVENIENCE_FEE: 49,
} as const;

/**
 * Converts standard Rupee amount to Paise (smallest integer currency unit).
 * Eliminates JavaScript floating-point inaccuracies.
 */
export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * 100);
}

/**
 * Converts Paise to Rupee decimal amount.
 */
export function paiseToRupees(paise: number): number {
  return paise / 100;
}
