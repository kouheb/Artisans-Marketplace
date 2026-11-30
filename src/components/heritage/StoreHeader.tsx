import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { BrandMark } from './HeritageMotif';

// Slim indigo header shared by the buyer pages (marketplace, product, commissions, orders).
const links = [
  { to: '/marketplace', label: 'Marketplace' },
  { to: '/commissions', label: 'Commissions', auth: true },
  { to: '/orders', label: 'Orders', auth: true },
];

export const StoreHeader = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  return (
    <header className="sticky top-0 z-40 bg-brand-indigo text-white">
      <div className="max-w-7xl mx-auto px-4 flex flex-wrap items-center gap-x-6 gap-y-2 min-h-16 py-2">
        <button onClick={() => navigate(user ? '/app' : '/')} className="flex items-center gap-2.5 font-display text-2xl font-semibold">
          <BrandMark />
          Fil et Toile
        </button>
        <nav className="flex flex-wrap gap-1 flex-1">
          {links.filter((l) => !l.auth || user).map((l) => (
            <NavLink key={l.to} to={l.to}
              className={({ isActive }) => `px-3 py-2 rounded-md text-sm font-semibold transition-colors ${isActive ? 'bg-white/15 text-white' : 'text-white/75 hover:text-white hover:bg-white/10'}`}>
              {l.label}
            </NavLink>
          ))}
        </nav>
        {user ? (
          <Button variant="ghost" className="text-white/85 hover:text-white hover:bg-white/10" onClick={() => navigate('/app')}>My studio</Button>
        ) : (
          <Button className="bg-brand-saffron text-[#1a1300] hover:bg-brand-saffron/90" onClick={() => navigate('/auth')}>Sign in</Button>
        )}
      </div>
    </header>
  );
};
