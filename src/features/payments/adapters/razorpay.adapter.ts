import {
  IPaymentProvider,
  PaymentProviderName,
  DomainPaymentMethod,
  CreatePaymentInput,
  PaymentCreationResult,
  CheckPaymentStatusInput,
  PaymentStatusResult,
  VerifyWebhookInput,
  WebhookVerificationResult,
  RefundPaymentInput,
  PaymentRefundResult,
} from "../types";
import { BadRequestError } from "@/lib/errors";

export class RazorpayAdapter implements IPaymentProvider {
  public readonly name: PaymentProviderName = "RAZORPAY";
  public readonly supportedMethods: readonly DomainPaymentMethod[] = ["RAZORPAY"];
  public readonly isEnabled = false;

  async createPayment(_input: CreatePaymentInput): Promise<PaymentCreationResult> {
    throw new BadRequestError("Razorpay integration is disabled");
  }
  async checkStatus(_input: CheckPaymentStatusInput): Promise<PaymentStatusResult> {
    throw new BadRequestError("Razorpay integration is disabled");
  }
  async verifyWebhook(_input: VerifyWebhookInput): Promise<WebhookVerificationResult> {
    throw new BadRequestError("Razorpay integration is disabled");
  }
  async refund(_input: RefundPaymentInput): Promise<PaymentRefundResult> {
    throw new BadRequestError("Razorpay integration is disabled");
  }
}
