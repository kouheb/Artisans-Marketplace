import Stripe from "https://esm.sh/stripe@14.21.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

Deno.serve(async (req) => {
  const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY") || "", { apiVersion: "2023-10-16" });
  const sig = req.headers.get("stripe-signature");
  const raw = await req.text();
  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(raw, sig!, Deno.env.get("STRIPE_WEBHOOK_SECRET")!);
  } catch (e) {
    console.error("Bad signature", e);
    return new Response("Invalid signature", { status: 400 });
  }
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

  if (event.type === "checkout.session.completed") {
    const s = event.data.object as Stripe.Checkout.Session;
    const kind = s.metadata?.kind;
    if (s.payment_status === "paid" && kind === "commission_deposit") {
      const ship = s.shipping_details;
      const { error } = await admin.rpc("mark_commission_deposit_paid", {
        _session_id: s.id,
        _shipping_name: ship?.name ?? null,
        _shipping_address: ship?.address ?? null,
      });
      if (error) { console.error(error); return new Response("DB error", { status: 500 }); }
    } else if (s.payment_status === "paid" && kind === "commission_balance") {
      const { error } = await admin.rpc("mark_commission_balance_paid", { _session_id: s.id });
      if (error) { console.error(error); return new Response("DB error", { status: 500 }); }
    } else if (s.payment_status === "paid") {
      const ship = s.shipping_details;
      const { error } = await admin.rpc("mark_order_paid", {
        _session_id: s.id,
        _shipping_name: ship?.name ?? null,
        _shipping_address: ship?.address ?? null,
      });
      if (error) { console.error(error); return new Response("DB error", { status: 500 }); }
    }
  } else if (event.type === "checkout.session.expired") {
    const s = event.data.object as Stripe.Checkout.Session;
    await admin.from("orders").update({ status: "cancelled", cancelled_at: new Date().toISOString() })
      .eq("stripe_session_id", s.id).eq("status", "pending");
  }
  return new Response(JSON.stringify({ received: true }), { headers: { "Content-Type": "application/json" } });
});
