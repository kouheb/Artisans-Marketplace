import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from '@/hooks/use-toast';
import { formatUSD } from '@/lib/crafts';
import { StoreHeader } from '@/components/heritage/StoreHeader';
import { ArrowLeft, Check } from 'lucide-react';

// Typed client doesn't know the new commission tables until types are regenerated.
const db = supabase as any;

const STEPS = ['requested', 'quoted', 'in_progress', 'shipped', 'completed'] as const;
const LABELS: Record<string, string> = {
  requested: 'Requested', quoted: 'Quoted', in_progress: 'In progress', shipped: 'Shipped', completed: 'Completed',
  declined: 'Declined', cancelled: 'Cancelled',
};

const Stepper = ({ c }: { c: any }) => {
  if (c.status === 'declined' || c.status === 'cancelled') return <Badge variant="destructive">{LABELS[c.status]}</Badge>;
  const idx = STEPS.indexOf(c.status);
  return (
    <ol className="flex items-start gap-2 text-xs">
      {STEPS.map((s, i) => (
        <li key={s} className="flex-1 min-w-0">
          <div className={`h-1.5 rounded-full ${i <= idx ? 'bg-primary' : 'bg-muted'}`} />
          <div className={`mt-1 flex items-center gap-1 ${i <= idx ? 'text-foreground font-medium' : 'text-muted-foreground'}`}>
            {i <= idx && <Check className="h-3 w-3 shrink-0" />}<span className="truncate">{LABELS[s]}</span>
          </div>
        </li>
      ))}
    </ol>
  );
};

const personName = (p: any) => p?.display_name || p?.full_name || p?.username || 'Member';

