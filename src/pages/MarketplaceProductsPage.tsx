import { useEffect, useMemo, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Search, SlidersHorizontal, Plus } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { ProductCard } from '@/components/marketplace/ProductCard';
import { ListProductModal } from '@/components/marketplace/ListProductModal';
import { useAuth } from '@/contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import { CRAFTS } from '@/lib/crafts';
import { StoreHeader } from '@/components/heritage/StoreHeader';
import { HeritageMotif } from '@/components/heritage/HeritageMotif';

const PAGE_SIZE = 12;

export const MarketplaceProductsPage = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [craft, setCraft] = useState('All');
  const [materials, setMaterials] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [page, setPage] = useState(0);
  const [products, setProducts] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [listModalOpen, setListModalOpen] = useState(false);

  const load = async (reset = false) => {
    setLoading(true);
    try {
      let q = supabase.from('marketplace_listings').select('*').eq('status', 'approved');
      if (craft !== 'All') q = q.eq('craft', craft);
      if (materials.trim()) q = q.ilike('materials', `%${materials.trim().replace(/[%,()]/g, '')}%`);
      if (minPrice) q = q.gte('price_cents', Math.round(parseFloat(minPrice) * 100));
      if (maxPrice) q = q.lte('price_cents', Math.round(parseFloat(maxPrice) * 100));
      const qs = query.trim().replace(/[%,()]/g, '');
      if (qs) q = q.or(`title.ilike.%${qs}%,description.ilike.%${qs}%,making_story.ilike.%${qs}%`);

      const from = reset ? 0 : page * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;

      const { data, error } = await q.order('created_at', { ascending: false }).range(from, to);
      if (error) throw error;

      const rows = data || [];
      setHasMore(rows.length === PAGE_SIZE);
      setProducts(prev => reset ? rows : [...prev, ...rows]);
      if (reset) setPage(0);
    } finally {
      setLoading(false);
    }
  };

  // Load on open and whenever the craft changes
  useEffect(() => {
    load(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [craft]);

  const applyFilters = () => {
    setPage(0);
    load(true);
  };

  const loadMore = () => {
    if (loading || !hasMore) return;
    setPage(p => p + 1);
    setTimeout(() => load(false), 0);
  };

  return (
    <div className="min-h-screen bg-background">
      <StoreHeader />

      {/* Title band */}
      <section className="bg-brand-indigo text-white">
        <div className="max-w-7xl mx-auto px-4 py-10 md:py-14 grid gap-8 md:grid-cols-[1.4fr_1fr] items-end">
          <div>
            <h1 className="text-[clamp(2.25rem,4.5vw,3.25rem)] leading-[1.05] font-semibold">The marketplace</h1>
            <p className="mt-3 text-white/80 max-w-xl">One-of-a-kind pieces from vetted artisans. Every listing is reviewed before it appears, and every piece carries its making story.</p>
            <form className="mt-6 flex gap-2 max-w-xl" onSubmit={(e) => { e.preventDefault(); applyFilters(); }}>
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground h-5 w-5" />
                <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search pieces, makers, stories" className="pl-10 h-11 bg-white text-foreground" aria-label="Search the marketplace" />
              </div>
              <Button type="submit" className="h-11 bg-brand-saffron text-[#1a1300] hover:bg-brand-saffron/90">Search</Button>
            </form>
          </div>
          <div className="hidden md:block h-40 rounded-2xl overflow-hidden"><HeritageMotif seed={23} variant="bands" className="w-full h-full" /></div>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 py-8">
        {/* Crafts and filters */}
        <div className="flex flex-wrap items-center gap-2 mb-4" role="group" aria-label="Filter by craft">
          {['All', ...CRAFTS].map(c => (
            <button key={c} type="button" onClick={() => setCraft(c)}
              className={`min-h-10 px-4 rounded-full border text-sm font-semibold transition-colors ${craft === c ? 'bg-primary text-primary-foreground border-primary' : 'bg-background hover:border-foreground/40'}`}>
              {c}
            </button>
          ))}
          <div className="ml-auto flex gap-2">
            <Button variant="outline" onClick={() => setShowFilters(s => !s)} aria-expanded={showFilters}>
              <SlidersHorizontal className="h-4 w-4 mr-2" /> More filters
            </Button>
            {user && (
              <Button onClick={() => setListModalOpen(true)}>
                <Plus className="h-4 w-4 mr-2" /> List a piece
              </Button>
            )}
          </div>
        </div>

        {showFilters && (
          <form className="mb-6 rounded-xl bg-secondary p-4 grid gap-3 sm:grid-cols-[1fr_auto_auto] items-end" onSubmit={(e) => { e.preventDefault(); applyFilters(); }}>
            <label className="grid gap-1 text-sm font-semibold">Materials
              <Input placeholder="e.g. silver, wool" value={materials} onChange={(e) => setMaterials(e.target.value)} className="bg-background" />
            </label>
            <div className="flex items-end gap-2">
              <label className="grid gap-1 text-sm font-semibold">Min price
                <Input inputMode="decimal" placeholder="$" value={minPrice} onChange={(e) => setMinPrice(e.target.value)} className="w-28 bg-background" />
              </label>
              <label className="grid gap-1 text-sm font-semibold">Max price
                <Input inputMode="decimal" placeholder="$" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} className="w-28 bg-background" />
              </label>
            </div>
            <Button type="submit">Apply</Button>
          </form>
        )}

        {/* Grid */}
        {products.length === 0 && !loading ? (
          <div className="rounded-2xl border border-dashed p-12 text-center text-muted-foreground">
            No pieces match yet. Try another craft or clear your search.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-6 gap-y-10">
            {products.map(p => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        )}

        {/* Load more */}
        <div className="flex justify-center my-10">
          {hasMore && products.length > 0 && (
            <Button variant="outline" onClick={loadMore} disabled={loading}>{loading ? 'Loading...' : 'Show more pieces'}</Button>
          )}
        </div>
      </div>

      <ListProductModal isOpen={listModalOpen} onClose={() => setListModalOpen(false)} onCreated={(id) => navigate(`/marketplace/product/${id}`)} />
    </div>
  );
};
