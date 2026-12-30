# Usuwanie zakupu obligacji w AssetLedger — Implementation Plan

## Overview

Właściciel portfela może trwale usunąć omyłkowo dodany zakup. To domyka CRUD dla 10xBuilder. Operacja dotyczy wpisu w ewidencji i nie wywołuje dyspozycji finansowej.

## Current State Analysis

Na `a3f1df8` lista obsługuje edycję i filtr dat, a API udostępnia GET, POST i PATCH. Supabase zezwala właścicielowi na DELETE. Aplikacja nie oferuje tej akcji. Warstwa serwisowa typuje jedynie RPC, a test Playwright oczekuje zakupu w bazie po zakończeniu scenariusza.

## Desired End State

Użytkownik wybiera „Usuń” przy jednej pozycji i potwierdza jej dane. Po operacji wpis znika również po przeładowaniu, pozostałe zakupy są bez zmian, a podsumowanie odpowiada całemu portfelowi. Zmiana zakupu w międzyczasie wymaga ponownego wyboru i potwierdzenia.

### Key Discoveries:

- `supabase/migrations/20261117190000_create_purchases.sql:17-38` nadaje authenticated prawo DELETE i ogranicza je przez RLS do właściciela.
- `supabase/migrations/20261120190000_edit_purchase_with_valuation.sql:51-75,288` udostępnia revision zmienianą przy edycji danych. Samo odświeżenie wyceny nie unieważnia potwierdzenia.
- `src/lib/portfolio-client.ts:183-225` może pominąć zwykłe odświeżenie podczas odczytu. `src/components/portfolio/PurchaseList.tsx:39-55` przechowuje filtr lokalnie.
- `tests/e2e/purchase-fixture.ts:17-54` szuka jednego rekordu przed sprzątaniem. Zachować tę gwarancję dla testu trwałości.

## What We're NOT Doing

Bez usuwania grupowego, częściowej sprzedaży, kosza, przywracania, osobnej historii identyfikatorów, migracji, zmian algorytmu wyceny i wdrożeń. Po usunięciu znika też klucz submissionId. Spóźnione ponowienie pierwotnego POST może utworzyć nowy wpis z innym ID. Właściciel zaakceptował to ograniczenie.

## Implementation Approach

Użyć klienta Supabase z bieżącej sesji i jednego warunkowego DELETE. Porównać ID i rewizję widoczną przy otwarciu okna. Brak dopasowania daje wspólną odpowiedź, a nowy odczyt własnego portfela pozwala rozpoznać zmianę wpisu. Każda faza zaczyna się od testu zachowania, który przed implementacją ma zawieść z oczekiwanej przyczyny. Osobny commit na fazę na `feat/delete-bond-purchase`, jeden PR do master po obu fazach.

## Critical Implementation Details

Nie zastępować zapamiętanej rewizji nowszą po powrocie do karty. Sprawdzenie wersji osobnym SELECT przed bezwarunkowym DELETE zostawia okno na równoległą edycję. Przerwany odczyt ani brak pozycji w przefiltrowanej liście nie potwierdzają usunięcia.

## Phase 1: API i ochrona danych

### Overview

Opisać wymaganie, wykazać brak operacji testem i umożliwić bezpieczne usunięcie jednej wersji własnego zakupu.

### Changes Required:

#### 1. Wymaganie i testy kontraktu

**File**: `context/foundation/prd.md`, `context/foundation/test-plan.md`, `src/lib/purchase-delete.test.ts`, `scripts/purchase-integration-worker.mjs`

**Intent**: Ująć w PRD usuwanie jako FR-009 i rozszerzyć ryzyko nr 5 o cudzy lub zmieniony zakup. Zacząć od próby DELETE w lokalnym workerd i sprawdzić, że przed zmianą trasa nie zwraca oczekiwanego sukcesu.

