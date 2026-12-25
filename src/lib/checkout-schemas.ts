import { z } from "zod";

export const INDIAN_PHONE_REGEX = /^[6-9]\d{9}$/;
export const INDIAN_PINCODE_REGEX = /^[1-9][0-9]{5}$/;

export const checkoutAddressSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters")
    .max(80, "Full name cannot exceed 80 characters"),
  phone: z
    .string()
    .trim()
    .regex(
      INDIAN_PHONE_REGEX,
      "Please enter a valid 10-digit Indian mobile number (e.g., 9876543210)"
    ),
  pincode: z
    .string()
    .trim()
    .regex(
      INDIAN_PINCODE_REGEX,
      "Please enter a valid 6-digit Indian PIN code (e.g., 110001)"
    ),
  state: z
    .string()
    .trim()
    .min(2, "State is required")
    .max(60, "State name is too long"),
  city: z
    .string()
    .trim()
    .min(2, "City is required")
    .max(60, "City name is too long"),
  addressLine1: z
    .string()
    .trim()
    .min(2, "House, building or apartment details are required")
    .max(120, "Address line is too long"),
  addressLine2: z
    .string()
    .trim()
    .min(2, "Street, area or locality details are required")
    .max(120, "Address line is too long"),
  landmark: z.string().trim().max(100, "Landmark is too long").optional().nullable(),
  addressType: z.enum(["HOME", "WORK", "OTHER"]).default("HOME"),
  saveToProfile: z.boolean().optional(),
});

export const checkoutCustomerSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
  email: z.string().trim().max(254).email("Please enter a valid email address"),
  phone: z
    .string()
    .trim()
    .regex(
      INDIAN_PHONE_REGEX,
      "Please enter a valid 10-digit Indian mobile number"
    ),
});

export const checkoutCalculationSchema = z.object({
  pincode: z
    .string()
    .trim()
    .regex(INDIAN_PINCODE_REGEX, "Please provide a valid 6-digit PIN code"),
  couponCode: z.string().trim().max(64).optional().nullable(),
  paymentMethod: z.enum(["RAZORPAY", "COD", "UPI"]).default("RAZORPAY"),
  isGiftWrapped: z.boolean().optional(),
  items: z
    .array(
      z.object({
        productId: z.string().min(1).max(128),
        variantId: z.string().max(128).optional(),
        quantity: z.number().int().min(1, "Quantity must be at least 1").max(99),
      })
    )
    .max(50)
    .optional(),
});

export const createOrderSchema = z.object({
  idempotencyKey: z
    .string()
    .trim()
    .min(8, "Idempotency key is required to prevent duplicate orders").max(128),
  customer: checkoutCustomerSchema,
  shippingAddress: checkoutAddressSchema,
  billingAddress: checkoutAddressSchema.optional(),
  paymentMethod: z.enum(["RAZORPAY", "COD", "UPI"]),
  couponCode: z.string().trim().max(64).optional().nullable(),
  isGiftWrapped: z.boolean().optional(),
  giftOptions: z
    .object({
      recipientName: z.string().trim().max(80).optional(),
      senderName: z.string().trim().max(80).optional(),
      message: z.string().trim().max(500).optional(),
    })
    .optional()
    .nullable(),
  notes: z.string().trim().max(300, "Notes cannot exceed 300 characters").optional().nullable(),
  items: z
    .array(
      z.object({
        productId: z.string().min(1).max(128),
        variantId: z.string().max(128).optional(),
        quantity: z.number().int().min(1).max(99),
      })
    )
    .max(50)
    .optional(),
});

export const verifyPaymentSchema = z.object({
  paymentMethod: z.enum(["RAZORPAY", "UPI"]).optional(),
  razorpayPaymentId: z.string().max(256).optional(),
  razorpayOrderId: z.string().max(256).optional(),
  razorpaySignature: z.string().max(256).optional(),
  transactionId: z.string().max(256).optional(),
  upiReferenceId: z.string().max(256).optional(),
});

