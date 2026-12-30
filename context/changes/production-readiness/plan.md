# AssetLedger — logowanie Google bez Cloudflare Access na produkcji — Implementation Plan

## Overview

Udostępnić produkcyjny adres aplikacji. Każdy użytkownik Google może założyć konto przez pierwsze logowanie i wejść do swojego portfela. Preview pozostaje za Cloudflare Access.

## Current State Analysis

W badaniu z 30.12.2026 produkcja zwracała 404, preview kierowało do Access. Supabase miał włączone Google, e-mail i rejestrację. Potwierdzono pierwsze przekierowanie do Google. Pełny powrót i dostęp nowych użytkowników wymagają próby. Dane CPI i katalogu mogą być nieaktualne.

## Desired End State

Anonimowy użytkownik widzi stronę startową z Sign In, a pod `/auth/signin` przycisk Continue with Google bez pośredniego logowania Cloudflare. Po powrocie z Google otwiera własny dashboard. Bez sesji nie odczyta portfela. Preview nadal wymaga Access.

### Key Discoveries

- `wrangler.jsonc:8–13,26–31` wyłącza adres produkcyjny i włącza osobny adres preview.
- `scripts/check-worker-build.mjs:17` i `scripts/release-production.mjs:245–248` odrzucają obecnie otwartą aplikację produkcyjną.
- `src/pages/auth/signin.astro:21–31`, `src/pages/auth/callback.ts:6–17` oraz `src/middleware.ts:39–49` zapewniają istniejący przepływ i ochronę dashboardu.

## What We're NOT Doing

Bez listy testerów, dodatkowego Access na produkcji, zmian metod logowania Supabase, aktualizacji pakietów, monitoringu, zmian UI, włączania zadań i odświeżania danych. Odbiór logowania nie zamyka S-06.

## Implementation Approach

Jedna gałąź i PR do master z konfiguracją, testami i instrukcją. Po scaleniu odebrać preview i osobno zatwierdzić publikację tego samego SHA. Faza 2 to odbiór operacyjny po PR. Sam zapis planu nie uruchamia wdrożenia.

## Critical Implementation Details

### State sequencing

Przed pierwszym wydaniem adres może być wyłączony. Przy kolejnych może już działać. Do chwili wdrożenia aplikacji porównywać stan routingu z zatwierdzonym odczytem, także po wdrożeniu zadań. Po wdrożeniu wymagać aktywnego adresu wyłącznie dla aplikacji.

## Phase 1: Dostęp do aplikacji

### Overview

Umożliwić publikację istniejącego ekranu logowania na właściwym hoście.

### Changes Required

#### 1. Konfiguracja i testy

**File**: `wrangler.jsonc`, `scripts/check-worker-build.mjs`, `scripts/preview-release.test.mjs`

**Intent**: Najpierw dodać test poprawnej produkcyjnej konfiguracji aplikacji z aktywnym workers.dev i potwierdzić obecną odmowę.

**Contract**: Ustawić główne `workers_dev: true` i wymagać go dla buildu aplikacji obu środowisk. Zachować ścisłe sprawdzanie nazwy, konta, originu i projektu Supabase. Bez alternatywnych tras, Version URLs ani zmian w preview i Workerze zadań.

#### 2. Kontrola działającej wersji

**File**: `scripts/release-production.mjs`, `scripts/release-production.test.mjs`

**Intent**: Obsłużyć pierwsze włączenie i kolejne wydania bez osłabiania kontroli zadań.

**Contract**: Najpierw przetestować przejścia zamknięta → otwarta i otwarta → otwarta. Uwzględnić flagę adresu aplikacji w porównaniu preflight i apply, przy odczycie po deploy oraz w końcowej kontroli pary. Zablokować nieoczekiwaną zmianę nawet przy tych samych ID. Zadania zawsze bez routingu, cronów i z JOBS_ENABLED=false. Zachować kontrolę migracji, wersji i zatwierdzenia właściciela.

#### 3. Instrukcja wydania

**File**: `context/deployment/deploy-plan.md` — publikacja aplikacji i wycofanie

**Intent**: Zapisać procedurę fazy 2 i rozróżnić publiczną stronę logowania od prywatnych danych.

**Contract**: Wskazać host produkcji, warunki przerwania i sposób wyłączenia wyłącznie produkcyjnego adresu aplikacji. Nie zmieniać polityki preview.

### Success Criteria

#### Automated Verification

- `npm run test:production-release` obejmuje oba przejścia, zmianę stanu w trakcie, zamknięty wynik i odmowę publicznych zadań.
- `npm run test:preview-release`, `npm run test:deployment` oraz `npm run test:auth` przechodzą.
- `npm run build` i `npm run check:worker-build -- production` potwierdzają docelową konfigurację aplikacji.

#### Manual Verification

- Przegląd zmian potwierdza zachowanie ochrony preview, prywatności zadań i dotychczasowych metod Auth.

**Implementation Note**: Po testach potwierdzić przegląd. Faza 2 wymaga scalenia PR, odbioru preview i osobnej zgody na publikację.

## Phase 2: Sprawdzenie logowania

### Overview

Potwierdzić rzeczywiste wejście nowego i powracającego użytkownika Google.

### Changes Required

#### 1. Wydanie i odbiór

**File**: `context/deployment/deploy-plan.md`, `scripts/release-production.mjs` — wykonanie procedury bez kolejnych zmian kodu

