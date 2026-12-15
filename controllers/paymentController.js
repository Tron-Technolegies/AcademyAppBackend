import { BadRequestError, NotFoundError, UnauthorizedError } from "../errors/customErrors.js";
import Payment from "../models/PaymentModel.js";
import Plan from "../models/SubscriptionPlanModel.js";
import User from "../models/UserModel.js";
import stripe from "../services/stripe.js";

const THIRTY_DAYS = 30 * 24 * 60 * 60 * 1000;

// Optional safety net: set MIN_SUBSCRIPTION_AMOUNT (in rupees) in .env so nobody can buy a
// subscription by sending amount=1 from the client.
const MIN_AMOUNT = Number(process.env.MIN_SUBSCRIPTION_AMOUNT || 0);

/**
 * Grants / extends the 30-day subscription for a successful payment.
 * Idempotent: the atomic `subscriptionApplied` flag guarantees it runs ONCE per payment
 * even if the app calls /payment-success AND Stripe sends the webhook (or the app retries).
 */
const activateSubscription = async (
  paymentId,
  { savePaymentMethod = false, paymentIntent } = {},
) => {
  const claimed = await Payment.findOneAndUpdate(
    { _id: paymentId, subscriptionApplied: { $ne: true } },
    { $set: { subscriptionApplied: true } },
    { new: true },
  );
  if (!claimed) return false; // already applied

  const user = await User.findById(claimed.user);
  if (!user) return false;

  const now = new Date();
  // renewing early? extend from the current end date instead of throwing away the remaining days
  const base =
    user.subscriptionType === "subscriber" && user.subscriptionEndDate > now
      ? user.subscriptionEndDate
      : now;
  const endDate = new Date(base.getTime() + THIRTY_DAYS);

  if (!user.transactions.some((t) => t.toString() === claimed._id.toString())) {
    user.transactions.push(claimed._id);
  }

  if (savePaymentMethod && paymentIntent?.payment_method) {
    const pmId =
      typeof paymentIntent.payment_method === "string"
        ? paymentIntent.payment_method
        : paymentIntent.payment_method.id;
    if (!user.paymentMethods.some((m) => m.paymentMethodId === pmId)) {
      const paymentMethod = await stripe.paymentMethods.retrieve(pmId);
      user.paymentMethods.push({
        paymentMethodId: paymentMethod.id,
        cardBrand: paymentMethod.card?.brand,
        cardLast4: paymentMethod.card?.last4,
        isDefault: user.paymentMethods.length === 0,
      });
    }
  }

  user.subscriptionType = "subscriber";
  user.subscriptionHistory.push({ subscriptionName: "Individual", startDate: now, endDate });
  user.subscriptionStartDate = now;
  user.subscriptionEndDate = endDate;
  await user.save();
  return true;
};

export const createPaymentIntent = async (req, res) => {
  const { amount, currency, paymentMethod, planId } = req.body;
  const user = await User.findById(req.user.userId);
  if (!user) throw new NotFoundError("No users found");

  // price: from the Plan when planId is sent (recommended), otherwise the amount from the client
  let finalAmount = Number(amount);
  if (planId) {
    const plan = await Plan.findById(planId);
    if (!plan) throw new NotFoundError("Plan not found");
    finalAmount = Number(plan.price);
  }
  if (!Number.isFinite(finalAmount) || finalAmount <= 0)
    throw new BadRequestError("Invalid amount");
  if (finalAmount < MIN_AMOUNT)
    throw new BadRequestError("Amount is below the minimum subscription price");

  if (!user.stripeCustomerId) {
    const customer = await stripe.customers.create({
      email: user.email,
      name: user.firstName,
      metadata: { userId: user._id.toString() },
    });
    user.stripeCustomerId = customer.id;
    await user.save();
  }

  // FIX: env values are strings, so `=== true` was never true and PayPal could never be enabled.
  const paymentMethods = ["card"];
  const paypalEnabled = process.env.STRIPE_PAYPAL_ENABLED === "true";
  if (paypalEnabled) paymentMethods.push("paypal");
  if (process.env.STRIPE_UPI_ENABLED === "true") paymentMethods.push("upi");

  const currencyCode = (currency || "inr").toLowerCase();

  const intentParams = {
    amount: Math.round(finalAmount * 100),
    currency: currencyCode,
    customer: user.stripeCustomerId,
    payment_method_types: paymentMethods,
    metadata: { userId: user._id.toString() },
  };
  // FIX: payment_method_options.paypal must only be sent when paypal is actually enabled
  if (paypalEnabled) {
    intentParams.payment_method_options = {
      paypal: { currency: currencyCode, capture_method: "manual" },
    };
  }

  const paymentIntent = await stripe.paymentIntents.create(intentParams);

  const payment = new Payment({
    user: user._id,
    amount: finalAmount,
    currency: currencyCode,
    status: "pending",
    stripePaymentIntentId: paymentIntent.id,
    paymentMethod,
  });
  await payment.save();

  res.status(200).json({
    client_secret: paymentIntent.client_secret, // (no longer written to the server logs)
    payment_id: payment._id,
  });
};

