# Test Plan

> Phased test rollout for this project. Strategy is frozen at the top
> (§1–§5); cookbook patterns at the bottom (§6) fill in as phases ship.
> Read before writing any new test.
>
> Refresh: re-run `/10x-test-plan --refresh` when stale (see §8).
>
> Last updated: 2026-12-29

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
| 5 | Osoba bez sesji lub drugi użytkownik odczytuje lub zmienia cudzy zakup. Usunięcie dotyczy cudzej lub zmienionej pozycji. | High | Medium | PRD FR-001, FR-009, archiwum S-03, `supabase/migrations/` (11/60 dni) |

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
| 1 | Aktualność CPI | Rozpoznać poprawny CSV, odrzucić błędne dane i ujawnić braki | #1, #4 | kontrakt, integracja | complete | `context/archive/2026-12-28-testing-cpi-freshness/` |
| 2 | Monitoring wycen | Wykryć brak zapisu i powrót do działania (S-08) | #2, #1 | integracja, odbiór alertu | complete | `context/archive/2026-12-29-testing-valuation-monitoring/` |
| 3 | Zgodność z PKO | Wykryć różnice na granicy okresów | #3 | jednostkowe, referencyjne | complete | `context/archive/2026-12-29-testing-pko-comparison/` |
| 4 | Kontrole przed wydaniem | Chronić wyceny, harmonogram i prywatność | #1–#5 | CI, integracja, e2e | complete | `context/archive/2026-12-29-testing-release-checks/` |

