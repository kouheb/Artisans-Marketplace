-- Step 2: commission flow
-- brief -> quote -> deposit (Stripe) -> progress updates -> shipped -> patron confirms + pays balance (Stripe) -> completed
-- Additive only: new columns, tables, functions, triggers. Nothing is dropped.

ALTER TABLE public.platform_settings
  ADD COLUMN IF NOT EXISTS commission_deposit_percent numeric NOT NULL DEFAULT 30;

CREATE TABLE IF NOT EXISTS public.commissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patron_id uuid NOT NULL,
  artisan_id uuid NOT NULL,
  listing_id uuid REFERENCES public.marketplace_listings(id) ON DELETE SET NULL,
  brief text NOT NULL,
  budget_cents integer NOT NULL,
  needed_by date,
  status text NOT NULL DEFAULT 'requested',
  quote_cents integer,
  quote_weeks integer,
  quote_note text,
  deposit_cents integer,
  balance_cents integer,
  shipping_cents integer NOT NULL DEFAULT 0,
  platform_fee_cents integer NOT NULL DEFAULT 0,
  impact_fee_cents integer NOT NULL DEFAULT 0,
  artisan_net_cents integer NOT NULL DEFAULT 0,
  deposit_session_id text UNIQUE,
  balance_session_id text UNIQUE,
  shipping_name text,
  shipping_address jsonb,
  tracking_number text,
  decline_reason text,
  quoted_at timestamptz,
  deposit_paid_at timestamptz,
  shipped_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_commissions_patron ON public.commissions(patron_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_commissions_artisan ON public.commissions(artisan_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.commission_updates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  commission_id uuid NOT NULL REFERENCES public.commissions(id) ON DELETE CASCADE,
  author_id uuid NOT NULL,
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_commission_updates_c ON public.commission_updates(commission_id, created_at);

-- Read access only for the two parties and admins. All writes go through the functions below.
ALTER TABLE public.commissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commission_updates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.commissions FROM anon;
REVOKE ALL ON public.commission_updates FROM anon;
GRANT SELECT ON public.commissions TO authenticated;
GRANT SELECT ON public.commission_updates TO authenticated;
GRANT ALL ON public.commissions TO service_role;
GRANT ALL ON public.commission_updates TO service_role;

CREATE POLICY "Parties and admins can view commissions" ON public.commissions FOR SELECT TO authenticated
  USING (auth.uid() = patron_id OR auth.uid() = artisan_id OR public.has_role(auth.uid(),'admin'));
CREATE POLICY "Parties and admins can view commission updates" ON public.commission_updates FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.commissions c WHERE c.id = commission_id
    AND (auth.uid() = c.patron_id OR auth.uid() = c.artisan_id OR public.has_role(auth.uid(),'admin'))));

CREATE OR REPLACE FUNCTION public.validate_commission_status() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.status NOT IN ('requested','quoted','in_progress','shipped','completed','declined','cancelled') THEN
    RAISE EXCEPTION 'Invalid commission status';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_validate_commission_status BEFORE INSERT OR UPDATE ON public.commissions
