import { useNavigate } from 'react-router-dom';
import { formatUSD } from '@/lib/crafts';
import { HeritageMotif, seedFrom } from '@/components/heritage/HeritageMotif';

interface ProductCardProps {
  product: any;
}

export const ProductCard = ({ product }: ProductCardProps) => {
  const navigate = useNavigate();
  const soldOut = (product.quantity_available ?? 1) < 1;
  const place = [product.origin_region || product.location_city, product.location_country].filter(Boolean).join(', ');

  return (
    <button type="button" className="group text-left w-full" onClick={() => navigate(`/marketplace/product/${product.id}`)}>
      <div className="relative aspect-[4/5] rounded-2xl overflow-hidden bg-muted">
        {product.primary_thumbnail_url ? (
          <img src={product.primary_thumbnail_url} alt={product.title} className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105 motion-reduce:transition-none" loading="lazy" />
        ) : (
          <HeritageMotif seed={seedFrom(product.id || product.title || 'piece')} className="w-full h-full transition-transform duration-500 group-hover:scale-105 motion-reduce:transition-none" />
        )}
        {soldOut && <span className="absolute top-3 left-3 rounded-full bg-brand-madder text-white text-xs font-bold px-2.5 py-1">Sold</span>}
        {!soldOut && product.is_edition && <span className="absolute top-3 left-3 rounded-full bg-brand-saffron text-[#1a1300] text-xs font-bold px-2.5 py-1">Edition</span>}
      </div>
      <h3 className="mt-3 text-xl font-semibold leading-tight line-clamp-2">{product.title}</h3>
      <div className="mt-1 flex items-baseline justify-between gap-3">
        <span className="text-sm text-muted-foreground truncate">{[product.craft, place].filter(Boolean).join(' · ') || 'Handmade'}</span>
        <span className="font-bold whitespace-nowrap">{formatUSD(product.price_cents)}</span>
      </div>
    </button>
  );
};
