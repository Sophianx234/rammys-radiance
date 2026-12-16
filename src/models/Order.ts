import mongoose, { Schema, Document, Model } from "mongoose";

export type OrderStatus =
  | "processing"
  | "in_transit"
  | "arrived"
  | "delivered"
  | "cancelled";

export interface IOrderItem {
  image:string,
  product: mongoose.Types.ObjectId;
  quantity: number;
  price: number;
}

export interface IOrder extends Document {
  user?: mongoose.Types.ObjectId;  
  items: IOrderItem[];
  totalAmount: number;

  // Paystack
  paymentStatus: "pending" | "paid" | "failed";
  paymentReference: string;

  // From your formData
  customer: {
    name: string;
    email: string;
    phone: string;
  };

  // Ghana address format
  deliveryAddress: {
    address: string;   // street
    city: string;
    region: string;    // Shadcn select
    zone?: string;
    lat?: number;
    lng?: number;
  };
  deliveryFee?: number;

  orderStatus: OrderStatus;

  createdAt: Date;
  updatedAt: Date;
}

const orderSchema = new Schema<IOrder>(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: false, // allow guest checkout
    },

    items: [
      {
        product: { type: Schema.Types.ObjectId, ref: "Product", required: true },
        quantity: { type: Number, required: true },
        price: { type: Number, required: true },
      },
    ],

    totalAmount: { type: Number, required: true },

    // Payment
    paymentStatus: {
      type: String,
      enum: ["pending", "paid", "failed"],
      default: "pending",
    },

    paymentReference: { type: String, required: true, unique: true },

    // Customer info matching your formData
    customer: {
      name: { type: String, required: true },
      email: { type: String, required: true },
      phone: { type: String, required: true },
    },

    // Ghana structure
    deliveryAddress: {
      address: { type: String, required: true }, // street
      city: { type: String, required: true },
      region: { type: String, required: true },
      zone: { type: String },
      lat: { type: Number },
      lng: { type: Number },
    },
    deliveryFee: { type: Number, default: 0 },

    orderStatus: {
      type: String,
      enum: [
        "processing",
        "in_transit",
        "arrived",
        "delivered",
        "cancelled",
      ],
      default: "processing",
    },
  },
  { timestamps: true }
);

export const Order: Model<IOrder> =
  mongoose.models.Order || mongoose.model<IOrder>("Order", orderSchema);