FOR EACH ROW EXECUTE FUNCTION public.validate_commission_status();
CREATE TRIGGER update_commissions_updated_at BEFORE UPDATE ON public.commissions
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Notifications on every status change
CREATE OR REPLACE FUNCTION public.notify_commission_status_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
  IF NEW.status = 'requested' THEN
    INSERT INTO notifications(user_id,title,message,type,action_url) VALUES
      (NEW.artisan_id,'New commission request','A patron would like to commission a piece from you.','commission','/commissions?tab=artisan');
  ELSIF NEW.status = 'quoted' THEN
    INSERT INTO notifications(user_id,title,message,type,action_url) VALUES
      (NEW.patron_id,'Your quote is ready','The artisan sent a price and timeline. Pay the deposit to start.','commission','/commissions');
  ELSIF NEW.status = 'in_progress' THEN
    INSERT INTO notifications(user_id,title,message,type,action_url) VALUES
      (NEW.artisan_id,'Deposit received','The patron paid the deposit. You can start making the piece.','commission','/commissions?tab=artisan'),
      (NEW.patron_id,'Deposit confirmed','Your commission is in progress.','commission','/commissions');
  ELSIF NEW.status = 'shipped' THEN
    INSERT INTO notifications(user_id,title,message,type,action_url) VALUES
      (NEW.patron_id,'Your commission has shipped','Tracking: '||coalesce(NEW.tracking_number,'-'),'commission','/commissions');
  ELSIF NEW.status = 'completed' THEN
    INSERT INTO notifications(user_id,title,message,type,action_url) VALUES
      (NEW.artisan_id,'Commission completed','The patron confirmed delivery and paid the balance.','commission','/commissions?tab=artisan'),
      (NEW.patron_id,'Thank you','Your commission is complete.','commission','/commissions');
  ELSIF NEW.status = 'declined' THEN
    INSERT INTO notifications(user_id,title,message,type,action_url) VALUES
      (NEW.patron_id,'Commission declined','The artisan could not take this commission.','commission','/commissions');
  ELSIF NEW.status = 'cancelled' THEN
    INSERT INTO notifications(user_id,title,message,type,action_url) VALUES
      (NEW.artisan_id,'Commission cancelled','The patron cancelled the request.','commission','/commissions?tab=artisan');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_notify_commission_status AFTER INSERT OR UPDATE OF status ON public.commissions
FOR EACH ROW EXECUTE FUNCTION public.notify_commission_status_change();
REVOKE EXECUTE ON FUNCTION public.notify_commission_status_change() FROM PUBLIC, anon, authenticated;

