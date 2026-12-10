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
- `mosir-plan-dsl` — pisanie i poprawianie planów obiektów w DSL (YAML); pełna dokumentacja w `docs/dsl/` (jezyk, jak-pisac, jak-dziala, wtyczki), sprawdzanie: `npx tsx scripts/check-plan.ts <plan.yaml>`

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

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
