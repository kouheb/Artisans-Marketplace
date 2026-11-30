import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { toast } from '@/hooks/use-toast';

// Typed client doesn't know the new commission functions until types are regenerated.
const db = supabase as any;

type Props = { artisanId: string; artisanName?: string; listingId?: string; listingTitle?: string };

export const CommissionRequestDialog = ({ artisanId, artisanName, listingId, listingTitle }: Props) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [brief, setBrief] = useState(listingTitle ? `Something in the spirit of "${listingTitle}": ` : '');
  const [budget, setBudget] = useState('500');
  const [neededBy, setNeededBy] = useState('');
  const [sending, setSending] = useState(false);

  const today = new Date().toISOString().slice(0, 10);
  const budgetCents = Math.round(Number(budget) * 100);
  const valid = brief.trim().length >= 10 && budgetCents >= 1000;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) { navigate('/auth'); return; }
    if (!valid) return;
    setSending(true);
    const { error } = await db.rpc('request_commission', {
      _artisan_id: artisanId,
      _brief: brief.trim(),
      _budget_cents: budgetCents,
      _needed_by: neededBy || null,
      _listing_id: listingId || null,
    });
    setSending(false);
    if (error) return toast({ title: 'Could not send request', description: error.message, variant: 'destructive' });
    toast({ title: 'Request sent', description: 'The artisan will reply with a price and timeline.' });
    setOpen(false);
    navigate('/commissions');
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (o && !user) { navigate('/auth'); return; } setOpen(o); }}>
      <DialogTrigger asChild>
        <Button size="lg" variant="outline">Commission a piece</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Commission {artisanName || 'this artisan'}</DialogTitle>
            <DialogDescription>
              Describe what you'd like made. The artisan replies with a price and timeline. You pay a deposit to start and the balance when the piece ships.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="c-brief">Your brief</Label>
            <Textarea id="c-brief" rows={5} value={brief} onChange={(e) => setBrief(e.target.value)} maxLength={4000}
              placeholder="Colours, motifs, size, occasion, anything that matters to you" required />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="c-budget">Budget (USD)</Label>
              <Input id="c-budget" type="number" min={10} step={10} value={budget} onChange={(e) => setBudget(e.target.value)} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="c-date">Needed by (optional)</Label>
              <Input id="c-date" type="date" min={today} value={neededBy} onChange={(e) => setNeededBy(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={!valid || sending}>{sending ? 'Sending...' : 'Send request'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