**Contract**: W lokalnym scenariuszu baseline użyć odrębnych syntetycznych wpisów i dwóch sesji. Sprawdzić stan bazy po odmowie, zmianie wersji, sukcesie i ponowieniu. Zachować istniejące liczebności danych testowych. Nowe testy jednostkowe uruchamia Vitest.

#### 2. Operacja bazodanowa

**File**: `src/lib/services/purchases.ts`, `src/lib/purchase-validation.ts`

**Intent**: Usunąć tylko wybraną wersję zakupu bez pobierania katalogu ani CPI.

**Contract**: Dla DELETE zapewnić wąski typ klienta z dostępem do tabeli obok obecnego interfejsu RPC. Bez klucza serwisowego. RLS oraz predykaty id i revision obowiązują w jednym poleceniu. Sukces wymaga dokładnie jednego zwróconego ID zgodnego z żądaniem. Pusty wynik bez błędu oznacza brak dopasowania. Błąd bazy lub niezgodny wynik wymaga zachowania przyczyny w bezpiecznej diagnostyce.

#### 3. Trasa HTTP

**File**: `src/pages/api/purchases/[id].ts`, `src/lib/purchase-api.ts`

**Intent**: Rozszerzyć istniejącą trasę PATCH o DELETE z tymi samymi zabezpieczeniami zapisu.

**Contract**: `DELETE /api/purchases/:id`, UUID bez query, ścisły JSON z jednym polem `expectedRevision` (UUID). Wszystkie odpowiedzi JSON z private, no-store. Brak sesji 401, obcy lub brakujący Origin 403, zły typ treści 415, błędna ścieżka w obsłużonej trasie lub dane 400. Sukces 200 z `{ purchaseId }`. Cudzy, nieistniejący, już usunięty lub zmieniony wpis zwraca identyczne 404 `purchase_not_found`. Niepewny wynik 500 `write_uncertain`. Zachować przyczynę awarii bez ujawniania danych portfela, cookies ani tokenów.

### Success Criteria:

#### Automated Verification:

- `npm run test:vitest` sprawdza walidację, autoryzację, odpowiedzi i błędy DELETE.
- `npm run test:purchases:local` potwierdza w workerd i Supabase usunięcie tylko wskazanej wersji, odmowę dla obcego konta i brak skutku powtórki.
- `npm run test:rls:local` oraz `npm run test:purchases:unit` potwierdzają izolację i dotychczasowe kontrakty.
- `npm run verify:cloudflare` przechodzi po dodaniu trasy.

#### Manual Verification:

- W wynikach lokalnej integracji potwierdź, że próba z nieaktualną rewizją pozostawiła zmieniony zakup i drugi podobny wpis.

**Implementation Note**: Po automatach pokaż wynik kontroli i poczekaj na odbiór fazy przed rozpoczęciem fazy 2.

## Phase 2: Interfejs i test E2E

### Overview

Dodać potwierdzenie i pokazać wiarygodny stan portfela po operacji, także przy utracie odpowiedzi.

### Changes Required:

#### 1. Test użytkownika i sprzątanie

**File**: `tests/e2e/portfolio-delete.spec.ts`, `tests/e2e/purchase-fixture.ts`, `tests/e2e/e2e-quality-rules.md`

**Intent**: Najpierw wykazać brak przycisku na utworzonym zakupie. Test odróżnia efekt aplikacji od sprzątania po teście.

**Contract**: Wariant dla usuwania śledzi każdy własny submissionId i ID. Potwierdza brak usuniętych wpisów przed sprzątaniem, również przez odczyt bazy. Po awarii sprząta tylko pozostałe własne dane scenariusza. Zachować ścisły test jednego istniejącego wpisu dla portfolio-edo1124. Wyłącznie lokalne konto E2E.

#### 2. Wybór i potwierdzenie

**File**: `src/components/portfolio/PurchaseList.tsx`, `Portfolio.tsx` i nowy `DeletePurchaseDialog.tsx` w tym samym katalogu

