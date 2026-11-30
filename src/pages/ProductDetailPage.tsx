import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Carousel, CarouselContent, CarouselItem } from '@/components/ui/carousel';
import { toast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { computeFees, DEFAULT_SETTINGS, PlatformSettings } from '@/lib/fees';
import { formatUSD } from '@/lib/crafts';
import { CommissionRequestDialog } from '@/components/commissions/CommissionRequestDialog';
import { StoreHeader } from '@/components/heritage/StoreHeader';
import { HeritageMotif, seedFrom } from '@/components/heritage/HeritageMotif';
import { ArrowLeft } from 'lucide-react';

export const ProductDetailPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [product, setProduct] = useState<any | null>(null);
  const [images, setImages] = useState<any[]>([]);
  const [seller, setSeller] = useState<any | null>(null);
  const [settings, setSettings] = useState<PlatformSettings>(DEFAULT_SETTINGS);
  const [buying, setBuying] = useState(false);
  const { user } = useAuth();

  useEffect(() => {
    const run = async () => {
      if (!id) return;
      const { data: listing, error } = await supabase
        .from('marketplace_listings')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      if (error) {
        toast({ title: 'Error', description: error.message });
        return;
      }
      if (!listing) return;
      setProduct(listing);

      const { data: imgs } = await supabase
        .from('marketplace_listing_images')
        .select('*')
        .eq('listing_id', listing.id)
        .order('position', { ascending: true });
      setImages(imgs || []);

      const { data: prof } = await supabase.rpc('get_public_profile', { profile_id: listing.seller_id });
      setSeller(Array.isArray(prof) ? prof[0] || null : prof || null);

      const { data: ps } = await supabase.from('platform_settings').select('*').maybeSingle();
      if (ps) setSettings(ps as any);
    };
    run();
  }, [id]);

  const handleBack = () => {
    if (window.history.length > 1) navigate(-1); else navigate('/marketplace');
  };

  const handleMessageSeller = () => {
    if (!product?.seller_id) return;
    navigate(`/messaging?userId=${product.seller_id}`);
  };

  const handleBuy = async () => {
    if (!user) { navigate('/auth'); return; }
    setBuying(true);
    try {
      const { data, error } = await supabase.functions.invoke('create-order-checkout', { body: { listing_id: product.id } });
      if (error || data?.error) throw new Error(data?.error || error?.message);
      window.location.href = data.url;
    } catch (e: any) {
      toast({ title: 'Checkout failed', description: e.message, variant: 'destructive' });
      setBuying(false);
    }
  };

  if (!product) return (
    <div className="min-h-screen bg-background">
      <StoreHeader />
      <div className="max-w-7xl mx-auto px-4 py-6">
        <Button variant="ghost" onClick={handleBack}><ArrowLeft className="h-4 w-4 mr-2" /> Back</Button>
        <div className="mt-8 text-muted-foreground">This piece isn't available.</div>
      </div>
    </div>
  );

  const fees = computeFees(product.price_cents || 0, settings);
  const soldOut = (product.quantity_available ?? 1) < 1;
  const isOwner = user?.id === product.seller_id;

  const sellerName = seller ? (seller.display_name || seller.full_name || seller.username || 'Artisan') : 'Artisan';
  const place = [product.origin_region || product.location_city, product.location_country].filter(Boolean).join(', ');

  return (
    <div className="min-h-screen bg-background">
      <StoreHeader />
      <div className="max-w-7xl mx-auto px-4 py-6">
        <Button variant="ghost" onClick={handleBack} className="mb-4 -ml-3"><ArrowLeft className="h-4 w-4 mr-2" /> Back</Button>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-14 items-start">
          {/* Images */}
          <div className="lg:sticky lg:top-24">
            {images && images.length > 0 ? (
              <Carousel className="w-full">
                <CarouselContent>
                  {images.map((img) => (
                    <CarouselItem key={img.id}>
                      <img src={img.url} alt={product.title} className="w-full aspect-[4/5] object-cover rounded-2xl" loading="lazy" />
                    </CarouselItem>
                  ))}
                </CarouselContent>
              </Carousel>
            ) : (
              <div className="w-full aspect-[4/5] rounded-2xl overflow-hidden">
                <HeritageMotif seed={seedFrom(product.id || product.title || 'piece')} className="w-full h-full" label={product.title} />
              </div>
            )}
          </div>

          {/* Details */}
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-3">
              {soldOut && <Badge className="bg-brand-madder hover:bg-brand-madder text-white">Sold</Badge>}
              {product.is_edition && <Badge className="bg-brand-saffron hover:bg-brand-saffron text-[#1a1300]">Edition</Badge>}
              {product.craft && <Badge variant="secondary">{product.craft}</Badge>}
            </div>
            <h1 className="text-[clamp(2.25rem,4vw,3.25rem)] leading-[1.05] font-semibold">{product.title}</h1>
            <p className="mt-2 text-muted-foreground">
              By <span className="font-semibold text-foreground">{sellerName}</span>{place ? ` · ${place}` : ''}
            </p>

            <div className="mt-6 flex items-baseline gap-3">
              <span className="text-3xl font-bold">{formatUSD(product.price_cents)}</span>
              <span className="text-sm text-muted-foreground">+ {formatUSD(fees.shipping_cents)} insured shipping</span>
            </div>

            <div className="mt-5 flex items-center gap-3 rounded-xl bg-brand-saffron/15 px-4 py-3">
              <svg viewBox="0 0 28 28" className="h-6 w-6 shrink-0" aria-hidden><path d="M14 3 25 14 14 25 3 14Z" fill="#e6a417" /><path d="M14 9 19 14 14 19 9 14Z" fill="#a8323e" /></svg>
              <p className="text-sm"><span className="font-bold">{formatUSD(fees.impact_fee_cents)}</span> of this purchase goes to artisan programs.</p>
            </div>

            <div className="mt-6 flex flex-wrap gap-3">
              {!isOwner && (
                <Button size="lg" onClick={handleBuy} disabled={soldOut || buying} className="bg-brand-saffron text-[#1a1300] hover:bg-brand-saffron/90">
                  {soldOut ? 'Sold' : buying ? 'Redirecting...' : 'Buy now'}
                </Button>
              )}
              {!isOwner && (
                <CommissionRequestDialog
                  artisanId={product.seller_id}
                  artisanName={seller ? (seller.display_name || seller.full_name || seller.username) : undefined}
                  listingId={product.id}
                  listingTitle={product.title}
                />
              )}
              <Button size="lg" variant="ghost" onClick={handleMessageSeller}>Message the artisan</Button>
            </div>

            {product.making_story && (
              <section className="mt-10">
                <h2 className="text-3xl font-semibold mb-3">The making</h2>
                <p className="whitespace-pre-line leading-relaxed">{product.making_story}</p>
              </section>
            )}
            {product.description && (
              <p className="mt-6 whitespace-pre-line text-muted-foreground leading-relaxed">{product.description}</p>
            )}

            <dl className="mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border text-sm">
              {product.materials && <div className="bg-background p-4"><dt className="text-muted-foreground">Materials</dt><dd className="font-semibold mt-0.5">{product.materials}</dd></div>}
              {product.dimensions && <div className="bg-background p-4"><dt className="text-muted-foreground">Size</dt><dd className="font-semibold mt-0.5">{product.dimensions}</dd></div>}
              {product.hours_of_work != null && <div className="bg-background p-4"><dt className="text-muted-foreground">Hours of work</dt><dd className="font-semibold mt-0.5">{product.hours_of_work}</dd></div>}
              {product.origin_region && <div className="bg-background p-4"><dt className="text-muted-foreground">Origin</dt><dd className="font-semibold mt-0.5">{product.origin_region}</dd></div>}
              <div className="bg-background p-4"><dt className="text-muted-foreground">Availability</dt><dd className="font-semibold mt-0.5">{soldOut ? 'Sold' : product.quantity_available === 1 ? 'One of a kind' : `${product.quantity_available} available`}</dd></div>
            </dl>

            {seller && (
              <section className="mt-10 rounded-2xl bg-secondary p-5">
                <div className="text-sm font-semibold text-muted-foreground mb-3">The artisan</div>
                <div className="flex items-center gap-4">
                  {seller.avatar_url ? <img src={seller.avatar_url} alt="" className="h-14 w-14 rounded-full object-cover" /> : <div className="h-14 w-14 rounded-full overflow-hidden"><HeritageMotif seed={seedFrom(product.seller_id || 'artisan')} className="w-full h-full" /></div>}
                  <div>
                    <div className="font-display text-2xl font-semibold">{sellerName}</div>
                    {seller.region && <div className="text-sm text-muted-foreground">{seller.region}</div>}
                  </div>
                </div>
                {seller.bio && <p className="text-sm text-muted-foreground mt-3 line-clamp-4">{seller.bio}</p>}
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
