import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Carousel, CarouselContent, CarouselItem } from '@/components/ui/carousel';
import { toast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { computeFees, DEFAULT_SETTINGS, PlatformSettings } from '@/lib/fees';
import { formatUSD } from '@/lib/crafts';
import { CommissionRequestDialog } from '@/components/commissions/CommissionRequestDialog';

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
    <div className="max-w-7xl mx-auto px-4 py-6">
      <Button variant="ghost" onClick={handleBack}>Back</Button>
      <div className="mt-8 text-gray-500">Product not found.</div>
    </div>
  );

  const price = (product.price_cents || 0) / 100;
  const fees = computeFees(product.price_cents || 0, settings);
  const soldOut = (product.quantity_available ?? 1) < 1;
  const isOwner = user?.id === product.seller_id;

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-7xl mx-auto px-4 py-6">
        <Button variant="ghost" onClick={handleBack} className="mb-4">Back</Button>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card className="p-4">
            {images && images.length > 0 ? (
              <Carousel className="w-full">
                <CarouselContent>
                  {images.map((img) => (
                    <CarouselItem key={img.id}>
                      <img src={img.url} alt={product.title} className="w-full h-auto rounded" loading="lazy" />
                    </CarouselItem>
                  ))}
                </CarouselContent>
              </Carousel>
            ) : (
              <div className="w-full aspect-square bg-gray-100 rounded" />
            )}
          </Card>
          <div className="space-y-4">
            <div>
              <h1 className="text-3xl font-bold text-gray-900">{product.title}</h1>
              <div className="flex items-center gap-2 mt-2">
                {soldOut && <Badge variant="destructive">Sold</Badge>}
                {product.craft && <Badge variant="secondary">{product.craft}</Badge>}
                <span className="text-gray-500">{product.category}</span>
              </div>
            </div>
            <div className="text-3xl font-semibold">${price.toFixed(2)}</div>
            <div className="text-sm text-muted-foreground">+ {formatUSD(fees.shipping_cents)} shipping</div>
            <div className="rounded-md bg-accent/40 p-3 text-sm">
              {formatUSD(fees.impact_fee_cents)} of this purchase goes to artisan programs
            </div>
            <div className="text-gray-700 whitespace-pre-line">{product.description || 'No description provided.'}</div>
            {product.making_story && (
              <Card className="p-4">
                <h2 className="font-semibold mb-2">The making story</h2>
                <p className="whitespace-pre-line text-muted-foreground">{product.making_story}</p>
              </Card>
            )}
            <dl className="grid grid-cols-2 gap-3 text-sm">
              {product.hours_of_work != null && <div><dt className="text-muted-foreground">Hours of work</dt><dd className="font-medium">{product.hours_of_work} h</dd></div>}
              {product.materials && <div><dt className="text-muted-foreground">Materials</dt><dd className="font-medium">{product.materials}</dd></div>}
              {product.dimensions && <div><dt className="text-muted-foreground">Dimensions</dt><dd className="font-medium">{product.dimensions}</dd></div>}
              {product.origin_region && <div><dt className="text-muted-foreground">Origin</dt><dd className="font-medium">{product.origin_region}</dd></div>}
              <div><dt className="text-muted-foreground">Availability</dt><dd className="font-medium">{soldOut ? 'Sold' : product.quantity_available === 1 ? 'One of a kind' : `${product.quantity_available} available`}</dd></div>
            </dl>
            <div className="text-gray-500">{product.location_city || ''}{product.location_city && product.location_country ? ', ' : ''}{product.location_country || ''}</div>
            <div className="flex flex-wrap gap-2">
              {(product.tags || []).map((t: string) => <Badge key={t} variant="outline">{t}</Badge>)}
            </div>
            <div className="flex flex-wrap gap-3">
              {!isOwner && (
                <Button size="lg" onClick={handleBuy} disabled={soldOut || buying}>
                  {soldOut ? 'Sold' : buying ? 'Redirecting...' : 'Buy now'}
                </Button>
              )}
              <Button size="lg" variant="outline" onClick={handleMessageSeller}>Message Seller</Button>
              {!isOwner && (
                <CommissionRequestDialog
                  artisanId={product.seller_id}
                  artisanName={seller ? (seller.display_name || seller.full_name || seller.username) : undefined}
                  listingId={product.id}
                  listingTitle={product.title}
                />
              )}
            </div>
            {seller && (
              <Card className="p-4">
                <div className="text-sm text-gray-500 mb-1">Seller</div>
                <div className="flex items-center gap-3">
                  {seller.avatar_url ? <img src={seller.avatar_url} alt="" className="h-10 w-10 rounded-full object-cover" /> : <div className="h-10 w-10 rounded-full bg-muted" />}
                  <div>
                    <div className="font-medium">{seller.display_name || seller.full_name || seller.username || 'Artisan'}</div>
                    {seller.region && <div className="text-sm text-muted-foreground">{seller.region}</div>}
                  </div>
                </div>
                {seller.bio && <p className="text-sm text-muted-foreground mt-2 line-clamp-3">{seller.bio}</p>}
              </Card>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
