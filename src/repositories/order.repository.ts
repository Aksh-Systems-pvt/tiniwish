import { ConflictError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import {
  OrderDTO,
  OrderItemDTO,
  CheckoutAddressDTO,
  PaymentMethodType,
  OrderStatusType,
} from "@/types/checkout";
import { logger } from "@/lib/logger";

export interface CreateOrderParams {
  idempotencyKey: string;
  orderNumber: string;
  userId?: string | null;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  status: OrderStatusType;
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  shippingFee: number;
  codFee: number;
  giftFee: number;
  totalAmount: number;
  paymentMethod: PaymentMethodType;
  paymentStatus: "PENDING" | "INITIATED" | "AUTHORIZED" | "CAPTURED" | "FAILED";
  shippingAddress: CheckoutAddressDTO;
  billingAddress: CheckoutAddressDTO;
  couponCode?: string | null;
  isGiftWrapped: boolean;
  notes?: string | null;
  items: Array<{
    variantId?: string | null;
    productTitle: string;
    variantTitle: string;
    sku: string;
    hsnCode?: string | null;
    unitPrice: number;
    sellingPrice: number;
    quantity: number;
    taxRatePercent: number;
    taxAmount: number;
    totalPrice: number;
    imageUrl?: string | null;
    attributes?: Record<string, string>;
  }>;
  razorpayOrderId?: string | null;
  provider?: string | null;
  providerReferenceId?: string | null;
  providerTransactionId?: string | null;
  amountInPaise?: number;
  redirectUrl?: string | null;
  upiQrDataUrl?: string | null;
  upiUri?: string | null;
  intentLinks?: {
    generic?: string;
    phonepe?: string;
    gpay?: string;
    paytm?: string;
    bhim?: string;
  } | null;
}

interface PrismaOrderWithRelations {
  id: string;
  orderNumber: string;
  idempotencyKey?: string | null;
  userId?: string | null;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  status: string;
  subtotal: unknown;
  discountAmount: unknown;
  taxAmount: unknown;
  cgstAmount: unknown;
  sgstAmount: unknown;
  igstAmount: unknown;
  shippingFee: unknown;
  codFee: unknown;
  giftFee?: unknown;
  totalAmount: unknown;
  paymentMethod: string;
  shippingAddressSnapshot: unknown;
  billingAddressSnapshot: unknown;
  couponCode?: string | null;
  isGiftWrapped: boolean;
  notes?: string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
  payments?: Array<{
    status: string;
    razorpayOrderId?: string | null;
  }>;
  items?: Array<{
    id: string;
    orderId: string;
    variantId?: string | null;
    productTitle: string;
    variantTitle: string;
    sku: string;
    hsnCode?: string | null;
    unitPrice: unknown;
    sellingPrice: unknown;
    quantity: number;
    taxRatePercent: unknown;
    taxAmount: unknown;
    totalPrice: unknown;
    imageUrlSnapshot?: string | null;
    variantAttributesSnapshot?: unknown;
  }>;
}

// Replay must match the persisted owner and immutable order intent.
function canonical(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value && typeof value === "object") return "{" + Object.entries(value)
    .filter(([,v]) => v !== undefined).sort(([a],[b])=>a.localeCompare(b))
    .map(([k,v])=>JSON.stringify(k)+":"+canonical(v)).join(",") + "}";
  return JSON.stringify(value) ?? "null";
}
function assertReplay(existing: OrderDTO, data: CreateOrderParams): void {
  const items = (input: Array<{variantId?: string | null; sku: string; quantity: number; sellingPrice: number}>) =>
    input.map(i => canonical([i.variantId ?? null, i.sku, i.quantity, i.sellingPrice])).sort();
  if (!data.userId || existing.userId !== data.userId ||
      canonical([existing.customerName,existing.customerEmail,existing.customerPhone,existing.paymentMethod,
        existing.totalAmount,existing.couponCode ?? null,existing.isGiftWrapped,existing.notes ?? null,
        existing.shippingAddressSnapshot,existing.billingAddressSnapshot,items(existing.items)]) !==
      canonical([data.customerName,data.customerEmail,data.customerPhone,data.paymentMethod,data.totalAmount,
        data.couponCode ?? null,data.isGiftWrapped,data.notes ?? null,data.shippingAddress,data.billingAddress,items(data.items)])) {
    throw new ConflictError("Order idempotency mismatch");
  }
}