Wyniki fazy 1 zawiera sekcja [Progress](../archive/2026-12-28-testing-cpi-freshness/plan.md#progress).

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

1. W katalogu projektu użyj wersji Node.js z `.nvmrc` i zainstaluj zależności przez `npm ci`. Uruchom `npm run test:portfolio-jobs:unit`. Czasy symulacji pokaże `npm run test:cpi -- --reporter=verbose`.
2. Uruchom lokalny Docker z gniazdem Unix. Pozostaw wolne porty 55421 i 55422. Wykonaj `npm run test:portfolio-jobs:local` bez równoległych przebiegów. Zostaw `ASSET_LEDGER_TEST_SUPABASE_URL` nieustawioną lub użyj wyłącznie `http://127.0.0.1:55421`.
3. Skrypt `scripts/isolated-cpi-supabase.mjs` odczytuje `API_URL`, `ANON_KEY`, `SERVICE_ROLE_KEY` i `JWT_SECRET` z lokalnego `supabase status`. Sam przygotowuje `SUPABASE_URL`, `SUPABASE_KEY` i krótkotrwały `SUPABASE_JOB_JWT` dla workera. Nie wpisuj sekretów ręcznie.
4. `scripts/test-portfolio-jobs.mjs` uruchamia kolejno dwie puste bazy. Przed pierwszym startem skrypt skraca historię w kopii migracji do 2026-09 i przelicza wersję. W pierwszej bazie zegary zadań SQL, workera i odczytów awarii oraz odzyskania są przesunięte na 20.12.2026. Skrypt sam ustawia `TEST_JOB_OFFSET_MS`. Druga baza korzysta z domyślnej historii do 2026-10 i rzeczywistego dnia warszawskiego. EDO1124 zakończyła naliczanie w 2024 r., więc jej wycena nie wymaga nowszego CPI. W obu bazach próba publikacji za wczoraj musi zostać odrzucona. Po każdej próbie skrypt zatrzymuje jednorazowy projekt przez `stop --no-backup` i usuwa katalog tymczasowy. Aby odtworzyć obie bazy, powtórz polecenie lokalne.

**#1 — nazwa i czas.** W `scripts/portfolio-jobs-gus.test.mjs` zwykły CSV i `_2.csv` osobno dają indeks 103,5 za październik 2026 dla okresu od grudnia. Przy CSV 103,6 obowiązuje datowany komunikat 103,5, a różnica trafia do logu. W `scripts/portfolio-jobs-freshness.test.mjs` od symulowanej publikacji do sprawdzenia mija 23 h 59 min 59 s. Pomiar kończy pierwszy zgodny odczyt CPI i wycen po zapisie. Dokładnie 24 h mieści się w limicie, 24 h 1 s i 48 h po pominięciu przebiegu przekraczają go. Błąd zapisu pozostawia wynik bez potwierdzenia. Symulacja wykrywa przekroczenie, ale nie gwarantuje terminu na produkcji. [Pytanie 3 roadmapy](roadmap.md#open-roadmap-questions) nadal blokuje S-06.

**#4 — ochrona historii i brak odsetek.** Konflikt wrześniowego komunikatu daje `invalid_source` i `failed`. CPI oraz zapisane wyceny pozostają bez zmian. Przed ponowieniem dashboard ostrzega o użyciu ostatniego zatwierdzonego CPI. Po sukcesie ostrzeżenie znika. Październik aktywuje nową wersję tylko w pierwszej bazie. W `scripts/daily-cpi-http.mjs` PATCH, zapis i GET dla EDO1235 z 12.12.2026 potwierdzają 200,00 PLN kapitału, `missing_cpi` i odsetki `null`. W odczycie z 12.01.2027 sama EDO0136 daje „Odsetki niedostępne”. Portfel mieszany pokazuje 400,00 PLN kapitału, 0,60 PLN odsetek, „Wynik niepełny” i jeden brak. Dostępne 0,00 PLN pozostaje liczbą.

**Rozszerzanie.** Nowe testy Vitest (checked: 2026-12-28) nazwij `scripts/portfolio-jobs-*.test.mjs` i dodaj do `cpiTests` w `vitest.config.ts`. Odpowiedzi GUS są w `scripts/fixtures/portfolio-jobs-gus.ts`. Dla mutacji sprawdź zakres w `stryker.cpi.config.mjs`, uruchom `npm run test:mutation:cpi` i przejrzyj `reports/mutation/cpi.html`.

### 6.2 Ukończenie wyceny
TBD — see §3 Phase 2. Niezależna kontrola braku uruchomienia, awarii przed zapisem i ponowienia.

### 6.3 Rocznica i PKO

**Testy obliczeniowe.** Uruchom `npm run test:bonds` z katalogu projektu. 29.12.2026 przeszły 64 z 64 testów w 0,56 s dla całej komendy po instalacji zależności. Dla EDO0234, ROS0230 i ROD0236 sprawdzamy osobno kapitał i odsetki brutto na 31 stycznia, 1 i 2 lutego 2025 r. Trzy rocznice pochodzą z F-01. Sześć sąsiednich wycen sprawdza też, że dopiero po rocznicy silnik pobiera CPI za grudzień 2024 z publikacji styczniowej (104,7). Dodatkowa próba z syntetycznym indeksem 104,0 wykrywa pominięcie kapitalizacji EDO po różnicy jednego grosza.

**Odbiór PKO pozostaje otwarty (0/9).** Dwie historyczne obserwacje nie obejmują badanych dni względem rocznic zakupów. Dla każdej serii porównuj ten sam zakup w dniach −1, 0 i +1 względem jego rocznicy w Europe/Warsaw. Sprawdź nominał oraz odsetki brutto (wartość aktualna minus nominał) osobno według §5. Brak wyniku nie oznacza zera. Zapisuj tylko anonimowe wyniki i liczbę porównań.

### 6.4 Wydanie preview

**Szybkie testy lokalne.** W katalogu projektu uruchom `npm run test:release:quick`. Z katalogu nadrzędnego użyj `npm --prefix asset_ledger run test:release:quick`. Przy pierwszym uruchomieniu zainstaluj zależności przez `npm ci` w projekcie. Po instalacji testy działają bez Dockera, sieci i przeglądarki.

Skrót w [package.json](../../package.json) uruchamia kolejno `test:bonds`, `test:purchases:unit`, `test:portfolio-jobs:unit`, `test:preview-release`, `test:portfolio-ui` i `test:deployment`. Pierwszy błąd zatrzymuje przebieg. Powtórz wskazany zestaw, np. `npm run test:portfolio-ui`, a po poprawce uruchom ponownie całość.

29.12.2026 na Node.js 26.13.0 przeszły 184 ze 184 testów w 6,02 s dla całej komendy. W osobnej próbie w kopii tymczasowej wymuszony błąd drugiego zestawu zakończył polecenie kodem 1. Pozostałe cztery zestawy nie wystartowały.

**Odbiór konkretnego wydania.** Dla każdego punktu zapisz SHA, datę, wynik i odnośnik do dowodu bez sekretów lub danych prywatnych. Brak dowodu oznacz jako „niezweryfikowane”. Poniższe kontrole wykraczają poza sam szybki przebieg.

| Kontrola | Warunek odbioru | Stan po szybkim przebiegu |
|---|---|---|
| CI | Potwierdź wszystkie wymagane wyniki z §5, w tym `verify:cloudflare`, dla właściwej rewizji. | Niezweryfikowane |
| Wyceny i zapis | Dla tego samego SHA zachowaj wynik `test:bonds` ze skrótu. Uruchom `npm run test:bonds:workerd` oraz `npm run test:portfolio-jobs:local` według §6.1. Sprawdź zapis i ponowienie. | Niezweryfikowane |
| Izolacja kont | Uruchom `npm run test:rls:local` z lokalnym Supabase. Obce konto nie widzi ani nie modyfikuje zakupu. Właściciel ponownie odczytuje niezmienione dane. | Niezweryfikowane |
| Wersje i zadania na preview | W [potwierdzeniu wydania](../deployment/deploy-plan.md#record-preview-acceptance) `PREVIEW_RELEASE_RECEIPT` sprawdź SHA i identyfikatory wersji względem aktywnych Workerów app i jobs. Sprawdź `JOBS_ENABLED=true`, jedyny cron `0 2 * * *` UTC i obecność `SUPABASE_JOB_JWT` typu `secret_text` bez odczytu wartości. Obecność sekretu nie potwierdza wykonania zadania. | Niezweryfikowane |
| Pełny przebieg na preview | Na stabilnym preview zaloguj się kontem testowym, zapisz jeden zakup i odśwież stronę. Sprawdź, czy zakup występuje raz, a sumy kapitału i odsetek odpowiadają liście. Ponownie porównaj obie aktywne wersje z potwierdzeniem. Jeśli uległy zmianie, powtórz odbiór z nowym potwierdzeniem. | Niezweryfikowane |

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
