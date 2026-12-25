import { orderRepository, CreateOrderParams } from "@/repositories/order.repository";
import { addressRepository } from "@/repositories/address.repository";
import { cartRepository } from "@/repositories/cart.repository";
import { productRepository } from "@/repositories/product.repository";
import { pincodeService } from "@/features/shipping/pincode.service";
import { paymentProviderRegistry } from "@/features/payments/payment-provider.registry";
import { paymentService } from "@/features/payments/payment.service";
import { rupeesToPaise } from "akshpay";
import { assertCommerceTestOnly } from "@/lib/commerce-containment";
import { calculateCartFinancials, CouponRule } from "@/lib/cart-calculations";
import {
  CheckoutCalculationDTO,
  CreateOrderRequestDTO,
  OrderDTO,
  VerifyPaymentRequestDTO,
  CheckoutItemDTO,
} from "@/types/checkout";
import { CartItemDTO } from "@/types/cart";
import { AuthUser } from "@/lib/auth";
import { ResolvedCartContext } from "@/lib/cart-session";
import {
  BadRequestError,
  NotFoundError,
  UnauthorizedError,
  ConflictError,
} from "@/lib/errors";
import { logger } from "@/lib/logger";

const SEED_COUPONS: CouponRule[] = [
  {
    code: "WELCOME10",
    description: "10% off on your first luxury purchase above ₹999",
    discountType: "PERCENTAGE",
    discountValue: 10,
    minOrderAmount: 999,
    maxDiscountCap: 500,
    isActive: true,
  },
  {
    code: "TINIWISH10",
    description: "10% off on handcrafted treasures",
    discountType: "PERCENTAGE",
    discountValue: 10,
    minOrderAmount: 499,
    maxDiscountCap: 500,
    isActive: true,
  },
  {
    code: "TINIWISH15",
    description: "15% off on celebratory orders above ₹2,499",
    discountType: "PERCENTAGE",
    discountValue: 15,
    minOrderAmount: 2499,
    maxDiscountCap: 1000,
    isActive: true,
  },
  {
    code: "FREESHIP",
    description: "Free express shipping on all orders",
    discountType: "FREE_SHIPPING",
    discountValue: 99,
    minOrderAmount: 499,
    isActive: true,
  },
];

export class CheckoutService {
  /**
   * Calculates checkout financials, shipping fees, Indian GST, and delivery estimate.
   */
  async calculateCheckoutFinancials(params: {
    pincode: string;
    couponCode?: string | null;
    paymentMethod?: "RAZORPAY" | "COD" | "UPI";
    isGiftWrapped?: boolean;
    items?: CheckoutItemDTO[];
    cartContext?: ResolvedCartContext;
  }): Promise<CheckoutCalculationDTO> {
    const { pincode, couponCode, isGiftWrapped, items: clientItems, cartContext } = params;

    // 1. Validate PIN code
    if (!pincodeService.isValidPincode(pincode)) {
      throw new BadRequestError("Please provide a valid 6-digit Indian PIN code");
    }

    const serviceability = pincodeService.checkServiceability(pincode);

    // 2. Resolve items from server Cart or verify client variant IDs against database
    const cartItems = await this.resolveAuthoritativeItems(clientItems, cartContext);

    if (cartItems.length === 0) {
      throw new BadRequestError("Your shopping cart is empty");
    }

    // 3. Find active coupon rule
    let couponRule: CouponRule | null = null;
    if (couponCode && couponCode.trim()) {
      const cleanCode = couponCode.trim().toUpperCase();
      couponRule = SEED_COUPONS.find((c) => c.code === cleanCode && c.isActive) || null;
    }

    // 4. Calculate core financials
    const { calculation, appliedCoupon } = calculateCartFinancials(cartItems, couponRule);

    const giftFee = isGiftWrapped ? 99 : 0;
    const codFee = 0; // Complimentary COD
    const grandTotal = Math.round((calculation.grandTotal + giftFee + codFee) * 100) / 100;

    return {
      subtotal: calculation.subtotal,
      discountAmount: calculation.discountAmount,
      taxAmount: calculation.taxAmount,
      cgstAmount: calculation.cgstAmount,
      sgstAmount: calculation.sgstAmount,
      igstAmount: calculation.igstAmount,
      shippingFee: calculation.shippingFee,
      codFee,
      giftFee,
      grandTotal,
      isFreeShipping: calculation.isFreeShipping,
      isCodAvailable: serviceability.isCodAvailable,
      appliedCoupon,
      estimatedDeliveryDays: serviceability.estimatedDays,
      estimatedDeliveryDate: serviceability.estimatedDeliveryDate,
      courierName: serviceability.courier,
    };
  }

