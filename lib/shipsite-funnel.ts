// Client-side delegate used by SiteEvents when the generated JS delegate is absent.
type Track = (name: string, props: Record<string,string|number|boolean>) => void;
let installed = false;
export function installShipsiteFunnel(track: Track) {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  const props = (el: HTMLElement) => ({ where: el.dataset.moment || el.dataset.shipsitePaywall || 'page', offer: el.dataset.offer || el.dataset.product || '', variant: el.dataset.variant || '' });
  const seen = new WeakSet<Element>();
  const observer = new IntersectionObserver(entries => { for (const entry of entries) {
    if (!entry.isIntersecting || seen.has(entry.target)) continue;
    seen.add(entry.target); observer.unobserve(entry.target); track('paywall_shown', props(entry.target as HTMLElement));
  }});
  const watch = (root: Element) => { if (root.matches('[data-shipsite-paywall]')) observer.observe(root); root.querySelectorAll('[data-shipsite-paywall]').forEach(el => observer.observe(el)); };
  watch(document.documentElement);
  new MutationObserver(changes => changes.forEach(change => change.addedNodes.forEach(node => { if(node instanceof Element) watch(node); }))).observe(document.body,{childList:true,subtree:true});
  document.addEventListener('click', e => { const el = e.target instanceof Element && e.target.closest<HTMLElement>('[data-shipsite-cta]'); if (el) track('cta_click', props(el)); }, true);
}