// In-memory store for isolated, deterministic testing
const inMemoryOrders = new Map<string, OrderDTO>();

export class OrderRepository {
  /**
   * Creates an order with items and payment inside a database transaction.
   * If an order with the same idempotencyKey already exists, returns the existing order.
   */
  async createOrderWithTransaction(data: CreateOrderParams): Promise<OrderDTO & { newlyCreated: boolean }> {
    // 1. Check idempotency in memory or DB
    if (process.env.NODE_ENV === "test" && data.idempotencyKey) {
      const existingInMemory = Array.from(inMemoryOrders.values()).find(
        (o) => o.idempotencyKey === data.idempotencyKey
      );
      if (existingInMemory) {
        assertReplay(existingInMemory, data);
        logger.info(`Idempotent order replay (in-memory): ${existingInMemory.orderNumber}`);
        return { ...existingInMemory, newlyCreated: false };
      }
    }

    if (process.env.NODE_ENV === "test") {
      return { ...this.createOrderInMemory(data), newlyCreated: true };
    }

    try {
      return await prisma.$transaction(
        async (tx) => {
          // Idempotency check inside transaction
          if (data.idempotencyKey) {
            const existing = await tx.order.findUnique({
              where: { idempotencyKey: data.idempotencyKey },
              include: {
                items: true,
                payments: { orderBy: { createdAt: "desc" }, take: 1 },
              },
            });
            if (existing) {
              assertReplay(this.mapPrismaOrderToDTO(existing), data);
              logger.info(`Idempotent order replay (DB): ${existing.orderNumber}`);
              return { ...this.mapPrismaOrderToDTO(existing), newlyCreated: false };
            }
          }

          // 1. Create Order, OrderItems, and Payment atomically via nested Prisma create
          const fullOrder = await tx.order.create({
            data: {
              orderNumber: data.orderNumber,
              idempotencyKey: data.idempotencyKey,
              userId: data.userId || null,
              customerName: data.customerName,
              customerEmail: data.customerEmail,
              customerPhone: data.customerPhone,
              status: data.status,
              subtotal: data.subtotal,
              discountAmount: data.discountAmount,
              taxAmount: data.taxAmount,
              cgstAmount: data.cgstAmount,
              sgstAmount: data.sgstAmount,
              igstAmount: data.igstAmount,
              shippingFee: data.shippingFee,
              codFee: data.codFee,
              totalAmount: data.totalAmount,
              paymentMethod: data.paymentMethod,
              shippingAddressSnapshot: JSON.stringify(data.shippingAddress),
              billingAddressSnapshot: JSON.stringify(data.billingAddress),
              couponCode: data.couponCode || null,
              isGiftWrapped: data.isGiftWrapped,
              giftFee: data.giftFee,
              notes: data.notes || null,
              items: {
                create: data.items.map((item) => ({
                  variantId: item.variantId || null,
                  productTitle: item.productTitle,
                  variantTitle: item.variantTitle,
                  sku: item.sku,
                  hsnCode: item.hsnCode || "7117",
                  unitPrice: item.unitPrice,
                  sellingPrice: item.sellingPrice,
                  quantity: item.quantity,
                  taxRatePercent: item.taxRatePercent,
                  taxAmount: item.taxAmount,
                  totalPrice: item.totalPrice,
                  imageUrlSnapshot: item.imageUrl || null,
                  variantAttributesSnapshot: item.attributes || {},
                })),
              },
              payments: {
                create: [
                  {
                    attemptNumber: 1,
                    amount: data.totalAmount,
                    amountInPaise: data.amountInPaise || Math.round(data.totalAmount * 100),
                    currency: "INR",
                    method: data.paymentMethod,
                    status: data.paymentStatus,
                    provider: data.provider || (data.paymentMethod === "UPI" ? "AKSHPAY_PHONEPE" : data.paymentMethod),
                    providerReferenceId:
                      data.providerReferenceId ||
                      (data.paymentMethod === "UPI" ? data.orderNumber : data.razorpayOrderId) ||
                      null,
                    providerTransactionId: data.providerTransactionId || null,
                    idempotencyKey: data.idempotencyKey ? `${data.idempotencyKey}_pay` : null,
                    razorpayOrderId: data.razorpayOrderId || null,
                    gatewayResponse: {
                      upiQrDataUrl: data.upiQrDataUrl || null,
                      upiUri: data.upiUri || null,
                      intentLinks: data.intentLinks || null,
                      redirectUrl: data.redirectUrl || null,
                    },
                  },
                ],
              },
            },
            include: {
              items: true,
              payments: true,
            },
          });

          // 2. Reserve stock atomically; availability is physical stock minus reservations.
          for (const item of data.items) {
            if (item.variantId) {
                const inventory = await tx.inventory.findUnique({
                  where: { variantId: item.variantId },
                });

                if (!inventory || inventory.quantityAvailable - inventory.quantityReserved < item.quantity) throw new Error("Insufficient inventory");
                {
                  const reserved = await tx.inventory.updateMany({
                    where: { variantId: item.variantId, quantityAvailable: inventory.quantityAvailable, quantityReserved: inventory.quantityReserved },
                    data: {
                      quantityReserved: { increment: item.quantity },
                    },
                  });

                  if (reserved.count !== 1) throw new Error("Inventory changed during checkout");
                  await tx.inventoryMovement.create({
                    data: {
                      inventoryId: inventory.id,
                      type: "ORDER_RESERVED",
                      quantityChange: -item.quantity,
                      balanceAfter: inventory.quantityAvailable - inventory.quantityReserved - item.quantity,
                      referenceId: fullOrder.id,
                      reason: `Order ${fullOrder.orderNumber} placed`,
                    },
                  });
                }

            }
          }

          const payment = fullOrder.payments[0];
          const result = this.mapPrismaOrderToDTO(fullOrder, payment?.razorpayOrderId || data.razorpayOrderId);
          return { ...result, newlyCreated: true };
        },
        {
          maxWait: 15000,
          timeout: 30000,
        }
      );
    } catch (error) {
      logger.error("Database transaction failed during order creation.", error);
      throw error;
    }
  }

