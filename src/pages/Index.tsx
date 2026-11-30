import { Button } from "@/components/ui/button";
import { ArrowRight } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useEffect } from "react";
import { Footer } from "@/components/layout/Footer";
import { BrandMark, HeritageMotif } from "@/components/heritage/HeritageMotif";

const CRAFTS = [
  { name: "Embroidery", note: "Silk on wool, symbols stitched by hand", seed: 11, variant: "lattice" as const },
  { name: "Weaving", note: "Rugs and textiles from upright looms", seed: 23, variant: "bands" as const },
  { name: "Silver", note: "Fibulae and filigree from family workshops", seed: 37, variant: "lattice" as const },
  { name: "Pottery", note: "Hand-coiled clay, painted and pit-fired", seed: 41, variant: "bands" as const },
];

const STEPS = [
  { title: "Discover", text: "Every artisan is vetted and every piece carries its making story: who made it, where, and how long it took." },
  { title: "Commission", text: "Send a brief to an artisan, agree on a price and timeline, and follow the work through progress updates." },
  { title: "Support the craft", text: "Part of every purchase funds artisan programs, apprentices and the communities that keep these crafts alive." },
];

const Index = () => {
  const navigate = useNavigate();
  const { user, loading } = useAuth();

  useEffect(() => {
    if (user && !loading) navigate('/app');
  }, [user, loading, navigate]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-spin rounded-full h-12 w-12 border-2 border-muted border-t-brand-saffron" />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-background">
      {/* Navigation */}
      <nav className="bg-brand-indigo text-white sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-wrap justify-between items-center gap-3 py-3">
          <div className="flex items-center gap-2.5 font-display text-2xl font-semibold">
            <BrandMark /> Fil et Toile Studio
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" className="text-white/85 hover:text-white hover:bg-white/10" onClick={() => navigate('/marketplace')}>Marketplace</Button>
            <Button className="bg-brand-saffron text-[#1a1300] hover:bg-brand-saffron/90" onClick={() => navigate('/auth')}>Join</Button>
          </div>
        </div>
      </nav>

      {/* Hero */}
      <section className="bg-brand-indigo text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 md:py-20 grid gap-10 md:grid-cols-[1fr_1.15fr] items-center">
          <div>
            <h1 className="text-[clamp(2.5rem,5vw,4rem)] leading-[1.05] font-semibold">
              Master artisans, their stories, and the pieces they make by hand
            </h1>
            <p className="mt-5 text-lg text-white/80 max-w-xl">
              A curated marketplace and community for Amazigh and North African craft. Buy one-of-a-kind pieces, commission your own, and learn from the makers.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button size="lg" className="bg-brand-saffron text-[#1a1300] hover:bg-brand-saffron/90" onClick={() => navigate('/marketplace')}>
                Explore the marketplace <ArrowRight className="ml-2 h-5 w-5" />
              </Button>
              <Button size="lg" variant="outline" className="border-white/40 bg-transparent text-white hover:bg-white/10 hover:text-white" onClick={() => navigate('/auth')}>
                Join as an artisan
              </Button>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3 h-[300px] md:h-[380px]">
            <div className="rounded-2xl overflow-hidden col-span-2 row-span-2"><HeritageMotif seed={11} className="w-full h-full" label="Embroidery pattern" /></div>
            <div className="rounded-2xl overflow-hidden"><HeritageMotif seed={23} variant="bands" className="w-full h-full" /></div>
            <div className="rounded-2xl overflow-hidden"><HeritageMotif seed={41} className="w-full h-full" /></div>
          </div>
        </div>
      </section>

      {/* Crafts */}
      <section className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-14 md:py-20">
        <h2 className="text-4xl font-semibold mb-8">The crafts</h2>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {CRAFTS.map((c) => (
            <button key={c.name} onClick={() => navigate('/marketplace')} className="text-left group">
              <div className="aspect-[4/5] rounded-2xl overflow-hidden">
                <HeritageMotif seed={c.seed} variant={c.variant} className="w-full h-full transition-transform duration-500 group-hover:scale-105 motion-reduce:transition-none" />
              </div>
              <h3 className="mt-3 text-2xl font-semibold">{c.name}</h3>
              <p className="text-muted-foreground">{c.note}</p>
            </button>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section className="bg-secondary">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 md:py-20 grid gap-10 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <div key={s.title} className="border-t-2 border-brand-saffron pt-5">
              <div className="text-sm font-semibold text-muted-foreground">Step {i + 1}</div>
              <h3 className="text-3xl font-semibold mt-1">{s.title}</h3>
              <p className="mt-3 text-muted-foreground">{s.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Closing call to action */}
      <section className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-14 md:py-20 grid gap-8 md:grid-cols-[1.2fr_1fr] items-center">
        <div>
          <h2 className="text-4xl font-semibold">A community around the craft</h2>
          <p className="mt-4 text-muted-foreground text-lg max-w-xl">
            Beyond the marketplace: courses taught by artisans, events and workshops, and a place for makers, designers and patrons to meet.
          </p>
          <Button size="lg" className="mt-6" onClick={() => navigate('/auth')}>
            Create your account <ArrowRight className="ml-2 h-5 w-5" />
          </Button>
        </div>
        <div className="h-56 rounded-2xl overflow-hidden"><HeritageMotif seed={5} variant="bands" className="w-full h-full" /></div>
      </section>

      <Footer />
    </div>
  );
};

export default Index;