  /**
   * Creates an order with database transactions, stock validation, address snapshots, and idempotency protection.
   */
  async createOrder(
    data: CreateOrderRequestDTO,
    authUser?: AuthUser | null,
    cartContext?: ResolvedCartContext
  ): Promise<OrderDTO> {
    assertCommerceTestOnly();
    const {
      idempotencyKey,
      customer,
      shippingAddress,
      billingAddress = shippingAddress,
      paymentMethod,
      couponCode,
      isGiftWrapped = false,
      notes,
      items: clientItems,
    } = data;

    // 1. Validate PIN code
    if (!pincodeService.isValidPincode(shippingAddress.pincode)) {
      throw new BadRequestError("Please provide a valid 6-digit Indian PIN code");
    }

    // 2. Resolve authoritative server items and check stock
    const cartItems = await this.resolveAuthoritativeItems(clientItems, cartContext);
    if (cartItems.length === 0) {
      throw new BadRequestError("Cannot checkout an empty shopping cart");
    }

    // 3. Validate stock availability for all items
    await this.validateStockAvailability(cartItems);

    // 4. Calculate authoritative server financials
    let couponRule: CouponRule | null = null;
    if (couponCode && couponCode.trim()) {
      const clean = couponCode.trim().toUpperCase();
      couponRule = SEED_COUPONS.find((c) => c.code === clean && c.isActive) || null;
    }

    const { calculation, appliedCoupon } = calculateCartFinancials(cartItems, couponRule);
    const giftFee = isGiftWrapped ? 99 : 0;
    const codFee = 0;
    const totalAmount = Math.round((calculation.grandTotal + giftFee + codFee) * 100) / 100;

    // 6. Generate public order number: e.g. TW-2026-849201
    const orderNumber = `TW-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;

    // Reject unsupported methods before any order is persisted.
    if (paymentMethod === "RAZORPAY") {
      throw new BadRequestError("Razorpay is disabled until its provider integration is verified");
    }
    // Resolve provider availability without creating a remote payment yet.
    const upiProvider = paymentMethod === "UPI"
      ? paymentProviderRegistry.getProviderForMethod("UPI") : null;

    // Only an authenticated identity establishes order ownership.
    const resolvedUserId = authUser?.id || null;

    const orderParams: CreateOrderParams = {
      idempotencyKey,
      orderNumber,
      userId: resolvedUserId,
      customerName: customer.name,
      customerEmail: customer.email,
      customerPhone: customer.phone,
      status: paymentMethod === "COD" ? "PROCESSING" : "PENDING_PAYMENT",
      subtotal: calculation.subtotal,
      discountAmount: calculation.discountAmount,
      taxAmount: calculation.taxAmount,
      cgstAmount: calculation.cgstAmount,
      sgstAmount: calculation.sgstAmount,
      igstAmount: calculation.igstAmount,
      shippingFee: calculation.shippingFee,
      codFee,
      giftFee,
      totalAmount,
      paymentMethod,
      paymentStatus: "PENDING",
      shippingAddress,
      billingAddress,
      couponCode: appliedCoupon?.code || null,
      isGiftWrapped,
      notes: notes || null,
      items: cartItems.map((item) => {
        const itemTotal = Number(item.price) * item.quantity;
        const gstRate = item.gstRatePercent || 3.0;
        const taxAmount = Math.round(((itemTotal * gstRate) / (100 + gstRate)) * 100) / 100;

        return {
          variantId: item.variantId || null,
          productTitle: item.title,
          variantTitle: item.variantTitle || "Default",
          sku: item.sku || `SKU-${item.productId.substring(0, 8)}`,
          hsnCode: "7117",
          unitPrice: item.mrp || item.price,
          sellingPrice: item.price,
          quantity: item.quantity,
          taxRatePercent: gstRate,
          taxAmount,
          totalPrice: itemTotal,
          imageUrl: item.image,
          attributes: item.attributes || {},
        };
      }),
      provider: upiProvider?.name,
      amountInPaise: rupeesToPaise(totalAmount),
    };

    // 9. Execute database transaction
    const { newlyCreated, ...originalOrder } = await orderRepository.createOrderWithTransaction(orderParams);
    let createdOrder: OrderDTO = originalOrder;

    // Claim the durable payment row before any PSP request. An uncertain provider
    // outcome remains INITIATED for reconciliation; never blindly create again.
    if (upiProvider && !createdOrder.redirectUrl) {
      const claimed = await orderRepository.claimUpiCreation(createdOrder.id, idempotencyKey);
      if (!claimed) throw new ConflictError("Payment already initiated; reconciliation required");
      const amountInPaise = rupeesToPaise(createdOrder.totalAmount);
      const result = await upiProvider.createPayment({
        orderId: createdOrder.id, orderNumber: createdOrder.orderNumber,
        amountInRupees: createdOrder.totalAmount, amountInPaise, currency: "INR",
        customer: { name: createdOrder.customerName, email: createdOrder.customerEmail, phone: createdOrder.customerPhone },
        idempotencyKey,
        upiOptions: { generateQR: true },
      });
      if (!result.success || result.provider !== upiProvider.name || result.providerReferenceId !== createdOrder.orderNumber ||
          result.amountInPaise !== amountInPaise || result.currency !== "INR" || !result.redirectUrl ||
          new URL(result.redirectUrl).protocol !== "https:") {
        throw new ConflictError("Payment creation requires reconciliation");
      }
      createdOrder = await orderRepository.saveUpiCreation(createdOrder.id, idempotencyKey, result.redirectUrl);
    }

    // Automatically save new delivery address to user's saved addresses if requested
    if (newlyCreated && resolvedUserId && shippingAddress?.saveToProfile && !shippingAddress.id) {
      addressRepository.createAddress(resolvedUserId, shippingAddress).catch((err) => {
        logger.warn("Could not save address to profile during checkout", { err });
      });
    }

    // 10. Clear caller's database cart if cartContext is available
    if (newlyCreated && cartContext) {
      try {
        const cartId = await cartRepository.getOrCreateCart({
          userId: cartContext.userId,
          sessionToken: cartContext.sessionToken,
        });
        await cartRepository.clearCart(cartId);
      } catch {
        // Ignored
      }
    }

    return createdOrder;
  }

  /**
   * Verifies Razorpay payment signature and activates order.
   */
  async verifyPayment(
    orderId: string,
    paymentData: VerifyPaymentRequestDTO,
    authUser?: AuthUser | null
  ): Promise<OrderDTO> {
    assertCommerceTestOnly();
    throw new BadRequestError("Razorpay is disabled until its provider integration is verified");
  }

  /**
   * Verifies UPI payment status via AkshPay provider and activates order.
   */
  async verifyUpiPayment(
    orderId: string,
    transactionId?: string,
    authUser?: AuthUser | null
  ): Promise<OrderDTO> {
    assertCommerceTestOnly();
    let order = await orderRepository.findById(orderId);
    if (!order) {
      order = await orderRepository.findByOrderNumber(orderId);
    }
    if (!order) {
      throw new NotFoundError(`Order with ID '${orderId}' not found`);
    }

    if (!authUser || !order.userId || order.userId !== authUser.id) {
      throw new UnauthorizedError("You are not authorized to modify this order");
    }

    if (order.paymentMethod !== "UPI") throw new BadRequestError("Order is not a UPI order");
    return await paymentService.confirmPayment(order.id, transactionId);
  }

  /**
   * Retrieves an order by ID or orderNumber, with privacy protection.
   */
  async getOrder(
    identifier: string,
    authUser?: AuthUser | null
  ): Promise<OrderDTO> {
    // Guest order access remains disabled until verified guest ownership exists.
    if (!authUser) {
      throw new UnauthorizedError("Please sign in to view your order");
    }

    const order =
      (await orderRepository.findById(identifier)) ||
      (await orderRepository.findByOrderNumber(identifier));

    // Return the same response for absent and inaccessible orders to avoid
    // disclosing whether another customer's order exists.
    if (!order || (!(authUser.role === "ADMIN" && authUser.aal === "aal2") && order.userId !== authUser.id)) {
      throw new NotFoundError("Order not found");
    }

    // Do not surface stale payment instructions or internal replay keys.
    return {
      ...order,
      idempotencyKey: undefined,
      razorpayOrderId: undefined,
      razorpayKeyId: undefined,
      redirectUrl: undefined,
      upiQrDataUrl: undefined,
      upiUri: undefined,
      intentLinks: undefined,
    };
  }

  /**
   * Validates available stock for each cart item.
   */
  private async validateStockAvailability(items: CartItemDTO[]): Promise<void> {
    for (const item of items) {
      if (item.variantId) {
        // Query product details from product repository
        const product = await productRepository.findById(item.productId);
        if (product) {
          const variant = product.variants.find((v) => v.id === item.variantId);
          if (variant && variant.stockQuantity < item.quantity) {
            if (variant.stockQuantity <= 0) {
              throw new ConflictError(
                `Item '${item.title}' is currently out of stock.`
              );
            }
            throw new ConflictError(
              `Only ${variant.stockQuantity} units available for '${item.title}'. Please reduce quantity.`
            );
          }
        }
      }
    }
  }

  /**
   * Resolves authoritative items from server cart or fetches genuine database prices.
   */
  private async resolveAuthoritativeItems(
    clientItems?: CheckoutItemDTO[],
    cartContext?: ResolvedCartContext
  ): Promise<CartItemDTO[]> {
    // 1. If client provided items, verify genuine server prices and stock against database
    // Never trust client prices: authoritatively resolve variant sellingPrice, mrp, and real stock
    if (clientItems && clientItems.length > 0) {
      const verifiedItems: CartItemDTO[] = [];

      for (const cItem of clientItems) {
        const prod = await productRepository.findById(cItem.productId);
        if (!prod) throw new BadRequestError("Unknown product in checkout");

        const variant = cItem.variantId
          ? prod.variants.find((v) => v.id === cItem.variantId)
          : prod.variants.find((v) => v.isDefault) || prod.variants[0];
        if (!variant || !variant.isActive) throw new BadRequestError("Unknown or inactive variant in checkout");
        if (!Number.isSafeInteger(cItem.quantity) || cItem.quantity < 1 || cItem.quantity > 99) throw new BadRequestError("Invalid item quantity");
        const existing = verifiedItems.find(item => item.variantId === variant.id);
        if (existing) {
          existing.quantity += cItem.quantity;
          if (existing.quantity > 99) throw new BadRequestError("Item quantity exceeds limit");
          existing.itemTotal = existing.price * existing.quantity;
          continue;
        }

        const genuinePrice = variant ? Number(variant.sellingPrice) : 0;
        const genuineMrp = variant ? Number(variant.mrp) : genuinePrice;
        const primaryImage =
          prod.images.find((img) => img.isPrimary)?.url ||
          prod.images[0]?.url ||
          cItem.image ||
          "/images/placeholder.jpg";

        const availableStock = variant.stockQuantity ?? 0;

        verifiedItems.push({
          id: `item_${prod.id}_${variant?.id || "def"}`,
          cartId: "guest_cart",
          variantId: variant?.id || "default",
          productId: prod.id,
          title: prod.title,
          variantTitle: variant?.title || "Default",
          sku: variant?.sku || `SKU-${prod.id}`,
          slug: prod.slug,
          image: primaryImage,
          price: genuinePrice,
          mrp: genuineMrp,
          quantity: cItem.quantity,
          attributes: variant?.attributes || {},
          stockQuantity: availableStock,
          lowStockThreshold: variant?.lowStockThreshold ?? 2,
          isAvailable: availableStock > 0,
          gstRatePercent: 3.0,
          itemTotal: genuinePrice * cItem.quantity,
        });
      }

      if (verifiedItems.length > 0) {
        return verifiedItems;
      }
    }

    // 2. Fallback: If no client items provided, retrieve from server-side database cart
    if (cartContext) {
      try {
        const cartId = await cartRepository.getOrCreateCart({
          userId: cartContext.userId,
          sessionToken: cartContext.sessionToken,
        });
        const cart = await cartRepository.getCartById(cartId);

        if (cart && cart.items && cart.items.length > 0) {
          return cart.items;
        }
      } catch (err) {
        throw err;
      }
    }

    return [];
  }
}

export const checkoutService = new CheckoutService();