export const handlePaymentSuccess = async (req, res) => {
  const { paymentId, paymentIntentId, savePaymentMethod } = req.body;
  if (!paymentId || !paymentIntentId)
    throw new BadRequestError("paymentId and paymentIntentId are required");

  const payment = await Payment.findById(paymentId);
  if (!payment) throw new NotFoundError("No Payment data found");

  // SECURITY FIX: the payment must belong to the caller and match the Stripe intent.
  if (payment.user.toString() !== req.user.userId) throw new UnauthorizedError("Access Denied");
  if (payment.stripePaymentIntentId !== paymentIntentId)
    throw new BadRequestError("Payment mismatch");

  const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId);

  if (paymentIntent.metadata?.userId !== req.user.userId)
    throw new UnauthorizedError("Access Denied");

  if (paymentIntent.status === "succeeded") {
    if (paymentIntent.amount !== Math.round(payment.amount * 100)) {
      throw new BadRequestError("Paid amount does not match the order");
    }
    payment.status = "success";
  } else if (payment.status !== "success") {
    // don't downgrade a payment the webhook already marked as successful
    payment.status = [
      "processing",
      "requires_action",
      "requires_confirmation",
      "requires_payment_method",
    ].includes(paymentIntent.status)
      ? "pending"
      : "failed";
  }
  payment.stripeChargeId = paymentIntent.latest_charge || null;
  payment.paymentGatewayResponse = paymentIntent;
  await payment.save();

  if (payment.status === "success") {
    await activateSubscription(payment._id, { savePaymentMethod, paymentIntent });
  }

  res.status(200).json({ success: payment.status === "success", payment });
};

export const stripeWebHook = async (req, res) => {
  let event;
  try {
    event = stripe.webhooks.constructEvent(
      req.body,
      req.headers["stripe-signature"],
      process.env.STRIPE_WEBHOOK_SECRET,
    );
  } catch (err) {
    console.error("Webhook signature verification failed:", err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  // errors while PROCESSING used to be reported as "signature failed" (400). Now they return
  // 500 so Stripe retries the event instead of silently losing a paid subscription.
  try {
    switch (event.type) {
      case "payment_intent.succeeded":
        await handleSuccessfulPayment(event.data.object);
        break;
      case "payment_intent.payment_failed":
        await handleFailedPayment(event.data.object);
        break;
      default:
        console.log(`Unhandled event type ${event.type}`);
    }
    res.json({ received: true });
  } catch (err) {
    console.error("Webhook processing failed:", err);
    res.status(500).send("Webhook handler failed");
  }
};

async function handleSuccessfulPayment(paymentIntent) {
  const payment = await Payment.findOne({ stripePaymentIntentId: paymentIntent.id });
  if (!payment) return;

  payment.status = "success";
  payment.stripeChargeId = paymentIntent.latest_charge || null;
  payment.paymentGatewayResponse = paymentIntent;

  // old code compared the whole paymentMethod OBJECT to the string "paypal" (never true)
  // and read `paymentIntent.charges`, which no longer exists in the Stripe API.
  if (paymentIntent.payment_method) {
    const pmId =
      typeof paymentIntent.payment_method === "string"
        ? paymentIntent.payment_method
        : paymentIntent.payment_method.id;
    const paymentMethod = await stripe.paymentMethods.retrieve(pmId);
    if (paymentMethod.type === "paypal") {
      payment.paypalDetails = {
        email: paymentMethod.paypal?.payer_email,
        payerId: paymentMethod.paypal?.payer_id,
        transactionId: paymentIntent.latest_charge,
      };
    }
  }
  await payment.save();

  // the app may be closed after paying -> the webhook must also grant the subscription
  await activateSubscription(payment._id, { paymentIntent });
}

async function handleFailedPayment(paymentIntent) {
  const payment = await Payment.findOne({ stripePaymentIntentId: paymentIntent.id });
  if (payment && payment.status !== "success") {
    payment.status = "failed";
    payment.paymentGatewayResponse = paymentIntent;
    await payment.save();
  }
}
