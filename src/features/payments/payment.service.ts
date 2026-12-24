import { prisma } from "@/lib/prisma";
import {
  PaymentMethod,
  PaymentStatus,
  WebhookProcessStatus,
  Prisma,
} from "@prisma/client";
import { paymentProviderRegistry } from "./payment-provider.registry";
import {
  DomainPaymentMethod,
  DomainPaymentStatus,
  PaymentCreationResult,
  PaymentProviderName,
  VerifyWebhookInput,
  WebhookVerificationResult,
} from "./types";
import { orderRepository } from "@/repositories/order.repository";
import { rupeesToPaise } from "akshpay";
import { BadRequestError, NotFoundError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { assertCommerceTestOnly } from "@/lib/commerce-containment";
import { OrderDTO } from "@/types/checkout";

export interface InitiatePaymentParams {
  orderId: string;
  paymentMethod: DomainPaymentMethod;
  idempotencyKey: string;
  returnUrl?: string;
  callbackUrl?: string;
  upiOptions?: {
    generateQR?: boolean;
    vpa?: string;
    merchantName?: string;
  };
}

export interface StoredPaymentRecord {
  id: string;
  orderId: string;
  attemptNumber: number;
  amount: number;
  amountInPaise: number;
  currency: string;
  method: DomainPaymentMethod;
  status: "PENDING" | "INITIATED" | "AUTHORIZED" | "CAPTURED" | "FAILED" | "REFUNDED";
  provider: PaymentProviderName;
  providerTransactionId?: string | null;
  providerReferenceId?: string | null;
  idempotencyKey?: string | null;
  gatewayResponse?: Record<string, unknown> | null;
  errorCode?: string | null;
  errorDescription?: string | null;
  verifiedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface StoredWebhookEvent {
  id: string;
  provider: string;
  eventId: string;
  eventType: string;
  status: "PENDING" | "PROCESSING" | "PROCESSED" | "FAILED" | "IGNORED";
  payload?: Record<string, unknown> | null;
  errorMessage?: string | null;
  receivedAt: Date;
  processedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

// Test-only memory stores. Deployed environments require durable persistence.
const inMemoryPayments = new Map<string, StoredPaymentRecord>();
const inMemoryWebhooks = new Map<string, StoredWebhookEvent>();
const testCapturedTransactions = new Map<string, string>();

export class PaymentService {
  /**
   * Initiates payment for an order via the configured provider adapter.
   * Guarantees idempotency to prevent duplicate payment attempts.
   */
  async initiatePayment(params: InitiatePaymentParams): Promise<PaymentCreationResult> {
    assertCommerceTestOnly();
    const { orderId, paymentMethod, idempotencyKey, returnUrl, callbackUrl, upiOptions } = params;

    // 1. Fetch order
    const order = await orderRepository.findById(orderId);
    if (!order) {
      throw new NotFoundError(`Order with ID '${orderId}' not found`);
    }

    if (order.status !== "PENDING_PAYMENT" || order.paymentMethod !== paymentMethod) {
      throw new BadRequestError(`Order '${order.orderNumber}' has already been paid`);
    }

    // 2. Prevent duplicate payment records via idempotency check
    const existingPayment = await this.findPaymentByIdempotencyKey(idempotencyKey);
    if (existingPayment) {
      if (existingPayment.orderId !== order.id || existingPayment.method !== paymentMethod || existingPayment.amountInPaise !== rupeesToPaise(order.totalAmount) || existingPayment.currency !== "INR") throw new BadRequestError("Payment idempotency mismatch");
      logger.info(`Idempotent payment replay detected for key: ${idempotencyKey}`);
      return {
        success: true,
        provider: existingPayment.provider,
        providerReferenceId: existingPayment.providerReferenceId || order.orderNumber,
        providerTransactionId: existingPayment.providerTransactionId || undefined,
        amountInPaise: existingPayment.amountInPaise,
        currency: existingPayment.currency,
        status: existingPayment.status,
        rawResponse: existingPayment.gatewayResponse || undefined,
      };
    }

    // 3. Resolve provider adapter
    const provider = paymentProviderRegistry.getProviderForMethod(paymentMethod);
    const amountInPaise = rupeesToPaise(order.totalAmount);

    // 4. Call provider adapter
    const creationResult = await provider.createPayment({
      orderId: order.id,
      orderNumber: order.orderNumber,
      amountInRupees: order.totalAmount,
      amountInPaise,
      currency: "INR",
      customer: {
        name: order.customerName,
        email: order.customerEmail,
        phone: order.customerPhone,
      },
      returnUrl,
      callbackUrl,
      idempotencyKey,
      upiOptions,
    });

    if (!creationResult.success || creationResult.provider !== provider.name || creationResult.amountInPaise !== amountInPaise || creationResult.currency !== "INR") {
      throw new BadRequestError("Provider payment creation failed");
    }

    // 5. Persist payment record using database transaction
    await this.persistPaymentRecord({
      orderId: order.id,
      amount: order.totalAmount,
      amountInPaise,
      currency: "INR",
      method: paymentMethod,
      status: creationResult.status,
      provider: creationResult.provider,
      providerReferenceId: creationResult.providerReferenceId,
      providerTransactionId: creationResult.providerTransactionId || null,
      idempotencyKey,
      gatewayResponse: this.sanitizeGatewayResponse(creationResult.rawResponse),
    });

    return creationResult;
  }

  /**
   * Verifies and confirms an order payment, preventing duplicate order confirmation.
   */
  async confirmPayment(
    orderId: string,
    providerTransactionId?: string,
    providerName?: PaymentProviderName
  ): Promise<OrderDTO> {
    assertCommerceTestOnly();
    const order = await orderRepository.findById(orderId);
    if (!order) {
      throw new NotFoundError(`Order with ID '${orderId}' not found`);
    }

    if (order.paymentMethod !== "UPI" || !["PENDING_PAYMENT", "PROCESSING", "PAID"].includes(order.status)) {
      throw new BadRequestError("Order cannot be confirmed by UPI");
    }

    const provider = paymentProviderRegistry.getProviderForMethod(order.paymentMethod);
    if (providerName && providerName !== provider.name) throw new BadRequestError("Payment provider mismatch");
    const expectedAmount = rupeesToPaise(order.totalAmount);
    if (!Number.isSafeInteger(expectedAmount) || expectedAmount <= 0) throw new BadRequestError("Invalid order amount");
    // A client-supplied transaction identifier is only a hint, never proof.
    const proof = await provider.checkStatus({
      orderId: order.id,
      providerReferenceId: order.orderNumber,
      expectedAmountInPaise: expectedAmount,
    });
    if (proof.status !== "CAPTURED" || proof.currency !== "INR" ||
        proof.amountInPaise !== expectedAmount || proof.providerReferenceId !== order.orderNumber ||
        !proof.providerTransactionId || (providerTransactionId && providerTransactionId !== proof.providerTransactionId)) {
      throw new BadRequestError("Payment could not be verified against this order");
    }

    return this.recordPaymentSuccessInTransaction(order, proof.providerTransactionId, provider.name);
  }

  /**
   * Processes incoming payment provider webhook with deduplication and idempotency.
   */
  async processWebhook(
    providerName: PaymentProviderName,
    input: VerifyWebhookInput
  ): Promise<WebhookVerificationResult> {
    assertCommerceTestOnly();
    const provider = paymentProviderRegistry.getProvider(providerName);

    // 1. Verify webhook cryptographically using the provider adapter
    const verification = await provider.verifyWebhook(input);
    if (!verification.isValid) {
      throw new BadRequestError(verification.safeError || "Invalid webhook signature");
    }

    // 2. Check for duplicate webhook events (idempotency)
    const existingEvent = await this.findWebhookEvent(provider.name, verification.eventId);
    if (existingEvent && existingEvent.status === "PROCESSED") {
      logger.info(`Duplicate webhook event ignored (already processed): ${verification.eventId}`);
      return verification;
    }

    // 3. Record pending webhook event
    const webhookEvent = await this.persistWebhookEvent({
      provider: provider.name,
      eventId: verification.eventId,
      eventType: verification.eventType,
      status: "PROCESSING",
      payload: { orderId: verification.orderId, status: verification.status, amountInPaise: verification.amountInPaise },
    });

    // 4. Update order & payment inside transaction
    try {
      if (!verification.orderId || !verification.providerTransactionId) throw new BadRequestError("Missing payment event identifiers");
      const order = await orderRepository.findByOrderNumber(verification.orderId);
      if (!order || order.paymentMethod !== "UPI" ||
          paymentProviderRegistry.getProviderForMethod(order.paymentMethod).name !== provider.name ||
          verification.amountInPaise !== rupeesToPaise(order.totalAmount)) {
        throw new BadRequestError("Payment event does not match an order");
      }
      if (verification.status === "CAPTURED") {
        await this.confirmPayment(order.id, verification.providerTransactionId, provider.name);
      }
      // Non-capture events do not change order/payment status. Reconciliation is required.
      // Mark webhook as processed
      await this.updateWebhookEventStatus(webhookEvent.id, "PROCESSED");
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : "Processing failed";
      await this.updateWebhookEventStatus(webhookEvent.id, "FAILED", errorMsg);
      throw err;
    }

    return verification;
  }

  // ── Database & Memory Helpers ───────────────────────────────────────────

  private async persistPaymentRecord(params: {
    orderId: string;
    amount: number;
    amountInPaise: number;
    currency: string;
    method: DomainPaymentMethod;
    status: DomainPaymentStatus;
    provider: PaymentProviderName;
    providerReferenceId?: string | null;
    providerTransactionId?: string | null;
    idempotencyKey?: string | null;
    gatewayResponse?: Record<string, unknown> | null;
  }): Promise<StoredPaymentRecord> {
    const paymentId = `pay_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

    if (process.env.NODE_ENV === "test") {
      const record: StoredPaymentRecord = {
        id: paymentId,
        orderId: params.orderId,
        attemptNumber: 1,
        amount: params.amount,
        amountInPaise: params.amountInPaise,
        currency: params.currency,
        method: params.method,
        status: params.status,
        provider: params.provider,
        providerReferenceId: params.providerReferenceId || null,
        providerTransactionId: params.providerTransactionId || null,
        idempotencyKey: params.idempotencyKey || null,
        gatewayResponse: params.gatewayResponse || null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      inMemoryPayments.set(params.idempotencyKey || paymentId, record);
      return record;
    }

    try {
      const created = await prisma.payment.create({
        data: {
          id: paymentId,
          orderId: params.orderId,
          attemptNumber: 1,
          amount: params.amount,
          amountInPaise: params.amountInPaise,
          currency: params.currency,
          method: params.method as PaymentMethod,
          status: params.status as PaymentStatus,
          provider: params.provider,
          providerReferenceId: params.providerReferenceId || null,
          providerTransactionId: params.providerTransactionId || null,
          idempotencyKey: params.idempotencyKey || null,
          gatewayResponse: params.gatewayResponse
            ? (params.gatewayResponse as Prisma.InputJsonValue)
            : undefined,
        },
      });

      return {
        ...created,
        amount: Number(created.amount),
        amountInPaise: created.amountInPaise || params.amountInPaise,
        method: created.method as DomainPaymentMethod,
        status: created.status as DomainPaymentStatus,
        provider: (created.provider as PaymentProviderName) || params.provider,
        gatewayResponse: created.gatewayResponse as Record<string, unknown> | null,
      };
    } catch (dbErr) {
      throw dbErr;
    }
  }

  private async findPaymentByIdempotencyKey(key: string): Promise<StoredPaymentRecord | null> {
    const mem = inMemoryPayments.get(key);
    if (process.env.NODE_ENV === "test") return mem ? { ...mem } : null;

    try {
      const found = await prisma.payment.findUnique({
        where: { idempotencyKey: key },
      });
      if (!found) return null;

      return {
        ...found,
        amount: Number(found.amount),
        amountInPaise: found.amountInPaise || 0,
        method: found.method as DomainPaymentMethod,
        status: found.status as DomainPaymentStatus,
        provider: (found.provider as PaymentProviderName) || "RAZORPAY",
        gatewayResponse: found.gatewayResponse as Record<string, unknown> | null,
      };
    } catch (err) {
      throw err;
    }
  }

  private async recordPaymentSuccessInTransaction(
    order: OrderDTO,
    providerTransactionId: string,
    provider: PaymentProviderName
  ): Promise<OrderDTO> {
    if (process.env.NODE_ENV === "test") {
      const previous = testCapturedTransactions.get(providerTransactionId);
      if (previous && previous !== order.id) throw new BadRequestError("Transaction already used");
      if (order.paymentStatus === "CAPTURED" && previous !== order.id) throw new BadRequestError("Captured payment mismatch");
      const updated = await orderRepository.updatePaymentSuccess(order.id, providerTransactionId, "verified");
      if (!updated) throw new Error("Failed to update order");
      testCapturedTransactions.set(providerTransactionId, order.id);
      return updated;
    }

    await prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findFirst({
        where: { orderId: order.id, provider, providerReferenceId: order.orderNumber, method: "UPI",
          amountInPaise: rupeesToPaise(order.totalAmount), currency: "INR" },
        orderBy: { createdAt: "desc" },
      });
      if (!payment) throw new BadRequestError("No matching persisted payment attempt");
      if (payment.status === "CAPTURED" && payment.providerTransactionId === providerTransactionId &&
          (order.status === "PROCESSING" || order.status === "PAID")) return;
      const claimed = await tx.order.updateMany({
        where: { id: order.id, status: "PENDING_PAYMENT", paymentMethod: "UPI" },
        data: { status: "PROCESSING" },
      });
      if (claimed.count !== 1) throw new BadRequestError("Order is not awaiting payment");
      const captured = await tx.payment.updateMany({
        where: { id: payment.id, status: { in: ["PENDING", "INITIATED", "AUTHORIZED"] } },
        data: { status: "CAPTURED", providerTransactionId, verifiedAt: new Date() },
      });
      if (captured.count !== 1) throw new BadRequestError("Payment attempt is no longer pending");
    });
    const updated = await orderRepository.findById(order.id);
    if (!updated) throw new Error("Order not found after confirmation");
    return updated;
  }

  private async persistWebhookEvent(params: {
    provider: string;
    eventId: string;
    eventType: string;
    status: "PENDING" | "PROCESSING" | "PROCESSED" | "FAILED" | "IGNORED";
    payload?: Record<string, unknown> | null;
    errorMessage?: string | null;
  }): Promise<StoredWebhookEvent> {
    const id = `wh_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const record: StoredWebhookEvent = {
      id,
      ...params,
      receivedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    if (process.env.NODE_ENV === "test") {
      inMemoryWebhooks.set(`${params.provider}:${params.eventId}`, record);
      return record;
    }

    try {
      const created = await prisma.webhookEvent.create({
        data: {
          id,
          provider: params.provider,
          eventId: params.eventId,
          eventType: params.eventType,
          status: params.status as WebhookProcessStatus,
          payload: params.payload
            ? (params.payload as Prisma.InputJsonValue)
            : undefined,
          errorMessage: params.errorMessage || null,
        },
      });

      return {
        ...created,
        status: created.status as StoredWebhookEvent["status"],
        payload: created.payload as Record<string, unknown> | null,
      };
    } catch (err) {
      throw err;
    }
  }

  private async findWebhookEvent(provider: string, eventId: string): Promise<StoredWebhookEvent | null> {
    const mem = inMemoryWebhooks.get(`${provider}:${eventId}`);
    if (process.env.NODE_ENV === "test") return mem ? { ...mem } : null;

    try {
      const found = await prisma.webhookEvent.findUnique({
        where: { eventId },
      });
      if (!found || found.provider !== provider) return null;

      return {
        ...found,
        status: found.status as StoredWebhookEvent["status"],
        payload: found.payload as Record<string, unknown> | null,
      };
    } catch (err) {
      throw err;
    }
  }

  private async updateWebhookEventStatus(
    id: string,
    status: "PROCESSED" | "FAILED",
    errorMessage?: string
  ): Promise<void> {
    for (const record of inMemoryWebhooks.values()) {
      if (record.id === id) {
        record.status = status;
        if (errorMessage) record.errorMessage = errorMessage;
        if (status === "PROCESSED") record.processedAt = new Date();
      }
    }

    if (process.env.NODE_ENV === "test") return;

    try {
      await prisma.webhookEvent.update({
        where: { id },
        data: {
          status: status as WebhookProcessStatus,
          errorMessage: errorMessage || null,
          processedAt: status === "PROCESSED" ? new Date() : undefined,
        },
      });
    } catch (err) {
      throw err;
    }
  }

  /**
   * Strips out authorization headers, merchant secrets, cookies, or internal tokens.
   */
  private sanitizeGatewayResponse(raw?: Record<string, unknown>): Record<string, unknown> | null {
    if (!raw || typeof raw !== "object") return null;

    const copy = { ...raw };
    const sensitiveKeys = [
      "authorization",
      "cookie",
      "secret",
      "saltKey",
      "merchantKey",
      "password",
      "keySecret",
      "token",
    ];

    for (const key of Object.keys(copy)) {
      if (sensitiveKeys.some((s) => key.toLowerCase().includes(s))) {
        delete copy[key];
      }
    }

    return copy;
  }
}

export const paymentService = new PaymentService();
