import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from '@/hooks/use-toast';
import { formatUSD } from '@/lib/crafts';
import { StoreHeader } from '@/components/heritage/StoreHeader';
import { ArrowLeft, Check } from 'lucide-react';

const STEPS = ['pending', 'paid', 'shipped', 'delivered'] as const;
const LABELS: Record<string, string> = { pending: 'Awaiting payment', paid: 'Paid', shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled' };

const Timeline = ({ o }: { o: any }) => {
  if (o.status === 'cancelled') return <Badge variant="destructive">Cancelled</Badge>;
  const idx = STEPS.indexOf(o.status);
  const dates: Record<string, string | null> = { pending: o.created_at, paid: o.paid_at, shipped: o.shipped_at, delivered: o.delivered_at };
  return (
    <ol className="flex items-start gap-2 text-xs">
      {STEPS.map((s, i) => (
        <li key={s} className="flex-1">
          <div className={`h-1.5 rounded-full ${i <= idx ? 'bg-primary' : 'bg-muted'}`} />
          <div className={`mt-1 flex items-center gap-1 ${i <= idx ? 'text-foreground font-medium' : 'text-muted-foreground'}`}>
            {i <= idx && <Check className="h-3 w-3" />}{LABELS[s]}
          </div>
          {dates[s] && i <= idx && <div className="text-muted-foreground">{new Date(dates[s]!).toLocaleDateString()}</div>}
        </li>
      ))}
    </ol>
  );
};

const Address = ({ o }: { o: any }) => {
  const a = o.shipping_address;
  if (!a) return null;
  return (
    <div className="text-sm text-muted-foreground">
      <div className="font-medium text-foreground">{o.shipping_name}</div>
      {[a.line1, a.line2, [a.postal_code, a.city].filter(Boolean).join(' '), a.state, a.country].filter(Boolean).join(', ')}
    </div>
  );
};

export const OrdersPage = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [purchases, setPurchases] = useState<any[]>([]);
  const [sales, setSales] = useState<any[]>([]);
  const [tracking, setTracking] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const load = async () => {
    if (!user) return;
    const [{ data: p }, { data: s }] = await Promise.all([
      supabase.from('orders').select('*').eq('buyer_id', user.id).order('created_at', { ascending: false }),
      supabase.from('orders').select('*').eq('seller_id', user.id).order('created_at', { ascending: false }),
    ]);
    setPurchases(p || []);
    setSales(s || []);
  };

  useEffect(() => { load(); /* eslint-disable-next-line */ }, [user?.id]);
  useEffect(() => {
    if (params.get('checkout') === 'success') {
      toast({ title: 'Thank you!', description: 'Your payment is being confirmed. Status updates in a few seconds.' });
      const t = setTimeout(load, 4000);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line
  }, []);

  const ship = async (id: string) => {
    setBusy(id);
    const { error } = await supabase.rpc('mark_order_shipped', { _order_id: id, _tracking: tracking[id] || '' });
    setBusy(null);
    if (error) return toast({ title: 'Could not mark shipped', description: error.message, variant: 'destructive' });
    toast({ title: 'Marked as shipped' });
    load();
  };
  const confirm = async (id: string) => {
    setBusy(id);
    const { error } = await supabase.rpc('confirm_order_delivered', { _order_id: id });
    setBusy(null);
    if (error) return toast({ title: 'Could not confirm', description: error.message, variant: 'destructive' });
    toast({ title: 'Delivery confirmed' });
    load();
  };

  const visiblePurchases = purchases.filter(o => o.status !== 'pending' || Date.now() - new Date(o.created_at).getTime() < 86400000);

  return (
    <div className="min-h-screen bg-background">
      <StoreHeader />
      <div className="max-w-4xl mx-auto px-4 py-6">
        <Button variant="ghost" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/marketplace'))} className="mb-4">
          <ArrowLeft className="h-4 w-4 mr-2" /> Back
        </Button>
        <h1 className="text-5xl font-semibold mb-6">Orders</h1>
        <Tabs defaultValue={params.get('tab') === 'sales' ? 'sales' : 'purchases'}>
          <TabsList>
            <TabsTrigger value="purchases">My purchases ({visiblePurchases.length})</TabsTrigger>
            <TabsTrigger value="sales">Sales ({sales.filter(o => o.status !== 'pending').length})</TabsTrigger>
          </TabsList>

          <TabsContent value="purchases" className="space-y-4 mt-4">
            {visiblePurchases.length === 0 && <p className="text-muted-foreground">No purchases yet.</p>}
            {visiblePurchases.map(o => (
              <Card key={o.id} className="p-4 space-y-3">
                <div className="flex justify-between gap-2">
                  <button className="font-semibold text-left hover:underline" onClick={() => navigate(`/marketplace/product/${o.listing_id}`)}>{o.listing_title}</button>
                  <div className="font-semibold">{formatUSD(o.amount_cents)}</div>
                </div>
                <Timeline o={o} />
                {o.tracking_number && <div className="text-sm">Tracking: <span className="font-mono">{o.tracking_number}</span></div>}
                {o.status === 'shipped' && (
                  <Button onClick={() => confirm(o.id)} disabled={busy === o.id}>I received it</Button>
                )}
              </Card>
            ))}
          </TabsContent>

          <TabsContent value="sales" className="space-y-4 mt-4">
            {sales.filter(o => o.status !== 'pending').length === 0 && <p className="text-muted-foreground">No sales yet.</p>}
            {sales.filter(o => o.status !== 'pending').map(o => (
              <Card key={o.id} className="p-4 space-y-3">
                <div className="flex justify-between gap-2">
                  <div className="font-semibold">{o.listing_title}</div>
                  <div className="text-right text-sm">
                    <div className="font-semibold">You receive {formatUSD(o.seller_net_cents)}</div>
                    <div className="text-muted-foreground">Total paid {formatUSD(o.amount_cents)}</div>
                  </div>
                </div>
                <Timeline o={o} />
                <Address o={o} />
                {o.tracking_number && <div className="text-sm">Tracking: <span className="font-mono">{o.tracking_number}</span></div>}
                {o.status === 'paid' && (
                  <div className="flex gap-2">
                    <Input placeholder="Tracking number" value={tracking[o.id] || ''} onChange={(e) => setTracking(t => ({ ...t, [o.id]: e.target.value }))} />
                    <Button onClick={() => ship(o.id)} disabled={busy === o.id || !(tracking[o.id] || '').trim()}>Mark as shipped</Button>
                  </div>
                )}
              </Card>
            ))}
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
};
