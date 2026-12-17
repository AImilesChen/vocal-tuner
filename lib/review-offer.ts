import contract from './review-offer-contract.json';
import config from './site-config.json';

// The site's approved pricing.md conversion ladder and tier terms, not CTA copy.
// A tier belongs here only when the Worker supports its checkout, paid benefits,
// renewal and cancellation. A contracted price alone does not make it sellable.
const implementedSalesTiers: ReadonlySet<string> = new Set();

type Tier = { name?: string; priceUsd?: number; period?: string };
type OfferContract = { entryTierId?: string; tiers?: Record<string, Tier> };

function recurringPrice(tier: Tier | undefined) {
  if (!tier?.name?.trim() || typeof tier.priceUsd !== 'number' || !Number.isFinite(tier.priceUsd)
    || tier.priceUsd <= 0 || (tier.period !== 'month' && tier.period !== 'year')) return null;
  const amount = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0 }).format(tier.priceUsd);
  return `${tier.name} — ${amount}/${tier.period} (USD)`;
}

export function reviewOfferPrices(
  tierId: string,
  release: { publicSalesAllowed?: boolean; runtimeRequirements?: { requiresBilling?: boolean } } = config,
  terms: OfferContract = contract,
) {
  if (release.publicSalesAllowed !== true || release.runtimeRequirements?.requiresBilling !== true) return null;
  if (!terms.entryTierId || !implementedSalesTiers.has(terms.entryTierId) || !implementedSalesTiers.has(tierId)) return null;
  const entry = terms.entryTierId && recurringPrice(terms.tiers?.[terms.entryTierId]);
  const selected = recurringPrice(terms.tiers?.[tierId]);
  if (!entry || !selected) return null;
  return { entry, selected: tierId !== terms.entryTierId ? selected : null };
}
