// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST as placeOrder } from "@/app/api/v1/checkout/orders/route";
import { POST as verifyPayment } from "@/app/api/v1/checkout/orders/[id]/verify-payment/route";
import { POST as processWebhook } from "@/app/api/v1/checkout/webhook/akshpay/route";
import { checkoutService } from "@/services/checkout.service";
import { paymentService } from "@/features/payments/payment.service";
import { orderRepository } from "@/repositories/order.repository";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("Commerce release containment", () => {
  it.each(["development", "production"] as const)(
    "blocks deployed commerce endpoints and service-level mutations in %s",
    async (environment) => {
      vi.stubEnv("NODE_ENV", environment);
      const findOrder = vi.spyOn(orderRepository, "findById");
      const createOrder = vi.spyOn(orderRepository, "createOrderWithTransaction");
      const request = (path: string) =>
        new NextRequest(`http://localhost${path}`, {
          method: "POST",
          body: "not even parsed",
        });
      expect((await placeOrder(request("/api/v1/checkout/orders"))).status).toBe(503);
      expect((await verifyPayment(
        request("/api/v1/checkout/orders/test/verify-payment"),
        { params: Promise.resolve({ id: "test" }) }
      )).status).toBe(503);
      expect((await processWebhook(request("/api/v1/checkout/webhook/akshpay"))).status).toBe(503);

      await expect(checkoutService.verifyUpiPayment("test")).rejects.toMatchObject({ statusCode: 503 });
      await expect(checkoutService.verifyPayment("test", {})).rejects.toMatchObject({ statusCode: 503 });
      await expect(paymentService.confirmPayment("test", "test-only")).rejects.toMatchObject({ statusCode: 503 });
      await expect(paymentService.initiatePayment({
        orderId: "test", paymentMethod: "UPI", idempotencyKey: "test-only",
      })).rejects.toMatchObject({ statusCode: 503 });
      await expect(paymentService.processWebhook("AKSHPAY_PHONEPE", {
        headers: {}, payload: {}, rawBody: "{}",
      })).rejects.toMatchObject({ statusCode: 503 });
      expect(findOrder).not.toHaveBeenCalled();
      expect(createOrder).not.toHaveBeenCalled();
    }
  );
});
