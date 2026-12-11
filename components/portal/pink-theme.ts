let exploreClicks = 0;

export function countExploreClick() {
  exploreClicks += 1;
  if (exploreClicks === 6) {
    exploreClicks = 0;
    document.documentElement.classList.toggle("pink-theme");
  }
}
