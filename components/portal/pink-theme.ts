let exploreClicks = 0;
let dogTimeout: number | undefined;

export function countExploreClick() {
  exploreClicks += 1;
  if (exploreClicks !== 19) return;

  exploreClicks = 0;
  const root = document.documentElement;
  const pinkThemeEnabled = root.classList.toggle("pink-theme");
  root.classList.toggle("show-dancing-dog", pinkThemeEnabled);

  window.clearTimeout(dogTimeout);
  if (pinkThemeEnabled) {
    dogTimeout = window.setTimeout(() => root.classList.remove("show-dancing-dog"), 3000);
  }
}
