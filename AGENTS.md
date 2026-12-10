# Sport po dzwonku — instrukcje dla agentów (Codex + Claude Code)

Hackathon MOSiR Lublin x Techni Schools: system udostępniania szkolnych obiektów sportowych (basen, sale, Orliki) mieszkańcom po lekcjach. Repo zgłaszamy 11.12 do 10:00.

## Skille projektu

Źródło: `.agents/skills/` (Codex). `.claude/skills` to symlink do tego samego katalogu (Claude Code). Edytuj tylko w `.agents/skills/`.

Domenowe (czytaj przed pracą nad funkcją):
- `mosir-domain` — role, obiekty, model danych, reguły biznesowe, scenariusze S1–S9, kryteria oceny
- `mosir-scheduling` — kalendarz szkoła/operator, sloty, kolizje, serie, hold 15 min
- `mosir-payments-mock` — mock PayU/P24, webhooki, cennik
- `mosir-devices-simulator` — kody dostępu, symulator zamków/światła/domofonu, alerty, panel dyspozytora
- `hackathon-delivery` — zakres, README, seed, demo, pytania jury, speech

Ogólne: `frontend-design`, `frontend-patterns`, `backend-patterns`, `api-design`, `e2e-testing`, `security-review`, `verification-loop`, `frontend-slides`.

Warsztat (z mattpocock/skills, MIT):
- `grilling` / `grill-me` — przesłuchanie planu pytanie po pytaniu (też trening przed pytaniami jury)
- `grill-with-docs` + `domain-modeling` — to samo, ale zapisuje `GLOSSARY.md` i ADR-y w `docs/adr/` → źródło sekcji „Decyzje projektowe” w README
- `tdd` — red-green-refactor, testy przez publiczny interfejs
- `diagnosing-bugs` — pętla diagnozy trudnych błędów
- `prototype` — szybki, wyrzucany prototyp logiki lub UI
- `codebase-design` — głębokie moduły i interfejsy (jakość kodu = 25 pkt)
- `setup-pre-commit` — Husky + lint-staged + typecheck + testy
- `handoff` — przekazanie kontekstu innej sesji / osobie z zespołu

## Zasady

- Priorytet: S1 + S2 działają od końca do końca, potem 1–2 rozszerzenia. Mniej funkcji, ale dokończonych.
- Czas szkoły blokuje rezerwacje komercyjne bez wyjątków; przedziały `[start, end)`; strefa `Europe/Warsaw`, w bazie UTC.
- Sprzęt i płatności tylko jako mock/symulator za interfejsem.
- Testy dla każdej reguły biznesowej; przed commitem `verification-loop`.
- Commity: `feat:`, `fix:`, `refactor:`, `docs:`, `test:`, `chore:`.
