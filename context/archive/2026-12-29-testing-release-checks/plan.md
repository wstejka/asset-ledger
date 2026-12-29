# Kontrole przed wydaniem — plan implementacji

## Overview

Faza 4 [planu testów](../../foundation/test-plan.md) obejmuje ryzyka #1–#5. Jedna krótka faza implementacji połączy istniejące testy lokalne i opisze osobne warunki odbioru wydania. Złożoność jest niska.

## Current State Analysis

Na `167feb6` sześć poleceń wykonanych kolejno 29.12.2026 przeszło w 5,6 s łącznie po instalacji zależności. To pomiar wyjściowy. Skrót npm jeszcze nie istnieje.

| Polecenie po `npm run` | Testy | Co sprawdza |
| --- | ---: | --- |
| `test:bonds` | 64 | Kwoty, odsetki, rocznice i zaokrąglenia |
| `test:purchases:unit` | 20 | Sesja, próba podmiany właściciela, zapis i odczyt z atrapą bazy |
| `test:portfolio-jobs:unit` | 49 | CPI i sygnał po zapisie, 31 testów Vitest i 18 Node |
| `test:preview-release` | 13 | Cel publikacji, zmiana SHA i częściowe wdrożenie w symulacji |
| `test:portfolio-ui` | 30 | Odświeżanie listy, sumy i niepełne wyceny |
| `test:deployment` | 8 | Rozdzielenie środowisk i wymagane ustawienia |
| **Razem** | **184** | Liczba wyjściowa, bez blokowania przyszłych rozszerzeń |

## Desired End State

Deweloper uruchamia `npm run test:release:quick` z katalogu projektu. Widzi nazwę pierwszego zestawu z błędem i może powtórzyć go osobno. Po sukcesie §6.4 wskazuje, jakie dowody pozostają do zebrania dla danego wydania.

### Key Discoveries

