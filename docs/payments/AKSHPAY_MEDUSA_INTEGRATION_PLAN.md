# AkshPay Medusa v2 Payment Provider Integration Specification

**Document Version:** 1.0.0  
**Package:** `packages/medusa-payment-akshpay`  
**Underlying SDK:** `packages/akshpay` (UPIPay SDK)  
**Supported Payment Modes:** PhonePe Business UPI & Paytm Business UPI (Zero-Commission Direct Settlement)

---

## 1. Architectural Strategy

In Medusa v2, payment providers are implemented by extending the `@medusajs/framework/utils` `AbstractPaymentProvider` base class (or registering a custom payment provider module).

Rather than rewriting or duplicating payment logic, the local workspace package `packages/akshpay` is imported directly into `packages/medusa-payment-akshpay`. This guarantees:
1. Complete reuse of tested cryptographic algorithms (SHA-256 HMAC, timing-safe checksum verification).
2. NPCI-compliant dynamic QR generation (`upi://pay?pa=...&pn=...&am=...&tr=...`).
3. Mobile deep-link generation for 1-click app checkout (PhonePe, Google Pay, Paytm, BHIM).
4. Strict server-only execution protection (`UPIPay` browser guard).

---

## 2. Medusa v2 Provider Interface Mapping

The AkshPay module registers two provider identifiers in Medusa:
* `pp_akshpay_phonepe` (Primary PhonePe UPI provider)
* `pp_akshpay_paytm` (Alternative Paytm UPI provider)

```mermaid
flowchart LR
    Cart["Medusa Cart / PaymentCollection"] --> Provider["PhonePePaymentService (extends AbstractPaymentProvider)"]
    Provider --> SDK["UPIPay Client (packages/akshpay)"]
    SDK --> QR["generateUPIQR / buildIntentLinks"]
    SDK --> API["PhonePe / Paytm Merchant APIs"]
    SDK --> Webhook["verifyWebhook (SHA256 Checksum)"]
```

### Method Implementations

#### 1. `initiatePayment(input)`
* **Purpose**: Called by Medusa when a customer initiates payment during checkout.
* **AkshPay Mapping**:
  * Extracts order ID, customer details, and amount in paise (`input.amount`).
  * Invokes `client.createPayment({ orderId, amountInPaise, customer, returnUrl, callbackUrl })`.
  * If merchant credentials or hosted checkout are active, returns hosted checkout URL.
  * Concurrently generates a dynamic NPCI UPI QR code (`generateUPIQR`) and mobile intent links (`buildIntentLinks`).
* **Return Value**:
  ```ts
  return {
    id: input.session_id,
    data: {
      provider: "phonepe",
      transactionReference: txnRef,
      amountInPaise: input.amount,
      qrDataUrl: qrResult.qrDataUrl,
      upiUri: qrResult.upiUri,
      intentLinks: qrResult.intentLinks,
      status: "INITIATED",
    },
  };
  ```

#### 2. `authorizePayment(paymentSessionData)`
* **Purpose**: Authorizes the payment session.
* **AkshPay Mapping**:
  * Queries `client.checkPaymentStatus({ providerReferenceId, providerTransactionId })`.
  * If the status is `COMPLETED` or `SUCCESS`, returns `{ status: "authorized", data: paymentSessionData }`.
  * If pending, returns `{ status: "pending", data: paymentSessionData }`.
  * If failed, returns `{ status: "error", error: "Payment failed or cancelled" }`.

#### 3. `capturePayment(paymentData)`
* **Purpose**: Captures authorized funds.
* **AkshPay Mapping**:
  * In Indian UPI transactions, authorization and capture are simultaneous.
  * Marks the payment as captured immediately and records the bank UTR (Unique Transaction Reference).
* **Return Value**: `{ status: "captured", data: paymentData }`.

#### 4. `refundPayment(input)`
* **Purpose**: Initiates a merchant-initiated refund from Medusa Admin.
* **AkshPay Mapping**:
  * Invokes `client.createRefund({ originalTransactionId, refundAmountInPaise, refundId, reason })`.
  * PhonePe / Paytm processes the reversal directly to the customer's source VPA/bank account.
* **Return Value**: `{ status: "refunded", data: refundResponse }`.

#### 5. `retrievePayment(paymentData)`
* **Purpose**: Refreshes payment status on demand.
* **AkshPay Mapping**: Invokes `client.checkPaymentStatus`.

#### 6. `getWebhookActionAndData(payload, headers)`
* **Purpose**: Processes asynchronous server-to-server notifications from PhonePe / Paytm.
* **AkshPay Mapping**:
  * Validates the SHA-256 checksum signature using `client.verifyWebhook(payload, headers, expectedAmount)`.
  * Protects against underpayment or payload tampering.
* **Return Value**:
  * If successful: `{ action: "captured", data: { ... } }`.
  * If signature invalid: `{ action: "not_supported", data: {} }` (Medusa ignores or logs failure).

---

## 3. Storefront UI Integration

The existing luxury UI component [`src/app/checkout/payment/page.tsx`](file:///d:/Projects/TiniWish/src/app/checkout/payment/page.tsx) is retained and mapped to Medusa's payment session data:

1. **Dynamic NPCI QR Display**:
   - Renders the QR code directly from `paymentSession.data.qrDataUrl`.
   - Displays a 10-minute expiry countdown timer.
2. **1-Click Mobile UPI App Intents**:
   - On mobile devices, displays direct app buttons:
     - Google Pay (`intentLinks.gpay`)
     - PhonePe (`intentLinks.phonepe`)
     - Paytm (`intentLinks.paytm`)
     - BHIM (`intentLinks.bhim`)
3. **Live Auto-Polling**:
   - Polls `medusa.carts.retrieve(cartId)` every 3 seconds to detect when the webhook transitions the session to `captured`.
   - On capture, automatically redirects the customer to `/checkout/success?order_id=...`.

---

## 4. Security & Limitations

1. **Currency Restriction**: Strictly limited to Indian Rupee (`INR`). If an order uses an unsupported currency, the provider throws `InvalidCurrencyError`.
2. **Server-Side Only**: `UPIPay` client constructor guards against accidental frontend execution. All operations run strictly on the Medusa Node.js backend.
3. **Raw Body Requirement for Webhooks**: The Medusa webhook route (`/hooks/payment/akshpay`) must receive the unparsed raw HTTP request buffer to verify SHA-256 HMAC signatures reliably without body-parser alterations.
4. **Credential Isolation**: Merchant ID, Salt Key, and Salt Index are configured via Medusa backend environment variables and are never transmitted to the browser.
