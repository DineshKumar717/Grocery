import Order from "../models/order.model.js";
import Product from "../models/product.model.js";
import stripe from "stripe"
import User from "../models/user.model.js"

// Place order COD: /api/order/place
export const placeOrderCOD = async (req, res) => {
  try {
    const {userId, items, address } = req.body;
    if (!address || !items || items.length === 0) {
      return res
        .status(400)
        .json({ message: "Invalid order details", success: false });
    }
    // calculate amount using items;
    let amount = await items.reduce(async (acc, item) => {
      const product = await Product.findById(item.product);
      return (await acc) + product.offerPrice * item.quantity;
    }, 0);

    // Add tex charfe 2%
    amount += Math.floor(amount * 0.02);
    await Order.create({
      userId,
      items,
      address,
      amount,
      paymentType: "COD",
      isPaid: false,
    });
    res
      .status(201)
      .json({ message: "Order placed successfully", success: true });
  } catch (error) {
    res.status(500).json({ message: "Internal Server Error" });
  }
};

// Place order Stripe: /api/order/Stripe
export const placeOrderStripe = async (req, res) => {
  try {
    const {userId, items, address } = req.body;
    const {origin} = req.headers;

    if (!address || items.length === 0) {
      return res
        .status(400)
        .json({ message: "Invalid order details", success: false });
    }
    let productData = []
    // calculate amount using items;
    let amount = await items.reduce(async (acc, item) => {
      const product = await Product.findById(item.product);
      productData.push({
        name: product.name,
        price: product.offerPrice,
        quantity: item.quantity,
      })
      return (await acc) + product.offerPrice * item.quantity;
    }, 0);

    // Add tex charfe 2%
    amount += Math.floor(amount * 0.02);
    const order = await Order.create({
      userId,
      items,
      address,
      amount,
      paymentType: "online",
      isPaid: false,
    });

    // stripe gateway initialize
const stripeInstance = new stripe(process.env.STRIPE_SECRET_KEY);

// create line items for stripe

const line_items = productData.map((item)=>{
  return {
    price_data: {
      currency: "usd",
      product_data:{
        name: item.name,
      },
      unit_amount:Math.floor(item.price + item.price * 0.02) *100
    },
    quantity: item.quantity,
  }
})

// create session
const session = await stripeInstance.checkout.sessions.create({
  line_items,
  mode: "payment",
  success_url: `${origin}/loader?next=my-orders`,
  cancel_url: `${origin}/cart`,
  metadata: {
    orderId: order._id.toString(),
    userId,
  }
})
    res
      .status(201)
      .json({success: true, url: session.url });
  } catch (error) {
    res.status(500).json({ message: "Internal Server Error" });
  }
};

// stripe webHooks to verify payment Action : /stripe
export const stripeWebhooks = async (requestAnimationFrame, response)=>{
  // stripe gateway initialize
  const stripeInstance = new stripe(process.env.STRIPE_SECRET_KEY);

  const sig = request.headers["stripe=signature"];
  let event;

  try {
    event = stripeInstance.webhooks.constructEvent(
      request.body,
      sig,
      process.env.STRIPE_WEBHOOKS_SECRET
    )
  } catch(error) {
    response.status(400).send(`webhook error: ${error.message}`)
  }

  // Handle the event
  switch (event.type) {
    case "payment_intent.succeeded":{
      const paymentIntent = event.data.object;
      const paymentIntentId = paymentIntent.id;
     
      // getting session metadata
      const session = await stripeInstance.checkout.sessions.list({
        payment_intent: paymentIntentId,
      })
      const {orderId, userId } = session.data[0].metadata;
      // mark payment as paid
      await Order.findByIdAndUpdate(orderId, {isPaid: true})
      // clear user cart
      await User.findByIdAndUpdate(userId, {cartItems: {}});
      break;
    }
    case "payment_intent.succeeded":{
            const paymentIntent = event.data.object;
      const paymentIntentId = paymentIntent.id
     
      // getting session metadata
      const session = await stripeInstance.checkout.sessions.list({
        payment_intent: paymentIntentId,
      })
      const {orderId } = session.data[0].metadata;
      await Order.findByIdAndDelete(orderId);
      break;
  }
  default:
    console.log(`unhandled event type ${event.type}`)
    break;
    }
response.json({received:true})
    
}

// oredr details for individual user :/api/order/user
export const getUserOrders = async (req, res) => {
  try {
    const userId = req.user;
    const orders = await Order.find({
      userId,
      $or: [{ paymentType: "COD" }, { isPaid: true }],
    })
      .populate("items.product address")
      .sort({ createdAt: -1 });
    res.status(200).json({ success: true, orders });
  } catch (error) {
    res.status(500).json({ message: "Internal Server Error" });
  }
};

// get all orders for admin :/api/order/all
export const getAllOrders = async (req, res) => {
  try {
    const orders = await Order.find({
      $or: [{ paymentType: "COD" }, { isPaid: true }],
    })
      .populate("items.product address")
      .sort({ createdAt: -1 });
    res.status(200).json({ success: true, orders });
  } catch (error) {
    res.status(500).json({ message: "Internal Server Error" });
  }
};