- [Workflow PR](../../../.github/workflows/pr-checks.yml) uruchamia już trzy z tych poleceń bezpośrednio, a `test:deployment` przez `verify:cloudflare`. Ponowne uruchomienie całego skrótu w CI dublowałoby pracę.
- [Testy API](../../../scripts/purchase-api.test.mjs#L124-L172) nie rozstrzygają izolacji w bazie. [Test RLS](../../../scripts/test-rls.mjs#L41-L104) sprawdza dwa konta i stan danych właściciela po odmowie.
- [Publikacja preview](../../../scripts/release-preview.mjs#L62-L77) sprawdza obie wersje. Konfigurację zadań określają [ustawienia preview](../../../workers/jobs/wrangler.jsonc#L18-L28) i walidacja aktywnej wersji. Starszy opis wyłączonego harmonogramu w AGENTS.md nie odpowiada obecnej konfiguracji preview.

## What We're NOT Doing

Bez nowych bibliotek, nowych testów powielających istniejące przypadki, zmian CI, kodu aplikacji i reguł §5. Ta zmiana nie uruchamia wdrożenia, usług zewnętrznych, Dockera ani sesji przeglądarkowej. Odbiory S-08 i PKO pozostają otwarte.

## Implementation Approach

Wprowadź jeden skrót npm. Kontrole wymagające infrastruktury pozostają osobne i obowiązkowe według §5. Rozróżnij wynik lokalny od decyzji o dopuszczeniu konkretnego wydania.

## Phase 1: Szybka komenda i lista kontroli wydania

### Overview

Połącz sześć zestawów i uzupełnij instrukcję dla osoby wydającej aplikację.

### Changes Required

#### 1. Polecenie lokalne

**File** — `package.json`, sekcja `scripts`.

**Intent** — Uprościć codzienną weryfikację i zachować komunikaty istniejących testów.

**Contract** — `test:release:quick` wywołuje kolejno po jednym `npm run` dla każdego wiersza tabeli, w podanej kolejności, z użyciem `&&`. Pierwszy błąd kończy polecenie kodem różnym od zera. Bez równoległego uruchamiania, dodatkowego runnera i ponownego wywołania `test:cpi`.

#### 2. Instrukcja i stan kontroli

**File** — `context/foundation/test-plan.md`, wiersz 4 w §3 i §6.4.

**Intent** — Pokazać sposób powtórzenia testów i wskazać brakujące dowody odbioru.

**Contract** — Wpisz ścieżkę zmiany i status `implementing` podczas prac. Zastąp TBD w §6.4 poleceniami, przykładem ponowienia pojedynczego zestawu, zmierzonym czasem i wynikiem. Dodaj poniższą listę odbioru. Przy każdym braku dowodu pozostaw wynik „niezweryfikowane”. Nie oznaczaj całej fazy 4 jako zakończonej wyłącznie na podstawie skrótu.

### Success Criteria

#### Automated Verification

- `npm run test:release:quick` uruchamia sześć zestawów po jednym razie w ustalonej kolejności i kończy się powodzeniem.
- `git diff --check` przechodzi bez błędów.

#### Manual Verification

- Kontrolowana awaria drugiego zestawu w tymczasowej kopii daje niezerowy kod i zatrzymuje przebieg przed trzecim zestawem.
- §3 i §6.4 zawierają ścieżkę, wynik, czas, sposób ponowienia i oddzielną listę wymaganych dowodów wydania.

## Testing Strategy

### Unit Tests

Uruchom skrót z katalogu projektu albo `npm --prefix asset_ledger run test:release:quick` z `repos_priv`. W razie błędu powtórz wskazany zestaw, np. `npm run test:portfolio-ui`. Oceniaj status każdego procesu, a liczbę testów traktuj jako informację.

### Integration Tests

Lista odbioru konkretnego wydania do umieszczenia w §6.4, poza codziennym skrótem:

1. Potwierdź wymagane wyniki CI z §5, w tym `verify:cloudflare`. Dla tego samego SHA zachowaj wynik `test:bonds` ze skrótu. Uruchom osobno `npm run test:bonds:workerd`, `npm run test:portfolio-jobs:local` zgodnie z §6.1 oraz `npm run test:rls:local` z lokalnym Supabase. Obce konto nie widzi i nie zmienia zakupu, właściciel odczytuje niezmienione dane.
2. Po publikacji porównaj SHA i identyfikatory aktywnych wersji app i jobs z `PREVIEW_RELEASE_RECEIPT`. Sprawdź `JOBS_ENABLED=true`, jedyny cron `0 2 * * *` UTC i obecność `SUPABASE_JOB_JWT` typu `secret_text` bez odczytu wartości. Obecność sekretu nie potwierdza wykonania zadania.
3. Na stabilnym preview zaloguj się kontem testowym, zapisz jeden zakup, odśwież stronę i sprawdź pojedynczy wpis oraz zgodność sum kapitału i odsetek z listą. Ponownie porównaj wersje. Po zmianie wersji powtórz odbiór z nowym potwierdzeniem. Zapisuj SHA, datę, wynik i odnośnik do dowodu bez sekretów i danych prywatnych.

### Manual Testing Steps

W pustym katalogu tymczasowym skopiuj wyłącznie definicję skrótu do minimalnego `package.json`. Pod tą samą szóstką nazw podstaw polecenia wypisujące nazwę. Drugie kończy się kodem 1. Sprawdź kolejność pierwszych dwóch i brak pozostałych. Odczytaj §6.4 i porównaj z §5.

## Performance Considerations

Cel to mniej niż 10 s po instalacji, bez sztywnego limitu w testach. Zmierz czas całej komendy, łącznie z narzutem npm.

## Migration Notes

Bez migracji. Użyj Node.js z `.nvmrc` i istniejących zależności. Przy pierwszym uruchomieniu wykonaj `npm ci`.

## References

- [Zakres zmiany](change.md) i [skrypty npm](../../../package.json)
- [Odbiór wersji preview](../../deployment/deploy-plan.md#record-preview-acceptance)
- [Kontrola powiązań i harmonogramu](../../../scripts/release-preview.mjs#L101-L189)

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles.

### Phase 1: Szybka komenda i lista kontroli wydania

#### Automated

- [x] 1.1 `npm run test:release:quick` uruchamia sześć zestawów po jednym razie w ustalonej kolejności i kończy się powodzeniem. — d8d091f
- [x] 1.2 `git diff --check` przechodzi bez błędów. — d8d091f

#### Manual

- [x] 1.3 Kontrolowana awaria drugiego zestawu w tymczasowej kopii daje niezerowy kod i zatrzymuje przebieg przed trzecim zestawem. — d8d091f
- [x] 1.4 §3 i §6.4 zawierają ścieżkę, wynik, czas, sposób ponowienia i oddzielną listę wymaganych dowodów wydania. — d8d091f
