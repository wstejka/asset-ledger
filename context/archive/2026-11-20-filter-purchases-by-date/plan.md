# S-04. Filtrowanie zakupów według daty

## Overview

Użytkownik zawęża własną listę zakupów według daty zakupu i może wrócić do pełnej listy. Zmiana realizuje FR-004 i zachowuje pełną listę przy wejściu zgodnie z FR-003 oraz podsumowanie całego portfela zgodnie z FR-007.

## Current State Analysis

Dashboard pobiera pełną listę właściciela na serwerze i przekazuje ją wyspie React. Po zapisie zaakceptowany odczyt odświeża tę samą listę, z której korzystają sekcja zakupów i podsumowanie. Formularz edycji używa pełnego odczytu także przy sprawdzaniu wyniku po utracie odpowiedzi. [Dashboard](../../../src/pages/dashboard.astro#L7-L21) · [Portfolio](../../../src/components/portfolio/Portfolio.tsx#L118-L129) · [Odczyt w formularzu](../../../src/components/portfolio/PurchaseForm.tsx#L163-L190)

## Desired End State

- Nad wierszami jest grupa „Data zakupu” z polami „Od”, „Do” i akcją „Wyczyść filtr”. Pełna lista jest widoczna w renderze początkowym, po przeładowaniu i po wyczyszczeniu. Zmiana któregokolwiek pola działa od razu w bieżącym widoku.
- Każda granica jest opcjonalna i włączna. Dla zakupów 10, 15 i 20 czerwca zakres 10–15 czerwca pokazuje pierwsze dwie daty, a zakres 15–15 czerwca pokazuje wszystkie zakupy z 15 czerwca. Zakres stosuje się do daty zakupu pozycji, także jeśli jej odsetki są niedostępne.
- Zakres z datą „Od” późniejszą niż „Do” pokazuje komunikat walidacji w sekcji listy i wstrzymuje prezentację wyników do korekty lub wyczyszczenia. Poprawny zakres bez dopasowań pokazuje „Brak zakupów w wybranym zakresie”. Pusty portfel zachowuje „Brak zapisanych zakupów”.
- Podsumowanie obejmuje cały portfel na dziś, a widoczne wiersze pokazują wartości z bieżącego odczytu. Aktywny zakres działa także na liście odświeżonej po dodaniu, edycji, ponowieniu lub powrocie do karty.

### Key Discoveries:

- `purchase_date` jest kolumną SQL `date`. RPC zwraca wiersze właściciela w kolejności malejącej według daty zakupu, daty utworzenia i ID. Filtrowanie zachowuje tę kolejność. [Kolumna](../../../supabase/migrations/20261117190000_create_purchases.sql#L8) · [RPC](../../../supabase/migrations/20261120190000_edit_purchase_with_valuation.sql#L281-L292)
- Formularz zakupów ma już natywne pole daty, a `isCalendarDate` sprawdza rzeczywisty dzień kalendarzowy w formacie `YYYY-MM-DD`. [Formularz](../../../src/components/portfolio/PurchaseForm.tsx#L310-L315) · [Walidator](../../../src/lib/bonds/calendar.ts#L17-L20) · [Standard HTML](<https://html.spec.whatwg.org/multipage/input.html#date-state-(type=date)>)
- `PurchaseList` z pełnego odczytu wykorzystuje wyłącznie wiersze. `PortfolioSummary` agreguje pełny odczyt, łącznie z pozycjami z niedostępnymi odsetkami. [Lista](../../../src/components/portfolio/PurchaseList.tsx#L18-L41) · [Podsumowanie](../../../src/components/portfolio/PortfolioSummary.tsx#L6-L10)

## What We're NOT Doing

Wybór historycznej daty wyceny, filtry innych pól, zapisywanie zakresu w URL lub przeglądarce oraz filtrowanie po stronie API i bazy są poza zakresem S-04.

## Implementation Approach

Przechowuj zakres w stanie widoku listy i wyprowadzaj widoczne wiersze z aktualnego `list.purchases`. Porównuj zwalidowane daty kalendarzowe bez przeliczania stref czasowych. Hook odczytu, podsumowanie i formularz nadal korzystają z pełnego odczytu właściciela.

## Critical Implementation Details

Zachowaj nagłówek listy i jego ref także przy zerze dopasowań lub błędzie zakresu. Po zapisie edycji i nowym GET wiersz może wypaść z zakresu. Istniejący mechanizm ma wtedy przywrócić fokus do nagłówka bez przejmowania go, gdy użytkownik już jest na innej kontrolce. Akcja czyszczenia pozostaje dostępna po przejściu do listy z otwartego formularza z niepewnym wynikiem zapisu. [Powrót fokusu](../../../src/components/portfolio/Portfolio.tsx#L31-L51) · [Przejście do listy](../../../src/components/portfolio/PurchaseForm.tsx#L356-L377)

## Phase 1: Filtr dat zakupu na dashboardzie

### Overview

Dodaj bezpośrednie filtrowanie i sprawdź je na dashboardzie z istniejącym podsumowaniem i edycją.

### Changes Required:

#### 1. Reguły doboru wierszy

**File** `src/lib/purchase-date-filter.ts` (nowy moduł)

**Intent** Wyprowadź wynik zakresu z pełnej tablicy zakupów przekazanej przez widok.

**Contract** Funkcja przyjmuje wiersze `ValuedPurchase` i dwie opcjonalne granice typu dzień kalendarzowy. Zwraca wiersze w kolejności wejściowej albo błąd granicy lub zakresu. Puste granice oznaczają pełny wynik. Użyj istniejącego walidatora dat dla niepustych granic. Wiersze dobieraj wyłącznie według `purchaseDate`. Zachowaj wszystkie pozycje o tej samej dacie oraz ich metadane i kwoty.

#### 2. Kontrolki i wynik

**Files** `src/components/portfolio/PurchaseList.tsx`, `src/components/portfolio/Portfolio.tsx`

**Intent** Umieść filtr przy liście, tak aby było jasne, którego fragmentu dashboardu dotyczy. Zachowaj możliwość powrotu do pełnego widoku.

**Contract** Użyj natywnych pól `type="date"` z etykietami powiązanymi z polami. Puste pola w pierwszym renderze dają pełną listę. Błąd daty lub kolejności granic ma czytelny komunikat i powiązanie z polami. Wynik dla aktywnego filtra ogłoś tekstowo, także przy zerze dopasowań. Rozróżnij błąd zakresu, brak dopasowań i brak zakupów. Czyszczenie przywraca puste pola i usuwa komunikat błędu, także gdy formularz zakupu jest otwarty. Stosuj filtr do każdego zaakceptowanego odczytu. Zachowaj dotychczasową granicę sesji oraz integrację listy z edytorem, nagłówkiem i akcją „Dodaj nowe”.

#### 3. Testy i odbiór

**File** `scripts/portfolio-ui.test.mjs`

**Intent** Zabezpiecz semantykę zakresu przez test produkcyjnego selektora. Sprawdź widok w przeglądarce na syntetycznych zakupach.

**Contract** Pokryj brak granic, każdą granicę osobno, obie granice, równe daty, dzień przed i po zakresie, duplikaty dat, brak dopasowań, błędną datę i odwrócony zakres. Użyj wyceny dostępnej i niedostępnej. Sprawdź ponowną selekcję po podmianie odczytu i zachowanie danych wejściowych.

### Success Criteria:

#### Automated Verification:

- Testy `npm run test:portfolio-ui` potwierdzają obie włączne granice, pojedynczy dzień, każdą otwartą granicę, zachowanie kolejności i duplikatów dat, pusty wynik, walidację i ponowne filtrowanie po wymianie pełnego odczytu.
- Dotychczasowe testy podsumowania, odświeżania i edycji przechodzą w `npm run test:portfolio-ui`, kontrakt zakupów przechodzi w `npm run test:purchases:unit`, a lint i typy przechodzą w `npm run verify:cloudflare`.

#### Manual Verification:

- Na lokalnym dashboardzie pełna lista jest widoczna przy wejściu. Zmiana dat działa od razu, odwrócony zakres pokazuje błąd, brak dopasowań różni się od pustego portfela, a „Wyczyść filtr” przywraca pełną listę. Kontrolki działają na wąskim ekranie i z klawiatury.
- Zastosowanie i wyczyszczenie filtra nie wysyła żądania odczytu. Data wyceny, kapitał, odsetki i liczba niedostępnych wycen w podsumowaniu odpowiadają pełnej liście także wtedy, gdy filtr ukrywa pozycję z brakiem CPI.
- Po dodaniu i po zmianie daty zakupu zaakceptowany odczyt ponownie stosuje aktywny zakres. Jeśli edytowana pozycja wypada z zakresu, fokus wraca do nagłówka listy. Czyszczenie filtra działa również z otwartym formularzem, a wygaśnięcie sesji ukrywa kontrolki i dane.

## Testing Strategy

### Unit Tests:

Użyj istniejącego runnera Node i fixture `valuedPurchase`. Oprócz wyniku sprawdź kolejność i niezmienność wejścia.

### Integration Tests:

W lokalnym dashboardzie użyj syntetycznego portfela i rzeczywistego zapisu korekty daty w oknie sprzedaży emisji. Jeśli sprawdzenie 401 lub braku CPI wymaga kontrolowanej odpowiedzi, zapisz to w wyniku odbioru.

### Manual Testing Steps:

1. Z zakupami z 10, 15 i 20 czerwca ustaw 10–15 czerwca, potem 15–15 czerwca. Sprawdź po kolei granice otwarte, odwrócenie zakresu, zakres bez wyników i czyszczenie. Osobno wejdź na konto bez zakupów. Zweryfikuj etykiety, powiadomienia o wyniku i obsługę klawiaturą na wąskim ekranie.
2. Przed filtrowaniem i po nim porównaj pełne podsumowanie, łącznie z oznaczeniem braku wyceny, gdy filtr ukrywa taki wiersz. W panelu sieci sprawdź, czy manipulowanie filtrem nie inicjuje GET. Rozpoznaj niezależny odczyt wywołany powrotem fokusu do karty.
3. Z aktywną górną granicą 15 czerwca popraw datę zakupu z 15 na 16 czerwca. Po odczycie pozycja znika, a fokus trafia na nagłówek, jeśli nadal był związany z usuniętym przyciskiem edycji. Wyczyść filtr i sprawdź poprawioną datę. Dodaj zakup poza zakresem i sprawdź go po wyczyszczeniu. Otwórz formularz i sprawdź dostępność czyszczenia. Sprawdź też utratę sesji podczas odświeżenia.

## Performance Considerations

Filtr wykonuje jedno przejście po już pobranych wierszach przy zmianie kryteriów lub danych. Zmiana pól nie wymaga żądania sieciowego.

## Migration Notes

Istniejące zakupy używają tej samej kolumny daty i tego samego odczytu. Wycofanie zmiany wymaga wycofania kodu widoku i reguł filtrowania.

## References

- [Brief](plan-brief.md), [roadmapa S-04](../../foundation/roadmap.md#s-04-filtrowanie-listy-według-daty-zakupu), [PRD](../../foundation/prd.md#functional-requirements) i [zgłoszenie #5](https://github.com/wstejka/asset-ledger/issues/5).
- [Plan S-02](../../archive/2026-11-20-current-portfolio-summary/plan.md) i [plan S-03](../../archive/2026-11-20-edit-purchase-and-refresh-portfolio/plan.md).
- [Testy portfela](../../../scripts/portfolio-ui.test.mjs) i [lokalne polecenia](../../../package.json#L16-L29).

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles.

### Phase 1: Filtr dat zakupu na dashboardzie

#### Automated

- [x] 1.1 Testy `npm run test:portfolio-ui` potwierdzają obie włączne granice, pojedynczy dzień, każdą otwartą granicę, zachowanie kolejności i duplikatów dat, pusty wynik, walidację i ponowne filtrowanie po wymianie pełnego odczytu. — 038819b
- [x] 1.2 Dotychczasowe testy podsumowania, odświeżania i edycji przechodzą w `npm run test:portfolio-ui`, kontrakt zakupów przechodzi w `npm run test:purchases:unit`, a lint i typy przechodzą w `npm run verify:cloudflare`. — 038819b

#### Manual

- [x] 1.3 Na lokalnym dashboardzie pełna lista jest widoczna przy wejściu. Zmiana dat działa od razu, odwrócony zakres pokazuje błąd, brak dopasowań różni się od pustego portfela, a „Wyczyść filtr” przywraca pełną listę. Kontrolki działają na wąskim ekranie i z klawiatury. — 038819b
- [x] 1.4 Zastosowanie i wyczyszczenie filtra nie wysyła żądania odczytu. Data wyceny, kapitał, odsetki i liczba niedostępnych wycen w podsumowaniu odpowiadają pełnej liście także wtedy, gdy filtr ukrywa pozycję z brakiem CPI. — 038819b
- [x] 1.5 Po dodaniu i po zmianie daty zakupu zaakceptowany odczyt ponownie stosuje aktywny zakres. Jeśli edytowana pozycja wypada z zakresu, fokus wraca do nagłówka listy. Czyszczenie filtra działa również z otwartym formularzem, a wygaśnięcie sesji ukrywa kontrolki i dane. — 038819b