export const CommissionsPage = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [asPatron, setAsPatron] = useState<any[]>([]);
  const [asArtisan, setAsArtisan] = useState<any[]>([]);
  const [updates, setUpdates] = useState<Record<string, any[]>>({});
  const [people, setPeople] = useState<Record<string, any>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [quote, setQuote] = useState<Record<string, { price: string; weeks: string; note: string }>>({});
  const [msg, setMsg] = useState<Record<string, string>>({});
  const [tracking, setTracking] = useState<Record<string, string>>({});

  const load = async () => {
    if (!user) return;
    const [{ data: p }, { data: a }] = await Promise.all([
      db.from('commissions').select('*').eq('patron_id', user.id).order('created_at', { ascending: false }),
      db.from('commissions').select('*').eq('artisan_id', user.id).order('created_at', { ascending: false }),
    ]);
    const all = [...(p || []), ...(a || [])];
    setAsPatron(p || []);
    setAsArtisan(a || []);
    const ids = all.map((c: any) => c.id);
    if (ids.length) {
      const { data: u } = await db.from('commission_updates').select('*').in('commission_id', ids).order('created_at');
      const grouped: Record<string, any[]> = {};
      (u || []).forEach((x: any) => { (grouped[x.commission_id] ||= []).push(x); });
      setUpdates(grouped);
    }
    const others = Array.from(new Set(all.map((c: any) => (c.patron_id === user.id ? c.artisan_id : c.patron_id))));
    const missing = others.filter((id) => !people[id]);
    if (missing.length) {
      const found = await Promise.all(missing.map((id) => supabase.rpc('get_public_profile', { profile_id: id }).then(({ data }) => [id, Array.isArray(data) ? data[0] : data] as const)));
      setPeople((prev) => ({ ...prev, ...Object.fromEntries(found) }));
    }
  };

  useEffect(() => { load(); /* eslint-disable-next-line */ }, [user?.id]);
  useEffect(() => {
    const status = params.get('checkout');
    if (status === 'success') {
      toast({ title: 'Payment received', description: 'Confirming with Stripe. The status updates in a few seconds.' });
      const t = setTimeout(load, 4000);
      return () => clearTimeout(t);
    }
    if (status === 'cancelled') toast({ title: 'Payment cancelled', description: 'Nothing was charged.' });
    // eslint-disable-next-line
  }, []);

  const call = async (id: string, fn: string, args: Record<string, unknown>, ok: string) => {
    setBusy(id);
    const { error } = await db.rpc(fn, args);
    setBusy(null);
    if (error) { toast({ title: 'Something went wrong', description: error.message, variant: 'destructive' }); return false; }
    toast({ title: ok });
    load();
    return true;
  };

  const pay = async (c: any, kind: 'deposit' | 'balance') => {
    setBusy(c.id);
    try {
      const { data, error } = await supabase.functions.invoke('create-commission-checkout', { body: { commission_id: c.id, kind } });
      if (error || data?.error) throw new Error(data?.error || error?.message);
      window.location.href = data.url;
    } catch (e: any) {
      toast({ title: 'Checkout failed', description: e.message, variant: 'destructive' });
      setBusy(null);
    }
  };

  const header = (c: any, role: 'patron' | 'artisan') => {
    const other = people[role === 'patron' ? c.artisan_id : c.patron_id];
    return (
      <div className="flex flex-wrap justify-between gap-2">
        <div>
          <div className="font-semibold">{role === 'patron' ? `With ${personName(other)}` : `From ${personName(other)}`}</div>
          <div className="text-sm text-muted-foreground">
            Budget {formatUSD(c.budget_cents)}{c.needed_by ? ` · needed by ${new Date(c.needed_by).toLocaleDateString()}` : ''}
          </div>
        </div>
        {c.quote_cents && <div className="text-right font-semibold">{formatUSD(c.quote_cents)}<div className="text-sm font-normal text-muted-foreground">{c.quote_weeks} weeks</div></div>}
      </div>
    );
  };

  const updatesList = (c: any) => {
    const list = updates[c.id] || [];
    if (!list.length) return null;
    return (
      <div className="border-l-2 border-muted pl-4 space-y-2">
        {list.map((u) => (
          <div key={u.id} className="text-sm">
            <div className="text-xs text-muted-foreground">{new Date(u.created_at).toLocaleDateString()}</div>
            <p className="whitespace-pre-line">{u.message}</p>
          </div>
        ))}
      </div>
    );
  };

  const patronCard = (c: any) => (
    <Card key={c.id} className="p-4 space-y-3">
      {header(c, 'patron')}
      <p className="text-sm whitespace-pre-line">{c.brief}</p>
      <Stepper c={c} />
      {c.quote_note && <p className="text-sm text-muted-foreground">Artisan's note: {c.quote_note}</p>}
      {c.decline_reason && <p className="text-sm text-muted-foreground">Reason: {c.decline_reason}</p>}
      {updatesList(c)}
      {c.tracking_number && <div className="text-sm">Tracking: <span className="font-mono">{c.tracking_number}</span></div>}
      <div className="flex flex-wrap gap-2">
        {c.status === 'requested' && <span className="text-sm text-muted-foreground">Waiting for the artisan's quote.</span>}
        {c.status === 'quoted' && (
          <Button onClick={() => pay(c, 'deposit')} disabled={busy === c.id}>Pay {formatUSD(c.deposit_cents)} deposit to start</Button>
        )}
        {(c.status === 'requested' || c.status === 'quoted') && (
          <Button variant="ghost" onClick={() => call(c.id, 'cancel_commission', { _commission_id: c.id }, 'Request cancelled')} disabled={busy === c.id}>Cancel request</Button>
        )}
        {c.status === 'shipped' && (
          <Button onClick={() => pay(c, 'balance')} disabled={busy === c.id}>
            I received it: pay {formatUSD((c.balance_cents || 0) + (c.shipping_cents || 0))} balance
          </Button>
        )}
      </div>
      {c.status === 'shipped' && <p className="text-xs text-muted-foreground">Balance {formatUSD(c.balance_cents)} plus {formatUSD(c.shipping_cents)} insured shipping.</p>}
    </Card>
  );

  const artisanCard = (c: any) => {
    const q = quote[c.id] || { price: String(Math.round((c.quote_cents || c.budget_cents) / 100)), weeks: String(c.quote_weeks || 8), note: c.quote_note || '' };
    const setQ = (patch: Partial<typeof q>) => setQuote((s) => ({ ...s, [c.id]: { ...q, ...patch } }));
    return (
      <Card key={c.id} className="p-4 space-y-3">
        {header(c, 'artisan')}
        <p className="text-sm whitespace-pre-line">{c.brief}</p>
        <Stepper c={c} />
        {updatesList(c)}
        {(c.status === 'requested' || c.status === 'quoted') && (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); call(c.id, 'quote_commission', { _commission_id: c.id, _quote_cents: Math.round(Number(q.price) * 100), _weeks: Number(q.weeks), _note: q.note }, c.status === 'quoted' ? 'Quote updated' : 'Quote sent'); }}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1"><Label htmlFor={`p-${c.id}`}>Your price (USD)</Label><Input id={`p-${c.id}`} type="number" min={10} step={10} value={q.price} onChange={(e) => setQ({ price: e.target.value })} required /></div>
              <div className="space-y-1"><Label htmlFor={`w-${c.id}`}>Weeks to make</Label><Input id={`w-${c.id}`} type="number" min={1} max={104} value={q.weeks} onChange={(e) => setQ({ weeks: e.target.value })} required /></div>
            </div>
            <div className="space-y-1"><Label htmlFor={`n-${c.id}`}>Note to the patron (optional)</Label><Textarea id={`n-${c.id}`} rows={2} value={q.note} onChange={(e) => setQ({ note: e.target.value })} maxLength={2000} /></div>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={busy === c.id}>{c.status === 'quoted' ? 'Update quote' : 'Send quote'}</Button>
              <Button type="button" variant="ghost" disabled={busy === c.id} onClick={() => call(c.id, 'decline_commission', { _commission_id: c.id, _reason: '' }, 'Request declined')}>Decline</Button>
            </div>
            {c.status === 'quoted' && <p className="text-xs text-muted-foreground">Quote sent. Waiting for the patron's deposit of {formatUSD(c.deposit_cents)}.</p>}
          </form>
        )}
        {c.status === 'in_progress' && (
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor={`u-${c.id}`}>Progress update for the patron</Label>
              <Textarea id={`u-${c.id}`} rows={2} value={msg[c.id] || ''} onChange={(e) => setMsg((m) => ({ ...m, [c.id]: e.target.value }))} placeholder="What you did this week" maxLength={2000} />
              <Button size="sm" variant="secondary" disabled={busy === c.id || (msg[c.id] || '').trim().length < 2}
                onClick={async () => { if (await call(c.id, 'post_commission_update', { _commission_id: c.id, _message: msg[c.id] }, 'Update posted')) setMsg((m) => ({ ...m, [c.id]: '' })); }}>Post update</Button>
            </div>
            <div className="flex gap-2">
              <Input placeholder="Tracking number" value={tracking[c.id] || ''} onChange={(e) => setTracking((t) => ({ ...t, [c.id]: e.target.value }))} />
              <Button disabled={busy === c.id || !(tracking[c.id] || '').trim()} onClick={() => call(c.id, 'mark_commission_shipped', { _commission_id: c.id, _tracking: tracking[c.id] }, 'Marked as shipped')}>Mark as shipped</Button>
            </div>
          </div>
        )}
        {c.status === 'shipped' && <p className="text-sm text-muted-foreground">Shipped. You'll be notified when the patron confirms and pays the balance.</p>}
        {c.status === 'completed' && <p className="text-sm">Completed. You receive {formatUSD(c.artisan_net_cents)}.</p>}
      </Card>
    );
  };

  return (
    <div className="min-h-screen bg-background">
      <StoreHeader />
      <div className="max-w-4xl mx-auto px-4 py-6">
        <Button variant="ghost" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/marketplace'))} className="mb-4">
          <ArrowLeft className="h-4 w-4 mr-2" /> Back
        </Button>
        <h1 className="text-5xl font-semibold mb-2">Commissions</h1>
        <p className="text-muted-foreground mb-6">Brief, quote, deposit, progress updates, delivery.</p>
        <Tabs defaultValue={params.get('tab') === 'artisan' ? 'artisan' : 'patron'}>
          <TabsList>
            <TabsTrigger value="patron">My requests ({asPatron.length})</TabsTrigger>
            <TabsTrigger value="artisan">Requests for me ({asArtisan.length})</TabsTrigger>
          </TabsList>
          <TabsContent value="patron" className="space-y-4 mt-4">
            {asPatron.length === 0 && <p className="text-muted-foreground">No commissions yet. Open a piece in the marketplace and choose "Commission a piece".</p>}
            {asPatron.map((c) => patronCard(c))}
          </TabsContent>
          <TabsContent value="artisan" className="space-y-4 mt-4">
            {asArtisan.length === 0 && <p className="text-muted-foreground">No commission requests yet.</p>}
            {asArtisan.map((c) => artisanCard(c))}
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
};
