import mongoose, { model, Schema } from "mongoose";

const paymentSchema = new Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    amount: {
      type: Number,
      required: true,
    },
    currency: {
      type: String,
      default: "INR",
    },
    status: {
      type: String,
      enum: ["pending", "success", "failed", "refunded"],
      default: "pending",
    },
    paymentMethod: String,
    stripePaymentIntentId: { type: String, index: true },
    subscriptionApplied: { type: Boolean, default: false },
    stripeChargeId: String,
    paymentGatewayResponse: Object,
    description: String,
    metadata: Object,
    paypalDetails: Object,
  },
  { timestamps: true },
);

const Payment = model("Payment", paymentSchema);

export default Payment;
