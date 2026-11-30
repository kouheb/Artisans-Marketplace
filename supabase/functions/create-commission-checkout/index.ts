import Stripe from "https://esm.sh/stripe@14.21.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

// Creates a Stripe Checkout Session for a commission deposit (status "quoted")
// or its balance + shipping (status "shipped"). Only the patron can pay.
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const token = (req.headers.get("Authorization") || "").replace("Bearer ", "");
    const { data: { user } } = await admin.auth.getUser(token);
    if (!user) return json({ error: "Please sign in" }, 401);

    const body = await req.json().catch(() => ({}));
    const id = typeof body.commission_id === "string" ? body.commission_id : "";
    const kind = body.kind === "balance" ? "balance" : body.kind === "deposit" ? "deposit" : "";
    if (!/^[0-9a-f-]{36}$/i.test(id) || !kind) return json({ error: "Invalid request" }, 400);

    const { data: c } = await admin.from("commissions").select("*").eq("id", id).maybeSingle();
    if (!c || c.patron_id !== user.id) return json({ error: "Commission not found" }, 404);
    if (kind === "deposit" && c.status !== "quoted") return json({ error: "This commission is not waiting for a deposit" }, 409);
    if (kind === "balance" && c.status !== "shipped") return json({ error: "The balance is due once the piece has shipped" }, 409);

    const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY") || "", { apiVersion: "2023-10-16" });
    const origin = req.headers.get("origin") || "http://localhost:8080";
    const isDeposit = kind === "deposit";
    const amount = isDeposit ? c.deposit_cents : c.balance_cents;

    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      customer_email: user.email,
      line_items: [{
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: amount,
          product_data: { name: isDeposit ? "Commission deposit" : "Commission balance" },
        },
      }],
      ...(isDeposit
        ? { shipping_address_collection: { allowed_countries: ["US","CA","GB","FR","DE","ES","IT","NL","BE","DZ","MA","TN","AU"] } }
        : { shipping_options: [{ shipping_rate_data: { display_name: "Insured shipping", type: "fixed_amount", fixed_amount: { amount: c.shipping_cents || 0, currency: "usd" } } }] }),
      metadata: { kind: isDeposit ? "commission_deposit" : "commission_balance", commission_id: c.id, patron_id: user.id },
      success_url: `${origin}/commissions?checkout=success`,
      cancel_url: `${origin}/commissions?checkout=cancelled`,
    });

    const col = isDeposit ? "deposit_session_id" : "balance_session_id";
    const { error } = await admin.from("commissions").update({ [col]: session.id }).eq("id", c.id);
    if (error) throw error;
    return json({ url: session.url });
  } catch (e) {
    console.error(e);
    return json({ error: (e as Error).message }, 500);
  }
});