  /** Single claimant for the already persisted UPI payment intent. */
  async claimUpiCreation(orderId: string, key: string): Promise<boolean> {
    if (process.env.NODE_ENV === "test") {
      const order = inMemoryOrders.get(orderId);
      if (!order || order.idempotencyKey !== key || order.paymentMethod !== "UPI" || order.paymentStatus !== "PENDING") return false;
      order.paymentStatus = "INITIATED";
      return true;
    }
    const updated = await prisma.payment.updateMany({
      where: { orderId, idempotencyKey: key + "_pay", method: "UPI", status: "PENDING",
        order: { status: "PENDING_PAYMENT" } }, data: { status: "INITIATED" },
    });
    return updated.count === 1;
  }

  async saveUpiCreation(orderId: string, key: string, redirectUrl: string): Promise<OrderDTO> {
    if (process.env.NODE_ENV === "test") {
      const order = inMemoryOrders.get(orderId);
      if (!order || order.idempotencyKey !== key || order.paymentStatus !== "INITIATED") throw new ConflictError("Payment intent changed");
      order.redirectUrl = redirectUrl;
      return { ...order };
    }
    const saved = await prisma.payment.updateMany({
      where: { orderId, idempotencyKey: key + "_pay", method: "UPI", status: "INITIATED" },
      data: { gatewayResponse: { redirectUrl } },
    });
    const order = await this.findById(orderId);
    if (saved.count !== 1 || !order) throw new ConflictError("Payment intent changed; reconciliation required");
    return order;
  }

