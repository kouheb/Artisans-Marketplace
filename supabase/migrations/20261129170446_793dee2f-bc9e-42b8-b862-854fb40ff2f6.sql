ALTER TABLE public.marketplace_listings
  ADD COLUMN IF NOT EXISTS making_story text,
  ADD COLUMN IF NOT EXISTS hours_of_work integer,
  ADD COLUMN IF NOT EXISTS materials text,
  ADD COLUMN IF NOT EXISTS dimensions text,
  ADD COLUMN IF NOT EXISTS origin_region text,
  ADD COLUMN IF NOT EXISTS craft text,
  ADD COLUMN IF NOT EXISTS quantity_available integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS is_edition boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.validate_listing_craft() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.craft IS NOT NULL AND NEW.craft NOT IN ('Embroidery','Weaving','Jewelry & Silver','Pottery','Leather','Woodwork','Basketry','Other') THEN
    RAISE EXCEPTION 'Invalid craft';
  END IF;
  IF NEW.quantity_available < 0 THEN RAISE EXCEPTION 'quantity_available cannot be negative'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_validate_listing_craft ON public.marketplace_listings;
CREATE TRIGGER trg_validate_listing_craft BEFORE INSERT OR UPDATE ON public.marketplace_listings
FOR EACH ROW EXECUTE FUNCTION public.validate_listing_craft();

-- Platform settings (single row)
CREATE TABLE public.platform_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  platform_fee_percent numeric NOT NULL DEFAULT 15,
  impact_fee_percent numeric NOT NULL DEFAULT 5,
  flat_shipping_cents integer NOT NULL DEFAULT 12000,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.platform_settings TO anon, authenticated;
GRANT UPDATE ON public.platform_settings TO authenticated;
GRANT ALL ON public.platform_settings TO service_role;
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can read platform settings" ON public.platform_settings FOR SELECT USING (true);
CREATE POLICY "Admins can update platform settings" ON public.platform_settings FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
INSERT INTO public.platform_settings (id) VALUES (true) ON CONFLICT DO NOTHING;
CREATE TRIGGER update_platform_settings_updated_at BEFORE UPDATE ON public.platform_settings
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Orders
CREATE TABLE public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_id uuid NOT NULL,
  seller_id uuid NOT NULL,
  listing_id uuid NOT NULL REFERENCES public.marketplace_listings(id) ON DELETE RESTRICT,
  listing_title text,
  amount_cents integer NOT NULL,
  shipping_cents integer NOT NULL DEFAULT 0,
  platform_fee_cents integer NOT NULL DEFAULT 0,
  impact_fee_cents integer NOT NULL DEFAULT 0,
  seller_net_cents integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending',
  shipping_name text,
  shipping_address jsonb,
  tracking_number text,
  stripe_session_id text UNIQUE,
  paid_at timestamptz,
  shipped_at timestamptz,
  delivered_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_orders_buyer ON public.orders(buyer_id, created_at DESC);
CREATE INDEX idx_orders_seller ON public.orders(seller_id, created_at DESC);
GRANT SELECT ON public.orders TO authenticated;
GRANT ALL ON public.orders TO service_role;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Buyers, sellers and admins can view orders" ON public.orders FOR SELECT TO authenticated
  USING (auth.uid() = buyer_id OR auth.uid() = seller_id OR public.has_role(auth.uid(),'admin'));

CREATE OR REPLACE FUNCTION public.validate_order_status() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.status NOT IN ('pending','paid','shipped','delivered','cancelled') THEN RAISE EXCEPTION 'Invalid order status'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_validate_order_status BEFORE INSERT OR UPDATE ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.validate_order_status();
CREATE TRIGGER update_orders_updated_at BEFORE UPDATE ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Notify on status change
CREATE OR REPLACE FUNCTION public.notify_order_status_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t text := coalesce(NEW.listing_title,'your item');
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
  IF NEW.status = 'pending' THEN RETURN NEW; END IF;
  IF NEW.status = 'paid' THEN
    INSERT INTO notifications(user_id,title,message,type,action_url) VALUES
      (NEW.buyer_id,'Order confirmed','Your payment for "'||t||'" was received.','order','/orders'),
      (NEW.seller_id,'New sale!','"'||t||'" was purchased. Please prepare it for shipping.','order','/orders?tab=sales');
  ELSIF NEW.status = 'shipped' THEN
    INSERT INTO notifications(user_id,title,message,type,action_url) VALUES
      (NEW.buyer_id,'Order shipped','"'||t||'" is on its way. Tracking: '||coalesce(NEW.tracking_number,'-'),'order','/orders'),
      (NEW.seller_id,'Marked as shipped','You marked "'||t||'" as shipped.','order','/orders?tab=sales');
  ELSIF NEW.status = 'delivered' THEN
    INSERT INTO notifications(user_id,title,message,type,action_url) VALUES
      (NEW.buyer_id,'Delivery confirmed','Thanks for confirming delivery of "'||t||'".','order','/orders'),
      (NEW.seller_id,'Order delivered','The buyer confirmed delivery of "'||t||'".','order','/orders?tab=sales');
  ELSIF NEW.status = 'cancelled' THEN
    INSERT INTO notifications(user_id,title,message,type,action_url) VALUES
      (NEW.buyer_id,'Order cancelled','Your order for "'||t||'" was cancelled.','order','/orders'),
      (NEW.seller_id,'Order cancelled','The order for "'||t||'" was cancelled.','order','/orders?tab=sales');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_notify_order_status AFTER INSERT OR UPDATE OF status ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.notify_order_status_change();

-- Status transitions via RPC only
CREATE OR REPLACE FUNCTION public.mark_order_shipped(_order_id uuid, _tracking text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF coalesce(trim(_tracking),'') = '' OR length(_tracking) > 100 THEN RAISE EXCEPTION 'Tracking number required'; END IF;
  UPDATE orders SET status='shipped', tracking_number=trim(_tracking), shipped_at=now()
   WHERE id=_order_id AND seller_id=auth.uid() AND status='paid';
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found or not ready to ship'; END IF;
END $$;

CREATE OR REPLACE FUNCTION public.confirm_order_delivered(_order_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE orders SET status='delivered', delivered_at=now()
   WHERE id=_order_id AND buyer_id=auth.uid() AND status='shipped';
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found or not shipped yet'; END IF;
END $$;

-- Called by webhook (service role only)
CREATE OR REPLACE FUNCTION public.mark_order_paid(_session_id text, _shipping_name text, _shipping_address jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o orders%ROWTYPE;
BEGIN
  SELECT * INTO o FROM orders WHERE stripe_session_id=_session_id FOR UPDATE;
  IF NOT FOUND OR o.status <> 'pending' THEN RETURN; END IF;
  UPDATE orders SET status='paid', paid_at=now(), shipping_name=_shipping_name, shipping_address=_shipping_address WHERE id=o.id;
  UPDATE marketplace_listings SET quantity_available = greatest(quantity_available-1,0) WHERE id=o.listing_id;
END $$;

REVOKE ALL ON FUNCTION public.mark_order_shipped(uuid,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.confirm_order_delivered(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mark_order_paid(text,text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_order_shipped(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_order_delivered(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_order_paid(text,text,jsonb) TO service_role;