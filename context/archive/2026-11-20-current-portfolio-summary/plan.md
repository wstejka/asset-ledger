# S-02 — plan wdrożenia podsumowania portfela

## Overview

Nad prywatną listą zakupów pokaż datę stanu, sumę kapitału nominalnego i sumę odsetek brutto. Zrealizuj FR-007 na danych odczytywanych w S-01. Podsumowanie i lista aktualizują się razem po udanym odczycie, także bezpośrednio po potwierdzonym zapisie.

## Current State Analysis

- `/dashboard` zasila wyspę `Portfolio` przy renderze serwerowym. `GET /api/purchases` korzysta z tej samej usługi. `getPurchases` zwraca pełną listę właściciela, wylicza wartości jej wierszy i podaje wspólną datę warszawską. [Dashboard:7–22,40–42](../../../src/pages/dashboard.astro#L7-L22) · [GET:34–46](../../../src/lib/purchase-api.ts#L34-L46) · [Usługa:106–139](../../../src/lib/services/purchases.ts#L106-L139)
- Dostępna i niedostępna wycena zawierają `capitalPln`. `interestPln` jest kwotą do grosza lub `null` przy `missing_cpi` i `invalid_purchase_data`. Silnik zaokrągla wartość na sztukę i ogranicza naliczanie do terminu emisji. [Typy:23–25,53–79](../../../src/types.ts#L53-L79) · [Silnik:25–48](../../../src/lib/bonds/calculate.ts#L25-L48)
- Po sukcesie POST `Portfolio` uruchamia GET, który może zastąpić odczyt w toku. Przy błędzie hook zachowuje poprzednią listę. Flaga `stale` porównuje daty, więc lista z dzisiaj może nadal pomijać właśnie zapisany zakup. [Portfolio:8–32,80–92](../../../src/components/portfolio/Portfolio.tsx#L8-L32) · [Hook:22–45,80–83](../../../src/components/hooks/usePortfolio.ts#L22-L45) · [Czytnik:54–84](../../../src/lib/portfolio-client.ts#L54-L84)

## Desired End State

- Nad listą widać rzeczywistą datę z `PurchaseList.valuationDate`, pełny kapitał nominalny i odsetki brutto. Kapitał obejmuje zakończone emisje i zakupy z niedostępnymi odsetkami. Dostępne odsetki zakończonych emisji wchodzą do sumy w kwocie końcowej zwróconej przez silnik.
- Gdy część odsetek jest dostępna, wyświetlana jest suma znanych kwot z oznaczeniem „Wynik niepełny” i liczbą zakupów bez wyceny. Przy trzech zakupach z kapitałem łącznie 600,00 PLN oraz odsetkami 0,00 PLN, 12,34 PLN i brakiem wyceny sekcja pokazuje 600,00 PLN kapitału oraz 12,34 PLN odsetek z informacją o jednym braku. Gdy żaden zakup w niepustym portfelu nie ma wyceny odsetek, sekcja pokazuje „Odsetki niedostępne” i liczbę braków. Znane zero jest kwotą także wtedy, gdy obok niego występuje brak. Udany odczyt pustego portfela daje po 0,00 PLN obu sum oraz istniejący komunikat o braku zakupów.
- Podczas odświeżania ostatnie kwoty pozostają widoczne z faktyczną datą i komunikatem o odczycie. Przy błędzie zachowują datę i widać komunikat o nieudanym odczycie oraz możliwość ponowienia. Po wykryciu zmiany dnia Warszawy poprzednia wycena ma oznaczenie nieaktualności. Po zapisie i do chwili potwierdzenia świeżym odczytem komunikat wskazuje, że widok może jeszcze pomijać zapisany zakup, także przy tej samej dacie.
- Potwierdzony zapis uruchamia odczyt od razu. Zaakceptowany odczyt uwzględniający zapis wymienia listę i sumy razem. Powtórzenie zapisu z tym samym kluczem daje jeden zakup. Błąd bez wcześniejszej listy daje komunikat i ponowienie bez kwot. Utrata sesji po GET lub POST ukrywa listę i podsumowanie oraz pokazuje możliwość ponownego logowania.

### Key Discoveries:

- Pełny odczyt właściciela zapewnia wspólną datę i zestaw wierszy dla obliczeń w SSR i po odświeżeniu. [Research S-02](research.md#odczyt-data-i-granica-dostępu)
- `centsToPln`, `formatPln` i `formatPortfolioDate` zachowują formaty aktualnego widoku. Sumy należy policzyć dokładnie w całkowitych groszach. [Arytmetyka:44–47](../../../src/lib/bonds/exact-arithmetic.ts#L44-L47) · [Formatowanie:1–11](../../../src/lib/portfolio-format.ts#L1-L11)
- FR-007 obejmuje cały portfel. Przyszły filtr S-04 zawęzi część widoku z listą. [Roadmapa:151–164](../../foundation/roadmap.md#s-04-filtrowanie-listy-według-daty-zakupu)

## What We're NOT Doing

- Zmiany kształtu API, schematu, RLS, silnika wyceny i danych CPI pozostają poza zakresem.
- Edycja i filtr należą do S-03 i S-04. Cykliczna aktualizacja CPI i wycen należy do S-05.
- Odbiór S-02 odbywa się na lokalnym środowisku S-01. Publikacja preview i produkcji podlega odrębnemu procesowi wydania.

## Implementation Approach

Wyprowadź podsumowanie z pełnego `PurchaseList` używanego przez `Portfolio`. Wykorzystaj je w renderze początkowym i po podmianie listy przez hook. Użyj dotychczasowego odczytu po zapisie i wspólnej granicy sesji. Agregacja jest funkcją domenową działającą na przekazanej liście.

## Critical Implementation Details

Komunikat o zapisie i oczekiwanie na odświeżenie mają różne okresy życia. Otwarcie kolejnego formularza może wyczyścić baner zapisu, ale odczyt po ostatnim potwierdzonym zapisie nadal musi zostać rozliczony przez aktualne żądanie. Przerwana, starsza lub nieudana odpowiedź nie usuwa oznaczenia, a pomyślna odpowiedź z poprzednią datą nadal wymaga oznaczenia wieku wyceny. Odpowiedź POST przy ponowieniu może zawierać pierwszy snapshot. [Portfolio:23–49](../../../src/components/portfolio/Portfolio.tsx#L23-L49) · [Hook:22–45](../../../src/components/hooks/usePortfolio.ts#L22-L45) · [RPC zapisu:143–183](../../../supabase/migrations/20261120120000_purchase_valuation.sql#L143-L183)

## Phase 1: Sumy i kompletność wyceny

### Overview

Ustal kontrakt podsumowania i sprawdź go na kontrolowanych listach wejściowych.

### Changes Required:

#### 1. Agregacja pełnej listy

**File** `src/lib/portfolio-summary.ts` (nowy moduł)

**Intent** Wyprowadź z całej poprawnie pobranej listy wartości potrzebne sekcji. Użyj już wyliczonych kwot i wspólnej daty odczytu.

**Contract** Wynik zawiera datę listy, pełny kapitał jako zapis PLN z dwoma miejscami, sumę dostępnych odsetek w tym samym formacie albo `null` dla niepustego portfela bez dostępnych odsetek oraz liczbę niedostępnych wycen. Pusta udana lista daje dwa zera i zero braków. Oddziel wynik dostępny 0,00 od `null`. Sumuj kwoty w całkowitych groszach i zwracaj zapis zgodny z `formatPln`. Wiersz bez odsetek nadal wnosi kapitał.

#### 2. Testy kontraktu

**File** `scripts/portfolio-ui.test.mjs`

**Intent** Sprawdź dokładność agregacji i rozróżnienie przypadków dostępności w istniejącym runnerze Node.

**Contract** Pokryj pustą poprawnie odczytaną listę, pełną sumę z rzeczywistym zerem, mieszaną dostępność, znane zero z brakami, brak wszystkich odsetek, oba powody niedostępności oraz dostępne końcowe odsetki zakończonej emisji. Sprawdź dokładne grosze także gdy suma w groszach przekracza bezpieczny zakres `Number`. Sprawdź datę i uwzględnienie wszystkich wejściowych wierszy.

### Success Criteria:

#### Automated Verification:

- Dokładne sumy, pusty portfel, dostępne zero, liczba braków i duże wartości przechodzą w `npm run test:portfolio-ui`.
- Dotychczasowe przypadki wyceny, w tym koniec emisji i brak CPI, przechodzą w `npm run test:bonds`.

## Phase 2: Widok i odświeżanie

### Overview

Podepnij podsumowanie pod odczyt dashboardu i odbierz jego zachowanie w typowym przebiegu i przy błędach.

### Changes Required:

#### 1. Podsumowanie nad listą

**Files** `src/components/portfolio/Portfolio.tsx`, `src/components/portfolio/PortfolioSummary.tsx` (nowa sekcja)

**Intent** Pokaż kwoty całego portfela bezpośrednio nad listą, w tym przy renderze serwerowym. Użyj istniejącego formatowania i stylu dashboardu.

**Contract** Obie sekcje korzystają z tego samego zaakceptowanego odczytu i granicy sesji. Podsumowanie wyprowadź z pełnej listy przed przyszłym filtrowaniem S-04. Data ma element `time` i pochodzi z odczytu. Oznaczenia kompletności i odświeżenia są czytelne tekstowo i mogą występować razem. Odróżnij pusty portfel, brak odczytu i wygasłą sesję. Użyj istniejącego mechanizmu ponawiania odczytu.

#### 2. Aktualność po zapisie i zmianie dnia

**Files** `src/components/hooks/usePortfolio.ts`, `src/components/portfolio/Portfolio.tsx`

**Intent** Zachowaj ostatnie kwoty i ich rzeczywistą datę, a stan odczytu pokaż także po potwierdzonym zapisie, którego lista jeszcze nie zawiera.

**Contract** Potwierdzenie POST włącza komunikat i uruchamia zastępujący GET. Aktualny pomyślny odczyt rozpoczęty po ostatnim potwierdzonym zapisie aktualizuje listę i usuwa oczekiwanie na ten zapis. Odczyt odrzucony przez czytnik, anulowany lub zakończony błędem go nie usuwa. Oznaczenie nieaktualnej daty zależy od daty zaakceptowanej listy i zegara Warszawy. Błąd z zachowaną listą pozostawia jej kwoty, a 401 z odczytu lub zapisu ukrywa widok portfela.

#### 3. Regresja przebiegu odczytu

**File** `scripts/portfolio-ui.test.mjs`

**Intent** Zachowaj sprawdzenie zegara i kolejności odczytów, a w testach nowego zachowania użyj kontrolowanych odpowiedzi z wierszami.

**Contract** Sprawdź deterministycznie, że anulowany odczyt nie nadpisze nowszego wyniku po zapisie, błąd tej samej daty pozostawia oczekiwanie na zakup, a pomyślne ponowienie odczytu dostarcza wspólny wynik dla listy i sum. Render i faktyczne komunikaty sprawdź w przeglądarce.

### Success Criteria:

#### Automated Verification:

- Testy agregacji, czasu Warszawy, kolejności odczytów i odświeżania po potwierdzonym zapisie przechodzą w `npm run test:portfolio-ui`.
- Kontrakt GET i POST, w tym odczyt właściciela i ponowienie, przechodzi w `npm run test:purchases:unit`.
- Lint, typy i dotychczasowe kontrole konfiguracji oraz uwierzytelniania przechodzą w `npm run verify:cloudflare`.

#### Manual Verification:

- W lokalnym dashboardzie nad listą są data i zgodne sumy dla portfela pustego, pełnego i niepełnego. Brak wszystkich wycen odsetek różni się od kompletnego zera. Widok działa na wąskim ekranie, a oznaczenia są czytelne bez koloru.
- Na syntetycznym koncie zapis i ponowienie z tym samym kluczem dają jeden zakup i jedną aktualizację kwot po udanym odczycie. Opóźnienie lub porażka GET po potwierdzonym zapisie zachowuje ostatnią datę i kwoty z komunikatem, także tego samego dnia. Skuteczne ponowienie odczytu wymienia kwoty razem z listą.
- Po kontrolowanym przejściu przez północ Warszawy poprzednia data jest jawnie nieaktualna do zaakceptowania bieżącego odczytu. Przy 401 podsumowanie i lista znikają, a użytkownik widzi możliwość ponownego logowania.

## Testing Strategy

### Unit Tests:

Użyj istniejącego runnera Node. Sprawdź obliczenia w groszach i zachowanie przy odpowiedziach w kontrolowanej kolejności. Dla zakończonej emisji test agregatu sumuje końcową kwotę wiersza, a test silnika sprawdza zatrzymanie naliczania.

### Integration Tests:

Użyj istniejących testów API do potwierdzenia kontraktu wejściowego. Testy przeglądarkowe przeprowadź na lokalnym dashboardzie z syntetycznymi zakupami. Rzeczywisty zapis poprzedza wymuszony błąd lub opóźnienie kolejnego GET. Stany wymagające kontrolowanej daty lub wyceny można wymusić lokalnie w przeglądarce. W dowodzie odbioru oznacz, które przypadki korzystają z symulowanych odpowiedzi.

### Manual Testing Steps:

1. Porównaj datę i sumy z wartościami kontrolowanego odczytu, w tym z wierszem zakończonej emisji. Dla znanych odsetek 0,00 PLN i 12,34 PLN oraz jednego braku oczekuj 12,34 PLN z oznaczeniem niepełnego wyniku i jednym brakiem. Zweryfikuj osobno pustą listę, kompletne zero i niepustą listę bez wycen odsetek.
2. Zapisz syntetyczny zakup, opóźnij lub przerwij GET i sprawdź komunikat przy dotychczasowych kwotach. Ponów odczyt. Przy symulacji utraty odpowiedzi POST ponów z tym samym kluczem i porównaj liczbę wierszy oraz ostateczne sumy.
3. Zasymuluj zmianę daty Warszawy, sukces odczytu nowej daty i utratę sesji z widocznymi kwotami. Sprawdź też odmowę dostępu przy wejściu bez zalogowania.

## Performance Considerations

Agregacja potrzebuje jednego przejścia po pełnej liście i akumulatorów dla kwot i liczników. Sieć i zakres odczytu pozostają takie jak w S-01. Przy późniejszym filtrowaniu widoku wejściem do agregacji pozostaje pełna lista.

## Migration Notes

Istniejące zakupy korzystają z bieżącego kontraktu `PurchaseList`, także przy nieprawidłowych danych historycznych lub wcześniejszym snapshocie. Wycofanie zmiany sprowadza się do wycofania kodu S-02.

## References

- [Research S-02](research.md) i [brief planu](plan-brief.md).
- [PRD, FR-007 i Business Logic](../../foundation/prd.md#business-logic) oraz [roadmapa S-02](../../foundation/roadmap.md#s-02-podsumowanie-stanu-portfela-na-dziś).
- [Zgłoszenie S-02 #3](https://github.com/wstejka/asset-ledger/issues/3).
- [Odbiór S-01](../../archive/2026-11-19-add-purchase-with-current-interest/verification.md).
- [Punkty integracji w kodzie](research.md#code-references) i [testy portfela:29–153](../../../scripts/portfolio-ui.test.mjs#L29-L153).

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles.

### Phase 1: Sumy i kompletność wyceny

#### Automated

- [x] 1.1 Dokładne sumy, pusty portfel, dostępne zero, liczba braków i duże wartości przechodzą w `npm run test:portfolio-ui`. — 9b2ac3e
- [x] 1.2 Dotychczasowe przypadki wyceny, w tym koniec emisji i brak CPI, przechodzą w `npm run test:bonds`. — 9b2ac3e

### Phase 2: Widok i odświeżanie

#### Automated

- [x] 2.1 Testy agregacji, czasu Warszawy, kolejności odczytów i odświeżania po potwierdzonym zapisie przechodzą w `npm run test:portfolio-ui`. — 527e893
- [x] 2.2 Kontrakt GET i POST, w tym odczyt właściciela i ponowienie, przechodzi w `npm run test:purchases:unit`. — 527e893
- [x] 2.3 Lint, typy i dotychczasowe kontrole konfiguracji oraz uwierzytelniania przechodzą w `npm run verify:cloudflare`. — 527e893

#### Manual

- [x] 2.4 W lokalnym dashboardzie nad listą są data i zgodne sumy dla portfela pustego, pełnego i niepełnego. Brak wszystkich wycen odsetek różni się od kompletnego zera. Widok działa na wąskim ekranie, a oznaczenia są czytelne bez koloru. — 527e893
- [x] 2.5 Na syntetycznym koncie zapis i ponowienie z tym samym kluczem dają jeden zakup i jedną aktualizację kwot po udanym odczycie. Opóźnienie lub porażka GET po potwierdzonym zapisie zachowuje ostatnią datę i kwoty z komunikatem, także tego samego dnia. Skuteczne ponowienie odczytu wymienia kwoty razem z listą. — 527e893
- [x] 2.6 Po kontrolowanym przejściu przez północ Warszawy poprzednia data jest jawnie nieaktualna do zaakceptowania bieżącego odczytu. Przy 401 podsumowanie i lista znikają, a użytkownik widzi możliwość ponownego logowania. — 527e893