  /**
   * Retrieves an order by ID.
   */
  async findById(id: string): Promise<OrderDTO | null> {
    const mem = inMemoryOrders.get(id);
    if (process.env.NODE_ENV === "test") return mem ? { ...mem } : null;

    try {
      const record = await prisma.order.findUnique({
        where: { id },
        include: {
          items: true,
          payments: { orderBy: { createdAt: "desc" }, take: 1 },
        },
      });

      if (!record) return null;
      return this.mapPrismaOrderToDTO(record);
    } catch (error) {
      logger.warn(`Failed to find order by id: ${id}`, { error });
      throw error;
    }
  }

  /**
   * Retrieves an order by public Order Number.
   */
  async findByOrderNumber(orderNumber: string): Promise<OrderDTO | null> {
    const foundMem = Array.from(inMemoryOrders.values()).find(
      (o) => o.orderNumber === orderNumber
    );
    if (process.env.NODE_ENV === "test") return foundMem ? { ...foundMem } : null;

    try {
      const record = await prisma.order.findUnique({
        where: { orderNumber },
        include: {
          items: true,
          payments: { orderBy: { createdAt: "desc" }, take: 1 },
        },
      });

      if (!record) return null;
      return this.mapPrismaOrderToDTO(record);
    } catch (error) {
      logger.warn(`Failed to find order by orderNumber: ${orderNumber}`, { error });
      throw error;
    }
  }

  /**
   * Updates payment and order status upon payment confirmation.
   */
  async updatePaymentSuccess(
    orderId: string,
    razorpayPaymentId: string,
    razorpaySignature: string
  ): Promise<OrderDTO | null> {
    if (process.env.NODE_ENV !== "test") throw new Error("Legacy payment confirmation disabled");
    const mem = inMemoryOrders.get(orderId);
    if (!mem) return null;
    mem.status = "PROCESSING";
    mem.paymentStatus = "CAPTURED";
    return { ...mem };
  }

