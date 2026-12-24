import type { CategoryKind, CategoryTheme, Locale, ModelFamily } from "@orbyte/shared";

export interface Picture {
  id: string;
  url: string;
  alt: string;
  width: number | null;
  height: number | null;
  srcset?: string;
  blurhash?: string | null;
}

export interface NavLink {
  label: string;
  href: string;
  children?: NavLink[];
}

export interface CategoryNode {
  id: string;
  slug: string;
  kind: CategoryKind;
  name: string;
  tagline: string;
  theme: CategoryTheme;
  image: Picture | null;
  isFeatured: boolean;
  productCount: number;
  children: CategoryNode[];
}

export interface Branch {
  id: string;
  code: string;
  name: string;
  city: string;
  address: { city?: string; street?: string; houseNumber?: string } | null;
  phone: string | null;
  hours: Partial<Record<"sun" | "mon" | "tue" | "wed" | "thu" | "fri" | "sat", [string, string][]>> | null;
  lat: number | null;
  lng: number | null;
  isPickupPoint: boolean;
  hasRepairDesk: boolean;
}

export interface Bootstrap {
  locale: Locale;
  locales: Locale[];
  store: { name: string; tagline: string; legalName: string; companyNumber: string; email: string; phone: string; whatsapp: string; demoBanner: boolean };
  theme: { mode: "light" | "dark" | "system"; accent: string; accent2: string; fontDisplay: "wide" | "regular" | "condensed"; fontBody: string; radius: "sharp" | "soft" | "round"; motion: "full" | "calm" };
  checkout: { guestCheckout: boolean; pickup: boolean; delivery: boolean; returnDays: number; maxInstallments: number };
  loyalty: { enabled: boolean; pointsPerShekel: number; pointValueMinor: number };
  vatPercent: number;
  categories: CategoryNode[];
  nav: { main: NavLink[]; footer: NavLink[]; legal: NavLink[] };
  branches: Branch[];
  payments: { code: string; label: string; test: boolean }[];
  buildSlots: string[];
  announcements: { id: string; title: string; href: string | null; ctaLabel: string | null }[];
  preview?: boolean;
}

export type Dims = { h: number; w: number; d: number | null } | null;
export type StockState = "in_stock" | "low" | "out";

export interface CardCategory {
  slug: string;
  kind: CategoryKind;
  name: string;
  theme: CategoryTheme;
}

export interface ProductCard {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  brand: string;
  brandSlug: string;
  category: CardCategory;
  condition: string;
  conditionLabel: string;
  priceMinor: number;
  compareAtMinor: number | null;
  priceVaries: boolean;
  flash: { endsAt: string; left: number | null } | null;
  defaultVariantId: string | null;
  colors: { hex: string; name: string }[];
  highlights: { key: string; value: string | number | boolean | string[] }[];
  dims: Dims;
  rating: { average: number; count: number } | null;
  stock: StockState;
  isNew: boolean;
  image: Picture | null;
  model: { family?: ModelFamily; material?: string } | null;
  layout: string;
  isDemo: boolean;
}

export interface Highlight {
  key: string;
  label: string;
  value: string | number | boolean | string[];
  text: string;
}

export interface StageProduct {
  slug: string;
  name: string;
  brand: { name: string; slug: string };
  category: CardCategory;
  model: { family?: ModelFamily; material?: string } | null;
  highlights: Highlight[];
  dims: Dims;
  colorHex: string | null;
  priceMinor: number;
  gallery: Picture[];
  isDemo: boolean;
}

export interface SectionBase {
  key: string;
  title: string;
  subtitle: string;
  eyebrow: string;
  body: string;
  ctaLabel: string;
  ctaHref: string | null;
  secondaryLabel: string;
  secondaryHref: string | null;
  layout: "rail" | "grid" | "bento" | "showcase";
  accent: string | null;
}

export interface CompareRow {
  key: string;
  label: string;
  help: string;
  cells: string[];
  /** Indexes of the products with the better value, when "better" is defined for the figure. */
  best: number[];
  differs: boolean;
  missing: boolean[];
}

export type HomeSection = SectionBase &
  (
    | { type: "hero"; slides: { title: string; subtitle: string; ctaLabel: string; href: string | null; image: Picture | null; product: StageProduct | null }[]; spotlight: (Omit<StageProduct, "colorHex" | "priceMinor"> & { tagline: string; variants: { id: string; colorHex: string | null; options: Record<string, string>; priceMinor: number }[] }) | null }
    | { type: "categories"; categories: CategoryNode[] }
    | { type: "flash_sale"; endsAt: string; products: ProductCard[] }
    | { type: "products" | "refurbished"; category: string | null; products: ProductCard[] }
    | { type: "spotlight"; product: Omit<StageProduct, "colorHex" | "priceMinor"> & { tagline: string; specsVerified: boolean; variants: { id: string; colorHex: string | null; options: Record<string, string>; priceMinor: number; compareAtMinor: number | null }[] } }
    | { type: "builder" | "repair" | "newsletter" }
    | { type: "compare"; products: ProductCard[]; rows: CompareRow[] }
    | { type: "assistant"; prompts: string[] }
    | { type: "brands"; brands: { slug: string; name: string; logo: Picture | null; isDemo: boolean }[] }
    | { type: "reviews"; reviews: { author: string; rating: number; title: string; body: string; verified: boolean; product: { slug: string; name: string } | null; isDemo: boolean }[] }
    | { type: "branches"; branches: Branch[] }
  );