-- Patron: send a brief
CREATE OR REPLACE FUNCTION public.request_commission(_artisan_id uuid, _brief text, _budget_cents integer, _needed_by date, _listing_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE new_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please sign in'; END IF;
  IF _artisan_id = auth.uid() THEN RAISE EXCEPTION 'You cannot commission yourself'; END IF;
  IF NOT EXISTS (SELECT 1 FROM profiles WHERE id = _artisan_id) THEN RAISE EXCEPTION 'Artisan not found'; END IF;
  IF length(coalesce(trim(_brief),'')) < 10 OR length(_brief) > 4000 THEN RAISE EXCEPTION 'Please describe your commission (10 to 4000 characters)'; END IF;
  IF _budget_cents IS NULL OR _budget_cents < 1000 OR _budget_cents > 100000000 THEN RAISE EXCEPTION 'Budget must be at least $10'; END IF;
  IF _needed_by IS NOT NULL AND _needed_by < current_date THEN RAISE EXCEPTION 'The date must be in the future'; END IF;
  INSERT INTO commissions(patron_id, artisan_id, listing_id, brief, budget_cents, needed_by)
  VALUES (auth.uid(), _artisan_id, _listing_id, trim(_brief), _budget_cents, _needed_by)
  RETURNING id INTO new_id;
  RETURN new_id;
END $$;

-- Artisan: send or update a quote (before the deposit is paid)
CREATE OR REPLACE FUNCTION public.quote_commission(_commission_id uuid, _quote_cents integer, _weeks integer, _note text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s platform_settings%ROWTYPE; dep integer; pf integer; imf integer;
BEGIN
  IF _quote_cents IS NULL OR _quote_cents < 1000 OR _quote_cents > 100000000 THEN RAISE EXCEPTION 'Price must be at least $10'; END IF;
  IF _weeks IS NULL OR _weeks < 1 OR _weeks > 104 THEN RAISE EXCEPTION 'Weeks must be between 1 and 104'; END IF;
  IF length(coalesce(_note,'')) > 2000 THEN RAISE EXCEPTION 'Note is too long'; END IF;
  SELECT * INTO s FROM platform_settings LIMIT 1;
  dep := round(_quote_cents * coalesce(s.commission_deposit_percent,30) / 100.0);
  pf := round(_quote_cents * coalesce(s.platform_fee_percent,15) / 100.0);
  imf := round(_quote_cents * coalesce(s.impact_fee_percent,5) / 100.0);
  UPDATE commissions SET
    status='quoted', quote_cents=_quote_cents, quote_weeks=_weeks, quote_note=nullif(trim(coalesce(_note,'')),''),
    deposit_cents=dep, balance_cents=_quote_cents-dep, shipping_cents=coalesce(s.flat_shipping_cents,0),
    platform_fee_cents=pf, impact_fee_cents=imf, artisan_net_cents=_quote_cents-pf-imf,
    deposit_session_id=NULL, quoted_at=now()
  WHERE id=_commission_id AND artisan_id=auth.uid() AND status IN ('requested','quoted');
  IF NOT FOUND THEN RAISE EXCEPTION 'Commission not found or already started'; END IF;
END $$;

CREATE OR REPLACE FUNCTION public.decline_commission(_commission_id uuid, _reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE commissions SET status='declined', decline_reason=left(nullif(trim(coalesce(_reason,'')),''),1000), cancelled_at=now()
  WHERE id=_commission_id AND artisan_id=auth.uid() AND status IN ('requested','quoted');
  IF NOT FOUND THEN RAISE EXCEPTION 'Commission not found or already started'; END IF;
END $$;

CREATE OR REPLACE FUNCTION public.cancel_commission(_commission_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE commissions SET status='cancelled', cancelled_at=now()
  WHERE id=_commission_id AND patron_id=auth.uid() AND status IN ('requested','quoted');
  IF NOT FOUND THEN RAISE EXCEPTION 'Commission not found or already started'; END IF;
END $$;

-- Artisan: progress updates while making the piece
CREATE OR REPLACE FUNCTION public.post_commission_update(_commission_id uuid, _message text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c commissions%ROWTYPE;
BEGIN
  IF length(coalesce(trim(_message),'')) < 2 OR length(_message) > 2000 THEN RAISE EXCEPTION 'Update must be 2 to 2000 characters'; END IF;
  SELECT * INTO c FROM commissions WHERE id=_commission_id AND artisan_id=auth.uid() AND status='in_progress';
  IF NOT FOUND THEN RAISE EXCEPTION 'Commission not found or not in progress'; END IF;
  INSERT INTO commission_updates(commission_id, author_id, message) VALUES (_commission_id, auth.uid(), trim(_message));
  INSERT INTO notifications(user_id,title,message,type,action_url) VALUES
    (c.patron_id,'New progress update',left(trim(_message),140),'commission','/commissions');
END $$;

CREATE OR REPLACE FUNCTION public.mark_commission_shipped(_commission_id uuid, _tracking text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF coalesce(trim(_tracking),'') = '' OR length(_tracking) > 100 THEN RAISE EXCEPTION 'Tracking number required'; END IF;
  UPDATE commissions SET status='shipped', tracking_number=trim(_tracking), shipped_at=now()
  WHERE id=_commission_id AND artisan_id=auth.uid() AND status='in_progress';
  IF NOT FOUND THEN RAISE EXCEPTION 'Commission not found or not in progress'; END IF;
END $$;

-- Called by the Stripe webhook only (service role)
CREATE OR REPLACE FUNCTION public.mark_commission_deposit_paid(_session_id text, _shipping_name text, _shipping_address jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE commissions SET status='in_progress', deposit_paid_at=now(),
    shipping_name=_shipping_name, shipping_address=_shipping_address
  WHERE deposit_session_id=_session_id AND status='quoted';
END $$;

CREATE OR REPLACE FUNCTION public.mark_commission_balance_paid(_session_id text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE commissions SET status='completed', completed_at=now()
  WHERE balance_session_id=_session_id AND status='shipped';
END $$;

REVOKE ALL ON FUNCTION public.request_commission(uuid,text,integer,date,uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.quote_commission(uuid,integer,integer,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.decline_commission(uuid,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cancel_commission(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.post_commission_update(uuid,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mark_commission_shipped(uuid,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mark_commission_deposit_paid(text,text,jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mark_commission_balance_paid(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.request_commission(uuid,text,integer,date,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.quote_commission(uuid,integer,integer,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.decline_commission(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_commission(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.post_commission_update(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_commission_shipped(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_commission_deposit_paid(text,text,jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.mark_commission_balance_paid(text) TO service_role;