**Intent**: Opublikować zatwierdzone SHA i udokumentować wynik bez ujawniania danych kont.

**Contract**: Przed publikacją potwierdzić zewnętrznych odbiorców Google bez ograniczenia do testerów, poprawny klient i callback Supabase, włączoną rejestrację, produkcyjny Site URL i powrót do aplikacji. Jeśli konfiguracja blokuje użytkowników, wstrzymać publikację i wskazać konkretną przeszkodę. Sprawdzić brak reguły Access obejmującej produkcję. Nie wyłączać współdzielonej ochrony preview.

Z czystego checkoutu użyć `npm run --silent release:production -- <URL-komentarza-odbioru>` z potwierdzeniem właściciela i dla nieotagowanej pary z `--baseline <plik>` zweryfikowanym w logach. Porównać obie wersje preview, migracje, docelową konfigurację i dry-run. Po zgodzie wykonać tę samą komendę z `--apply <zatwierdzony-plan>`. Przy rozbieżności przerwać. Wynik powiązać z SHA i ID obu Workerów w zapisie odbioru poza checkoutem.

### Success Criteria

#### Automated Verification

- Skrypt wydania potwierdza zgodność SHA i obu wersji z planem oraz wyłączone zadania.
- Próby HTTP bez sesji potwierdzają 200 na produkcyjnym /auth/signin, przekierowanie /dashboard do logowania, 401 na /api/purchases i przekierowanie preview do Access.

#### Manual Verification

- Nowe konto Google spoza wcześniejszej listy testerów otwiera własny dashboard bez ekranu Cloudflare i zachowuje sesję po odświeżeniu.
- Po wylogowaniu portfel jest niedostępny, ponowne wejście Google przywraca ten sam portfel, a drugie konto nie widzi danych pierwszego.

**Implementation Note**: Właściciel potwierdza rzeczywiste logowanie. Przy błędzie zamknąć adres aplikacji, sprawdzić brak dostępu i zachowanie Access na preview. Przy częściowym wdrożeniu sprawdzić schemat i przywrócić zgodną parę bez automatycznego cofania migracji. Powtórzyć odbiór po poprawce.

## Testing Strategy

### Unit Tests

- Osobne przypadki dla konfiguracji aplikacji i zadań, w tym niewłaściwy host, projekt, dodatkowa trasa i aktywne Version URLs.

### Integration Tests

- Wykorzystać istniejące atrapy wydania i lokalne `npm run test:rls:local` przed publikacją. Sprawdzić izolację na rozróżnialnych danych testowych.
- Bez cookies i bez automatycznego śledzenia przekierowań sprawdzić oba hosty na /, /auth/signin, /dashboard, /api/purchases i /auth/callback. Preview ma prowadzić do Access, produkcja nigdy do Access. Callback bez kodu nie tworzy sesji.

### Manual Testing Steps

1. W czystym profilu otworzyć https://asset-ledger.wstejka-936.workers.dev/auth/signin i wybrać Google.
2. Sprawdzić powrót przez Supabase do /auth/callback, następnie /dashboard i odświeżenie. Nie utrwalać kodu OAuth, cookies ani adresu konta.
3. Wylogować się, sprawdzić odmowę, zalogować ponownie i porównać z drugim kontem w osobnej sesji.

## Performance Considerations

Bez nowych zapytań w ścieżce logowania. Kontrole routingu wykorzystują obecny odczyt stanu Workera.

## Migration Notes

Zmiana nie wymaga migracji bazy. Zachować standardową kontrolę oczekujących migracji dla wydawanego SHA.

## References

- [Badanie i stan środowisk](research.md)
- [Proces wydania](../../deployment/deploy-plan.md)
- [Pierwsza para Workerów](../preview-first-release-pipeline/plan.md#L226-L230)
- [Odczyt konfiguracji](../../../scripts/release-production.mjs#L227-L255)

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles.

### Phase 1: Dostęp do aplikacji

#### Automated

- [x] 1.1 `npm run test:production-release` obejmuje oba przejścia, zmianę stanu w trakcie, zamknięty wynik i odmowę publicznych zadań. — da37949
- [x] 1.2 `npm run test:preview-release`, `npm run test:deployment` oraz `npm run test:auth` przechodzą. — da37949
- [x] 1.3 `npm run build` i `npm run check:worker-build -- production` potwierdzają docelową konfigurację aplikacji. — da37949

#### Manual

- [x] 1.4 Przegląd zmian potwierdza zachowanie ochrony preview, prywatności zadań i dotychczasowych metod Auth. — da37949

### Phase 2: Sprawdzenie logowania

#### Automated

- [ ] 2.1 Skrypt wydania potwierdza zgodność SHA i obu wersji z planem oraz wyłączone zadania.
- [ ] 2.2 Próby HTTP bez sesji potwierdzają 200 na produkcyjnym /auth/signin, przekierowanie /dashboard do logowania, 401 na /api/purchases i przekierowanie preview do Access.

#### Manual

- [ ] 2.3 Nowe konto Google spoza wcześniejszej listy testerów otwiera własny dashboard bez ekranu Cloudflare i zachowuje sesję po odświeżeniu.
- [ ] 2.4 Po wylogowaniu portfel jest niedostępny, ponowne wejście Google przywraca ten sam portfel, a drugie konto nie widzi danych pierwszego.
