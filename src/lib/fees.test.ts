import { describe, it, expect } from 'vitest';
import { computeFees, DEFAULT_SETTINGS } from './fees';

describe('computeFees', () => {
  it('takes 15% platform fee and 5% impact fee by default', () => {
    const f = computeFees(10000, DEFAULT_SETTINGS);
    expect(f.platform_fee_cents).toBe(1500);
    expect(f.impact_fee_cents).toBe(500);
    expect(f.seller_net_cents).toBe(8000);
  });
  it('adds $120 flat shipping by default', () => {
    expect(computeFees(10000, DEFAULT_SETTINGS).total_cents).toBe(22000);
  });
});
