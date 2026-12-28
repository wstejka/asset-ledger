# Test Plan

> Phased test rollout for this project. Strategy is frozen at the top
> (§1–§5); cookbook patterns at the bottom (§6) fill in as phases ship.
> Read before writing any new test.
>
> Refresh: re-run `/10x-test-plan --refresh` when stale (see §8).
>
> Last updated: 2026-12-28

## 1. Strategy

1. Wybieraj najtańszą próbę wykrywającą ryzyko.
2. Doświadczenia właściciela, [PRD](prd.md) i [roadmapa](roadmap.md) mają równą wagę.
3. **Risks are scenarios, not code locations.** This plan documents *what could fail* and *why we believe it's likely* — drawn from documents, interview, and codebase *signal* (churn, structure, test base). It does NOT claim to know which line owns the failure. That knowledge is produced by `/10x-research` during each rollout phase. If the plan and research disagree about where the failure lives, research is the ground truth.

60 dni do 28.12.2026 • `src/`, `workers/`, `supabase/migrations/`, operacyjne `scripts/`. 32 z 33 commitów bez merge’ów przypadły na listopad.

## 2. Risk Map

| # | Risk (failure scenario) | Impact | Likelihood | Source (evidence — not anchor) |
|---|---|---|---|---|
| 1 | Po zmianie nazwy CSV opóźnienie CPI przekracza 24 h. | High | High | Wywiad Q1–2, PRD NFR, `workers/jobs/` (6 zmian/60 dni) |
| 2 | Po wdrożeniu ustają przeliczenia bez powiadomienia. | High | High | Q2–3, ponad miesiąc przerwy, S-08, `scripts/` (12/60 dni) |
| 3 | Przy zmianie roku odsetkowego wynik odbiega od PKO. | High | Medium | Q1 i Q4, PRD Guardrails, archiwum F-01 i S-01 |
| 4 | Błędny CPI wypiera poprawny lub brak odsetek wygląda jak zero. | High | Medium | Q4, PRD Business Logic, S-05 |
| 5 | Osoba bez sesji lub drugi użytkownik odczytuje lub zmienia cudzy zakup. | High | Medium | PRD FR-001, archiwum S-03, `supabase/migrations/` (11/60 dni) |

### Risk Response Guidance

| Risk | What would prove protection | Must challenge | Context `/10x-research` must ground | Likely cheapest layer | Anti-pattern to avoid |
|---|---|---|---|---|---|
| #1 | CSV zwykły i z sufiksem `_2` dają zgodny miesiąc i indeks. | HTTP 200 wystarcza | Seria, publikacja, czas zastosowania | kontrakt | zależność od dostępności GUS |
| #2 | Niezależny alert bez logowania, potwierdzenie dopiero po udanym zapisie. | Aktywny cron dowodzi sukcesu | Okno, trwały wynik, odbiorca | integracja i monitoring | wspólny wyzwalacz |
| #3 | ROS/EDO/ROD zgodne z PKO w rocznicę i ±1 dzień. | Zgodna suma wystarcza | Kapitalizacja, miesiąc CPI, 365/366 dni, zaokrąglenia | przypadki referencyjne | oczekiwania z badanego silnika |
| #4 | Sprzeczność → poprzednie dane z ostrzeżeniem. Brak CPI → kapitał i niedostępne odsetki. | Stare i brakujące dane są równoważne | Publikacja, zapis, lista i suma | integracja lokalna | sprawdzanie tylko komunikatu |
| #5 | Odmowa, brak wycieku i zmian | Ukrycie przycisku wystarcza | Dwa konta, brak sesji, stan po próbie | integracja RLS/API | sam status HTTP |

## 3. Phased Rollout

| # | Phase name | Goal (one line) | Risks covered | Test types | Status | Change folder |
|---|---|---|---|---|---|---|
| 1 | Aktualność CPI | Rozpoznać poprawny CSV, odrzucić błędne dane i ujawnić braki | #1, #4 | kontrakt, integracja | change opened | `context/changes/testing-cpi-freshness/` |
| 2 | Monitoring wycen | Wykryć brak zapisu i powrót do działania (S-08) | #2, #1 | integracja, odbiór alertu | not started | — |
| 3 | Zgodność z PKO | Wykryć różnice na granicy okresów | #3 | jednostkowe, referencyjne | not started | — |
| 4 | Kontrole przed wydaniem | Chronić wyceny, harmonogram i prywatność | #1–#5 | CI, integracja, e2e | not started | — |

Status `change opened` w fazie 1 oznacza zatwierdzenie nazwy i przekazanie do `/10x-new`. Polecenie utworzy katalog i `change.md`.

## 4. Stack

`meaningful` — `scripts/` zawiera 14 plików `*.test.mjs` i 9 skryptów `test-*.mjs` obejmujących wyceny i wdrożenia.