**Intent**: Przycisk „Usuń” obok „Edytuj” otwiera dostępne okno z emisją, datą zakupu, liczbą sztuk, kapitałem i ostrzeżeniem o nieodwracalności.

**Contract**: Zapamiętać wybrany wpis i wersję. Domyślny fokus na „Anuluj”, Escape anuluje przed wysłaniem, „Usuń trwale” wysyła jedno żądanie. Wykluczyć równoległy formularz i ponowne wysłanie. Po anulowaniu przywrócić fokus na przycisk, po zniknięciu wiersza na nagłówek listy. Obsłużyć telefon i klawiaturę.

#### 3. Wynik i odświeżanie

**File**: `src/lib/portfolio-client.ts`, `src/components/hooks/usePortfolio.ts`, `src/components/portfolio/Portfolio.tsx`, `src/lib/portfolio-delete.test.ts`

**Intent**: Po operacji zastąpić wcześniejszy odczyt świeżą pełną listą. Zachować zamontowany filtr dat i dotychczasowe liczenie sum.

**Contract**: Tylko 200 z właściwym ID potwierdza sukces. Po 404 zamknąć okno i wymusić odczyt. Jeśli ID pozostało ze zmienioną wersją, wyjaśnić zmianę i wymagać nowego wyboru. Przy braku wpisu pokazać jego niedostępność. Przy utracie odpowiedzi, błędzie 500 lub wadliwym sukcesie sprawdzić pełną listę bez automatycznego ponowienia DELETE. Informować o zaobserwowanym stanie bez przypisywania sobie niepotwierdzonego sukcesu. Przy błędzie GET oznaczyć stary widok, zablokować ponowne akcje na nim i umożliwić „Ponów odczyt”. Zachować informację o potwierdzonym DELETE. Przy 401 ukryć dane i skierować do logowania. Przy innych odmowach pokazać błąd bez zmiany salda. Raportować przyczyny awarii bez danych prywatnych.

### Success Criteria:

#### Automated Verification:

- `npm run test:vitest` i `npm run test:portfolio-ui` sprawdzają konflikty, utratę odpowiedzi, błąd odczytu, sesję i wyścig odświeżeń.
- `npm run test:e2e` potwierdza anulowanie, usunięcie wybranego wpisu, poprawne sumy po przeładowaniu i pusty portfel po usunięciu ostatniej pozycji.
- `npm run verify:cloudflare` przechodzi z nowym interfejsem.

#### Manual Verification:

- Na wąskim ekranie i klawiaturą sprawdź dane okna, anulowanie, powrót fokusu oraz zachowanie filtra po usunięciu.
- W dwóch kartach zmień zakup z 2 na 20 sztuk i potwierdź, że stare okno nie usuwa zmienionego wpisu.

**Implementation Note**: Przed zamknięciem pokaż wyniki i uzyskaj potwierdzenie ręcznego odbioru.

## Testing Strategy

### Unit Tests:

- Sprawdzić brak mutacji przy błędnych żądaniach, pusty wynik, niezgodne ID i awarię Supabase. Nie wymagać dostępnej wyceny do usunięcia.
- Zweryfikować jeden DELETE przy podwójnym kliknięciu, brak sukcesu po nieudanym GET bez potwierdzenia DELETE i wykluczenie spóźnionego odczytu. Rozróżnić pusty filtr od pustego portfela.

### Integration Tests:

- workerd z lokalnym Supabase sprawdza identyczne odpowiedzi dla obcego, brakującego i zmienionego ID, wygaśnięcie sesji, Origin i zachowanie danych po błędzie. Po zmianie rewizji usunięcie udaje się dopiero z aktualną wersją.
- Playwright dodaje dwa zakupy EDO1124 z 15.11.2014, po 1 i 2 sztuki, stawka 6,5%, marża 1,25%. Przed usunięciem kapitał 300,00 PLN i odsetki 226,65 PLN. Anulowanie nie wysyła DELETE. Po usunięciu jednej sztuki jako całego pierwszego wpisu pozostaje drugi wpis z 200,00 PLN i 151,10 PLN, także po przeładowaniu. Po usunięciu ostatniego wpisu obie sumy wynoszą 0,00 PLN.