  /**
   * In-memory order creation for tests and offline operations.
   */
  private createOrderInMemory(data: CreateOrderParams): OrderDTO {
    const orderId = `ord_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const items: OrderItemDTO[] = data.items.map((item, index) => ({
      id: `item_${orderId}_${index}`,
      orderId,
      variantId: item.variantId || null,
      productTitle: item.productTitle,
      variantTitle: item.variantTitle,
      sku: item.sku,
      hsnCode: item.hsnCode || "7117",
      unitPrice: item.unitPrice,
      sellingPrice: item.sellingPrice,
      quantity: item.quantity,
      taxRatePercent: item.taxRatePercent,
      taxAmount: item.taxAmount,
      totalPrice: item.totalPrice,
      imageUrl: item.imageUrl || null,
      attributes: item.attributes || {},
    }));

    const orderDTO: OrderDTO = {
      id: orderId,
      orderNumber: data.orderNumber,
      idempotencyKey: data.idempotencyKey,
      userId: data.userId || null,
      customerName: data.customerName,
      customerEmail: data.customerEmail,
      customerPhone: data.customerPhone,
      status: data.status,
      subtotal: data.subtotal,
      discountAmount: data.discountAmount,
      taxAmount: data.taxAmount,
      cgstAmount: data.cgstAmount,
      sgstAmount: data.sgstAmount,
      igstAmount: data.igstAmount,
      shippingFee: data.shippingFee,
      codFee: data.codFee,
      giftFee: data.giftFee,
      totalAmount: data.totalAmount,
      paymentMethod: data.paymentMethod,
      paymentStatus: data.paymentStatus,
      shippingAddressSnapshot: data.shippingAddress,
      billingAddressSnapshot: data.billingAddress,
      couponCode: data.couponCode || null,
      isGiftWrapped: data.isGiftWrapped,
      notes: data.notes || null,
      items,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      razorpayOrderId: data.razorpayOrderId || null,
      razorpayKeyId: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || "rzp_test_placeholderKeyId",
      upiQrDataUrl: data.upiQrDataUrl || null,
      upiUri: data.upiUri || null,
      intentLinks: data.intentLinks || null,
      redirectUrl: data.redirectUrl || null,
    };

    inMemoryOrders.set(orderId, orderDTO);
    return orderDTO;
  }

  /**
   * Formats Prisma Order model to standard OrderDTO.
   */
  private mapPrismaOrderToDTO(
    order: PrismaOrderWithRelations,
    razorpayOrderId?: string | null
  ): OrderDTO {
    let shippingAddress: CheckoutAddressDTO;
    let billingAddress: CheckoutAddressDTO;

    try {
      shippingAddress =
        typeof order.shippingAddressSnapshot === "string"
          ? JSON.parse(order.shippingAddressSnapshot)
          : (order.shippingAddressSnapshot as CheckoutAddressDTO);
    } catch {
      shippingAddress = {
        fullName: order.customerName,
        phone: order.customerPhone,
        pincode: "110001",
        state: "Delhi",
        city: "New Delhi",
        addressLine1: "Primary Address",
        addressLine2: "",
        addressType: "HOME",
      };
    }

    try {
      billingAddress =
        typeof order.billingAddressSnapshot === "string"
          ? JSON.parse(order.billingAddressSnapshot)
          : (order.billingAddressSnapshot as CheckoutAddressDTO);
    } catch {
      billingAddress = shippingAddress;
    }

    const latestPayment = order.payments?.[0];
    const gwResponse = (latestPayment as any)?.gatewayResponse as Record<string, any> | null;

    const items: OrderItemDTO[] = (order.items || []).map((i) => ({
      id: i.id,
      orderId: i.orderId,
      variantId: i.variantId,
      productTitle: i.productTitle,
      variantTitle: i.variantTitle,
      sku: i.sku,
      hsnCode: i.hsnCode,
      unitPrice: Number(i.unitPrice),
      sellingPrice: Number(i.sellingPrice),
      quantity: i.quantity,
      taxRatePercent: Number(i.taxRatePercent),
      taxAmount: Number(i.taxAmount),
      totalPrice: Number(i.totalPrice),
      imageUrl: i.imageUrlSnapshot,
      attributes: (i.variantAttributesSnapshot as Record<string, string>) || {},
    }));

    return {
      id: order.id,
      orderNumber: order.orderNumber,
      idempotencyKey: order.idempotencyKey,
      userId: order.userId,
      customerName: order.customerName,
      customerEmail: order.customerEmail,
      customerPhone: order.customerPhone,
      status: order.status as OrderStatusType,
      subtotal: Number(order.subtotal),
      discountAmount: Number(order.discountAmount),
      taxAmount: Number(order.taxAmount),
      cgstAmount: Number(order.cgstAmount),
      sgstAmount: Number(order.sgstAmount),
      igstAmount: Number(order.igstAmount),
      shippingFee: Number(order.shippingFee),
      codFee: Number(order.codFee),
      giftFee: Number(order.giftFee || 0),
      totalAmount: Number(order.totalAmount),
      paymentMethod: order.paymentMethod as PaymentMethodType,
      paymentStatus: (latestPayment?.status || "PENDING") as OrderDTO["paymentStatus"],
      shippingAddressSnapshot: shippingAddress,
      billingAddressSnapshot: billingAddress,
      couponCode: order.couponCode,
      isGiftWrapped: order.isGiftWrapped,
      notes: order.notes,
      items,
      createdAt: order.createdAt instanceof Date ? order.createdAt.toISOString() : order.createdAt,
      updatedAt: order.updatedAt instanceof Date ? order.updatedAt.toISOString() : order.updatedAt,
      razorpayOrderId: razorpayOrderId || latestPayment?.razorpayOrderId || null,
      razorpayKeyId: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || "rzp_test_placeholderKeyId",
      upiQrDataUrl: gwResponse?.upiQrDataUrl || null,
      upiUri: gwResponse?.upiUri || null,
      intentLinks: gwResponse?.intentLinks || null,
      redirectUrl: gwResponse?.redirectUrl || null,
    };
  }

  /**
   * Resets in-memory store (for testing).
   */
  clearInMemory() {
    inMemoryOrders.clear();
  }
}

export const orderRepository = new OrderRepository();