| Layer | Tool | Version | Notes |
|---|---|---|---|
| Jednostkowe i kontrakt | Vitest na Node.js | 5.1.2 / 26.13.0 | standard dla nowych testów, zapisane odpowiedzi GUS, checked: 2026-12-28 |
| Mutacje | StrykerJS + Vitest runner | 10.3.0 | selektywnie dla ryzyk, perTest, checked: 2026-12-28 |
| Integracja | Supabase CLI, workerd | 2.122.0, 1.20261023.1 | dane syntetyczne, checked: 2026-12-28 |
| CI | Astro, Wrangler | 7.4.12, 4.156.0 | Workers Builds, checked: 2026-12-28 |
| AI | przegląd scenariuszy | ręczny | Szukaj pominiętych przypadków brzegowych. Nie oceniaj kwot. checked: 2026-12-28 |

**Stack grounding tools (current session):**
- Docs — Context7 niedostępny, wersje lokalne, checked: 2026-12-28
- Search — Web dostępne, Exa niedostępna, checked: 2026-12-28
- Runtime/browser — Chrome do odbioru funkcjonalnego, checked: 2026-12-28
- Provider/platform — GitHub i CLI do kontroli wydania, checked: 2026-12-28

## 5. Quality Gates

| Gate | Where | Required? | Catches |
|---|---|---|---|
| `verify:cloudflare` | CI preview | required | lint, typy, konfiguracja, autoryzacja |
| `test:purchases:unit`, `test:portfolio-jobs:unit`, `test:preview-release` | CI preview | required | zakupy, zadania, wdrożenie |
| `test:bonds`, `test:bonds:workerd`, `test:portfolio-jobs:local`, `test:rls:local` | lokalnie, docelowo CI | required after §3 Phase 4 | kwoty, zapis, izolacja |
| Logowanie → zakup → odświeżenie → suma | preview, e2e funkcjonalne | required after §3 Phase 4 | trwałość i zgodność widoków |
| Kontrola po wdrożeniu | preview | required after §3 Phase 4 | zły SHA, wyłączony harmonogram, brak sekretu |

**PKO.** Ten sam zakup i dzień (Europe/Warsaw). Błąd względny ≤0,1% osobno dla kapitału i odsetek brutto. Zero wymaga 0,00 zł. Bez obserwacji PKO odbiór pozostaje otwarty.

**Aktualność.** Zmierz opóźnienie od publikacji do uwzględnienia CPI, również tuż po sprawdzeniu i przy pominięciu kolejnego przebiegu. Odbiór alertu S-08 po uzgodnionym oknie i potwierdzenie odzyskania nie dowodzą limitu 24 h (S-06, pytanie 3 roadmapy).

## 6. Cookbook Patterns

Na końcu każdej fazy dopisz lokalizację, nazewnictwo, przykład i polecenie uruchomienia.

### 6.1 Publikacja GUS
- Kontrakty i symulacje w Vitest (checked: 2026-12-28) mają nazwy `scripts/portfolio-jobs-*.test.mjs`. Przykłady to `scripts/portfolio-jobs-gus.test.mjs` (zwykła nazwa i `_2.csv`) oraz `scripts/portfolio-jobs-freshness.test.mjs` (pierwszy zgodny odczyt po zapisie). Dodaj plik do `cpiTests` w `vitest.config.ts`.
- Uruchom `npm run test:cpi -- --reporter=verbose` dla czasów symulacji i `npm run test:mutation:cpi` dla mutacji. Sprawdź `reports/mutation/cpi.html` i zakresy w `stryker.cpi.config.mjs`. Przekroczenie wykryte w symulacji nie zamyka S-06.
- Lokalna integracja i niepełny portfel pozostają do uzupełnienia po odbiorze kolejnych etapów zmiany `testing-cpi-freshness`.

### 6.2 Ukończenie wyceny
TBD — see §3 Phase 2. Niezależna kontrola braku uruchomienia, awarii przed zapisem i ponowienia.

### 6.3 Rocznica i PKO
TBD — see §3 Phase 3. Oddziel przypadki obliczeniowe F-01 od potwierdzonych, zanonimizowanych obserwacji PKO.

### 6.4 Wydanie preview
TBD — see §3 Phase 4. Odmowa obcemu kontu, zapis i ponowny odczyt właściciela, konfiguracja zadania po wdrożeniu.

## 7. What We Deliberately Don't Test

Decyzje właściciela z Q3 i Q5 obowiązują do zmiany założeń.

- Dostępność Cloudflare i Supabase obejmuje monitoring. Sprawdzaj własną integrację. Wróć do granicy po zmianie dostawcy.
- Pomijaj porównania wizualne i zrzuty ekranu. Sprawdzaj treść ostrzeżeń. Wróć przy wymaganiu zgodności wizualnej.
- Pomijaj izolowane testy prostych komponentów i funkcji pomocniczych, dopóki nie zawierają samodzielnej reguły biznesowej.
- Pomijaj wnętrza bibliotek i kod generowany. Wróć do zakresu po przejęciu utrzymania tych elementów.
- Pomijaj duże obciążenie przy użytku osobistym. Wróć przed udostępnieniem masowym.

## 8. Freshness Ledger

- Przegląd strategii (§1–§5) — 2026-12-28.
- Weryfikacja wersji narzędzi — 2026-12-28.
- Przegląd zastosowań AI — 2026-12-28.
- Uruchom `/10x-test-plan --refresh`, gdy zmieni się pierwsza trójka ryzyk, stos technologiczny lub wykluczenia §7 albo miną ponad trzy miesiące od sprawdzenia narzędzia.
