import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { toast } from '@/hooks/use-toast';

export const PlatformSettingsCard = () => {
  const [platform, setPlatform] = useState('15');
  const [impact, setImpact] = useState('5');
  const [shipping, setShipping] = useState('120');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    supabase.from('platform_settings').select('*').maybeSingle().then(({ data }) => {
      if (!data) return;
      setPlatform(String(data.platform_fee_percent));
      setImpact(String(data.impact_fee_percent));
      setShipping(String(data.flat_shipping_cents / 100));
    });
  }, []);

  const save = async () => {
    const p = parseFloat(platform), i = parseFloat(impact), s = parseFloat(shipping);
    if ([p, i, s].some(n => isNaN(n) || n < 0) || p + i > 100) {
      return toast({ title: 'Invalid values', description: 'Use non-negative numbers; fees must total 100% or less.', variant: 'destructive' });
    }
    setSaving(true);
    const { data, error } = await supabase.from('platform_settings')
      .update({ platform_fee_percent: p, impact_fee_percent: i, flat_shipping_cents: Math.round(s * 100) })
      .eq('id', true).select();
    setSaving(false);
    if (error || !data?.length) return toast({ title: 'Not saved', description: error?.message || 'Only admins can change these settings.', variant: 'destructive' });
    toast({ title: 'Platform settings saved' });
  };

  return (
    <Card className="p-6">
      <h3 className="text-lg font-semibold mb-4">Marketplace fees</h3>
      <div className="space-y-3">
        <div><Label>Platform fee (%)</Label><Input type="number" min="0" step="0.1" value={platform} onChange={e => setPlatform(e.target.value)} /></div>
        <div><Label>Impact fee for artisan programs (%)</Label><Input type="number" min="0" step="0.1" value={impact} onChange={e => setImpact(e.target.value)} /></div>
        <div><Label>Flat shipping (USD)</Label><Input type="number" min="0" step="0.01" value={shipping} onChange={e => setShipping(e.target.value)} /></div>
        <Button onClick={save} disabled={saving}>{saving ? 'Saving...' : 'Save'}</Button>
      </div>
    </Card>
  );
};
