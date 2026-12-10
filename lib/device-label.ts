/** Polskie nazwy urządzeń z planów obiektów. Plan trzyma tylko identyfikatory techniczne. */
const LABELS: Record<string, string> = {
  gate_lock: "Kłódka bramy",
  sanitary_lock: "Zamek zaplecza",
  side_entrance_lock: "Wejście boczne",
  hall_lock: "Wejście do hali",
  locker_lock: "Szatnia",
  lights: "Oświetlenie boiska",
  intercom: "Domofon",
};

export function deviceLabel(name: string): string {
  return LABELS[name] ?? name.replace(/_/g, " ");
}