### Manual Testing Steps:

1. Obejrzyj raport integracji z fazy 1 dla konfliktu wersji i podobnych zakupów.
2. Na lokalnych danych ustaw filtr obejmujący jeden z dwóch różnych dni. Anuluj, następnie usuń jedyny widoczny wpis. Zakres pozostaje pusty, podsumowanie nadal obejmuje drugi dzień.
3. Otwórz potwierdzenie dla 2 sztuk, w drugiej karcie zapisz 20. Wróć i spróbuj zatwierdzić. Sprawdź aktualne dane i konieczność nowego wyboru.

## Performance Considerations

Jedna warunkowa mutacja po kluczu głównym i wymuszony odczyt portfela. Wykorzystać obecny mechanizm anulowania starych odczytów i obsługi zmiany dnia. Bez dodatkowego pobierania CPI w DELETE.

## Migration Notes

Bez migracji bazy. Przed testami przygotować zależności w worktree, lokalne Supabase i konfigurację Playwright. Wycofać najpierw interfejs, potem trasę. Wycofanie kodu nie przywróci usuniętych danych.

## References

- [Opis zmiany](change.md), [PRD](../../foundation/prd.md), [plan testów](../../foundation/test-plan.md).
- `src/lib/purchase-api.ts:44-62,132-158`, `src/lib/services/purchases.ts:24-32`, `scripts/purchase-integration-worker.mjs:174-213`.
- `src/components/portfolio/Portfolio.tsx:44-60,112-139`, `src/lib/portfolio-summary.ts:8-30`, `tests/e2e/portfolio-edo1124.spec.ts:7-56`.
- `supabase/migrations/20261121153000_guard_valuation_freshness.sql:37-75` chroni publikację dzienną przed zmianą zestawu zakupów.

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles.

### Phase 1: API i ochrona danych

#### Automated

- [x] 1.1 `npm run test:vitest` sprawdza walidację, autoryzację, odpowiedzi i błędy DELETE. — 8efae64
- [x] 1.2 `npm run test:purchases:local` potwierdza w workerd i Supabase usunięcie tylko wskazanej wersji, odmowę dla obcego konta i brak skutku powtórki. — 8efae64
- [x] 1.3 `npm run test:rls:local` oraz `npm run test:purchases:unit` potwierdzają izolację i dotychczasowe kontrakty. — 8efae64
- [x] 1.4 `npm run verify:cloudflare` przechodzi po dodaniu trasy. — 8efae64

#### Manual

- [x] 1.5 W wynikach lokalnej integracji potwierdź, że próba z nieaktualną rewizją pozostawiła zmieniony zakup i drugi podobny wpis. — 8efae64

### Phase 2: Interfejs i test E2E

#### Automated

- [x] 2.1 `npm run test:vitest` i `npm run test:portfolio-ui` sprawdzają konflikty, utratę odpowiedzi, błąd odczytu, sesję i wyścig odświeżeń. — e2c7a07
- [x] 2.2 `npm run test:e2e` potwierdza anulowanie, usunięcie wybranego wpisu, poprawne sumy po przeładowaniu i pusty portfel po usunięciu ostatniej pozycji. — e2c7a07
- [x] 2.3 `npm run verify:cloudflare` przechodzi z nowym interfejsem. — e2c7a07

#### Manual

- [x] 2.4 Na wąskim ekranie i klawiaturą sprawdź dane okna, anulowanie, powrót fokusu oraz zachowanie filtra po usunięciu. — e2c7a07
- [x] 2.5 W dwóch kartach zmień zakup z 2 na 20 sztuk i potwierdź, że stare okno nie usuwa zmienionego wpisu. — e2c7a07