export interface Variant {
  id: string;
  sku: string;
  name: string;
  options: Record<string, string>;
  colorHex: string | null;
  isDefault: boolean;
  priceMinor: number;
  compareAtMinor: number | null;
  flash: { endsAt: string; left: number | null; priceMinor?: number } | null;
  stock: StockState;
  available: number;
  branches: { branchId: string; state: StockState }[];
  specs: Record<string, unknown>;
  mediaIds: string[];
}

export interface SpecRow {
  key: string;
  label: string;
  help: string;
  value: unknown;
  text: string;
}

export interface Review {
  id: string;
  author: string;
  rating: number;
  title: string;
  body: string;
  verified: boolean;
  reply: string | null;
  at: string;
  isDemo: boolean;
}

export interface ProductDetail {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  description: string;
  brand: { name: string; slug: string };
  category: CardCategory;
  breadcrumb: { slug: string; name: string }[];
  layout: string;
  condition: string;
  conditionLabel: string;
  conditionNote: string;
  warranty: { months: number; note: string };
  serialTracked: boolean;
  specsVerified: boolean;
  specSource: string;
  isDemo: boolean;
  axes: { key: string; values: string[] }[];
  variants: Variant[];
  defaultVariantId: string;
  specs: { group: string; label: string; rows: SpecRow[] }[];
  highlights: Highlight[];
  rawSpecs: Record<string, unknown>;
  gallery: (Picture & { kind?: string })[];
  models: unknown[];
  model: { family?: ModelFamily; material?: string } | null;
  videos: { url: string; title?: string }[];
  documents: { title: string; url: string }[];
  faqs: { question: string; answer: string }[];
  rating: { average: number | null; count: number; distribution: { rating: number; count: number }[] } | null;
  reviews: Review[];
  priceHistory: Record<string, { at: string; priceMinor: number }[]>;
  delivery: { etaFrom: string; etaTo: string; priceMinor: number; freeOverMinor: number | null } | null;
  branches: { id: string; name: string; city: string }[];
  accessories: ProductCard[];
  related: ProductCard[];
}

export interface FilterSpec {
  key: string;
  label: string;
  help: string;
  unit: string | null;
  kind: "options" | "range" | "bool";
  options?: { value: string | number; count: number }[];
  min?: number;
  max?: number;
  count?: number;
}

export interface Listing {
  category?: { slug: string; kind: CategoryKind; name: string; tagline: string; description: string; theme: CategoryTheme };
  breadcrumb?: { slug: string; name: string }[];
  children?: CategoryNode[];
  filters: { brands: { slug: string; name: string; count: number }[]; price: { min: number; max: number } | null; specs: FilterSpec[] };
  total: number;
  page: number;
  pageSize: number;
  products: ProductCard[];
}

export interface CartLine {
  id: string;
  variantId: string;
  quantity: number;
  bundleId: string | null;
  buildId: string | null;
  slug: string | null;
  name: string;
  variantName: string;
  options: Record<string, string>;
  brand: string;
  kind: CategoryKind;
  colorHex: string | null;
  sku: string;
  image: Picture | null;
  unitPriceMinor: number;
  regularPriceMinor: number;
  discountMinor: number;
  totalMinor: number;
  available: number;
  problem: "unavailable" | "out_of_stock" | "reduced" | null;
}

export interface Quote {
  subtotalMinor: number;
  bundleSavingsMinor: number;
  promotion: { id: string; code: string | null; name: string; kind: string; amountMinor: number; freeShipping: boolean } | null;
  discountMinor: number;
  pointsUsed: number;
  pointsMinor: number;
  shippingMinor: number;
  delivery: { zoneId: string; name: string; etaDaysMin: number; etaDaysMax: number; freeOverMinor: number | null } | null;
  totalMinor: number;
  vatMinor: number;
  vatPercent: number;
  giftCard: { last4: string; appliedMinor: number; balanceMinor: number } | null;
  dueMinor: number;
  pointsToEarn: number;
  problems: { code: string; detail?: number; variantId?: string }[];
}

export interface Cart {
  id: string | null;
  count: number;
  lines: CartLine[];
  quote: Quote;
}
