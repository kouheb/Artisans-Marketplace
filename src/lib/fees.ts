export interface PlatformSettings {
  platform_fee_percent: number;
  impact_fee_percent: number;
  flat_shipping_cents: number;
}

export const DEFAULT_SETTINGS: PlatformSettings = {
  platform_fee_percent: 15,
  impact_fee_percent: 5,
  flat_shipping_cents: 12000,
};

/** Fees are computed on the item price (not shipping). Seller receives price - platform fee - impact fee. */
export function computeFees(priceCents: number, s: PlatformSettings) {
  const platform_fee_cents = Math.round((priceCents * Number(s.platform_fee_percent)) / 100);
  const impact_fee_cents = Math.round((priceCents * Number(s.impact_fee_percent)) / 100);
  const shipping_cents = Number(s.flat_shipping_cents);
  return {
    shipping_cents,
    platform_fee_cents,
    impact_fee_cents,
    seller_net_cents: priceCents - platform_fee_cents - impact_fee_cents,
    total_cents: priceCents + shipping_cents,
  };
}
