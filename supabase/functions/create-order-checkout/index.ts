import Stripe from "https://esm.sh/stripe@14.21.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const token = (req.headers.get("Authorization") || "").replace("Bearer ", "");
    const { data: { user } } = await admin.auth.getUser(token);
    if (!user) return json({ error: "Please sign in" }, 401);

    const body = await req.json().catch(() => ({}));
    const listingId = typeof body.listing_id === "string" ? body.listing_id : "";
    if (!/^[0-9a-f-]{36}$/i.test(listingId)) return json({ error: "Invalid listing" }, 400);

    const { data: listing } = await admin.from("marketplace_listings").select("*").eq("id", listingId).maybeSingle();
    if (!listing || listing.status !== "approved") return json({ error: "Listing not available" }, 404);
    if ((listing.quantity_available ?? 0) < 1) return json({ error: "This item is sold" }, 409);
    if (listing.seller_id === user.id) return json({ error: "You can't buy your own item" }, 400);

    const { data: s } = await admin.from("platform_settings").select("*").maybeSingle();
    const pf = Number(s?.platform_fee_percent ?? 15), imf = Number(s?.impact_fee_percent ?? 5);
    const shipping = Number(s?.flat_shipping_cents ?? 12000);
    const price = listing.price_cents;
    const platformFee = Math.round(price * pf / 100), impactFee = Math.round(price * imf / 100);

    const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY") || "", { apiVersion: "2023-10-16" });
    const origin = req.headers.get("origin") || "http://localhost:8080";
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      customer_email: user.email,
      line_items: [{
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: price,
          product_data: { name: listing.title, images: listing.primary_image_url ? [listing.primary_image_url] : undefined },
        },
      }],
      shipping_address_collection: { allowed_countries: ["US","CA","GB","FR","DE","ES","IT","NL","BE","DZ","MA","TN","AU"] },
      shipping_options: [{ shipping_rate_data: { display_name: "Flat shipping", type: "fixed_amount", fixed_amount: { amount: shipping, currency: "usd" } } }],
      metadata: { listing_id: listing.id, buyer_id: user.id },
      success_url: `${origin}/orders?checkout=success`,
      cancel_url: `${origin}/marketplace/product/${listing.id}?checkout=cancelled`,
    });

    const { error } = await admin.from("orders").insert({
      buyer_id: user.id, seller_id: listing.seller_id, listing_id: listing.id, listing_title: listing.title,
      amount_cents: price + shipping, shipping_cents: shipping, platform_fee_cents: platformFee,
      impact_fee_cents: impactFee, seller_net_cents: price - platformFee - impactFee,
      status: "pending", stripe_session_id: session.id,
    });
    if (error) throw error;
    return json({ url: session.url });
  } catch (e) {
    console.error(e);
    return json({ error: (e as Error).message }, 500);
  }
});
