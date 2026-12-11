/** Polskie nazwy urządzeń z planów obiektów. Plan trzyma tylko identyfikatory techniczne. */
const LABELS: Record<string, string> = {
  brama: "Brama",
  zaplecze: "Zaplecze",
  furtka: "Furtka",
  kolowrot: "Kołowrót",
  drzwi: "Drzwi",
  drzwi_sali: "Drzwi sali",
  drzwi_basenu: "Drzwi basenu",
  wejscie_boczne: "Wejście boczne",
  szatnia: "Szatnia",
  szafki: "Szafki",
  swiatlo: "Światło",
  reflektory: "Reflektory",
  domofon: "Domofon",
};

export function deviceLabel(name: string): string {
  return LABELS[name] ?? name.replace(/_/g, " ");
}
