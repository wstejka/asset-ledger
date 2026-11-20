---
date: 2026-11-20T15:12:14+01:00
researcher: Codex
git_commit: 05c25abf05e4914e0f8fab9dbc671732d7cf9ad1
branch: master
repository: asset_ledger
topic: "S-02 — Podsumowanie stanu portfela na dziś"
tags: [research, codebase, portfolio, valuation]
status: complete
last_updated: 2026-11-20
last_updated_by: Codex
---

# Research: S-02 — Podsumowanie stanu portfela na dziś

**Date**: 2026-11-20T15:12:14+01:00
**Researcher**: Codex
**Git Commit**: 05c25abf05e4914e0f8fab9dbc671732d7cf9ad1
**Branch**: master
**Repository**: asset_ledger

## Research Question

Jak oprzeć podsumowanie S-02 na pełnej liście z S-01, żeby kwoty, data stanu i informacja o brakujących wycenach były spójne po odczycie i zapisie? Zakres określają FR-007, reguły PRD i kryteria zgłoszenia S-02. [PRD:64–65,75–96](../../foundation/prd.md#business-logic) · [Roadmapa:123–135](../../foundation/roadmap.md#s-02-podsumowanie-stanu-portfela-na-dziś) · [GitHub #3](https://github.com/wstejka/asset-ledger/issues/3)

## Summary

- Istniejący `PurchaseList` wystarcza do wyprowadzenia daty i sum. SSR i GET używają tej samej usługi, która odczytuje listę właściciela i wycenia jej wiersze w kontekście jednej daty warszawskiej. [Dashboard:7–22](../../../src/pages/dashboard.astro#L7-L22) · [Usługa:27–43,106–139](../../../src/lib/services/purchases.ts#L106-L139) · [RPC:187–215](../../../supabase/migrations/20261120120000_purchase_valuation.sql#L187-L215)
- Kapitał obejmuje każdy wiersz poprawnie pobranej listy. Do odsetek wchodzą dostępne wyniki w groszach, także końcowe wyniki zakończonych emisji. Wiersz z odsetkami `null` oznacza brak składnika. Dostępne `"0.00"` jest rzeczywistym wynikiem. [PRD:75–96](../../foundation/prd.md#business-logic) · [Typy:23–25,53–79](../../../src/types.ts#L53-L79) · [Silnik:25–48](../../../src/lib/bonds/calculate.ts#L25-L48)
- Po potwierdzonym zapisie podsumowanie może zaktualizować się razem z listą po udanym GET. Przy trwającym lub nieudanym odczycie poprzednia lista może mieć bieżącą datę i jeszcze pomijać zapisany zakup. `stale` sprawdza wiek daty, więc potrzebna jest też informacja o odświeżeniu po zapisie. [Portfolio:23–26,80–92](../../../src/components/portfolio/Portfolio.tsx#L23-L26) · [Hook:22–45,80–83](../../../src/components/hooks/usePortfolio.ts#L22-L45)

## Detailed Findings

### Odczyt, data i granica dostępu

- `/dashboard` przekazuje stan SSR do wyspy `Portfolio` przez `client:load`. GET odrzuca parametry wyceny i korzysta z tego samego `getPurchases`. Usługa zwraca `valuationDate`, `serverInstantUtc`, wersje silnika i danych CPI oraz wiersze. Wylicza ich bieżące wartości z parametrów zakupów, także gdy zapisany snapshot ma wcześniejszą datę albo jest pusty. [Dashboard:7–22,40–42](../../../src/pages/dashboard.astro#L7-L22) · [GET:34–46](../../../src/lib/purchase-api.ts#L34-L46) · [Usługa:27–43,106–139](../../../src/lib/services/purchases.ts#L106-L139) · [Test GET:210–243](../../../scripts/purchase-api.test.mjs#L210-L243)
- `get_own_purchases` zwraca uporządkowaną tablicę JSON z warunkiem `user_id = auth.uid()`. Funkcja działa z uprawnieniami wywołującego, a SELECT ma politykę RLS właściciela. Odczyt korzysta z uwierzytelnionego klienta żądania, a odpowiedzi dashboardu i API mają `private, no-store`. W lokalnym scenariuszu S-01 z 1001 wierszami o identycznych datach API i RPC zwróciły po 1006 rekordów właściciela. Test sprawdził identyfikatory fixture, brak zakupu drugiego konta i wspólną datę wyceny. [RPC:187–217](../../../supabase/migrations/20261120120000_purchase_valuation.sql#L187-L217) · [RLS:17–25](../../../supabase/migrations/20261117190000_create_purchases.sql#L17-L25) · [Middleware:27–48](../../../src/middleware.ts#L27-L48) · [Nagłówki API:23–24](../../../src/lib/purchase-api.ts#L23-L24) · [Test lokalny:364–430](../../../scripts/purchase-integration-worker.mjs#L364-L430) · [Odbiór S-01:8](../../archive/2026-11-19-add-purchase-with-current-interest/verification.md#dowody-lokalne)
- Datę do wyświetlenia wyznacza `list.valuationDate`. `today` w hooku służy do wykrycia zmiany dnia według zegara zsynchronizowanego z serwerem. Po wykryciu dnia późniejszego niż data listy dotychczasowy widok pokazuje datę listy i stan nieaktualnej wyceny. Hook sprawdza widoczną kartę przy zmianie widoczności, fokusie i w interwale 60 sekund. [Kalendarz:2–7,52–66](../../../src/lib/bonds/calendar.ts#L52-L66) · [Zegar:93–103](../../../src/lib/portfolio-client.ts#L93-L103) · [Hook:27–45,50–83](../../../src/components/hooks/usePortfolio.ts#L50-L83) · [Lista:19–31](../../../src/components/portfolio/PurchaseList.tsx#L19-L31)

### Dokładność sum i dostępność wyceny

- Silnik wyprowadza `capitalPln` z nominału 100 PLN na sztukę. Zaokrągla wartość jednej obligacji do groszy, odejmuje nominał i mnoży odsetki przez liczbę sztuk. Po planowanym końcu emisji ogranicza obliczenie do jej terminu. Przy kompletnych danych daje to tę samą kwotę końcową brutto po terminie. Gdy do któregoś przebytego okresu nadal brakuje CPI, wynik odsetek może pozostać niedostępny także dla zakończonej emisji. [PRD:77–83,93–96](../../foundation/prd.md#business-logic) · [Silnik:25–48](../../../src/lib/bonds/calculate.ts#L25-L48)
- W przypadku `missing_cpi` silnik zwraca znany kapitał i `null` dla odsetek. Dla wiersza poprawnego strukturalnie, który nie przechodzi bieżącej walidacji domenowej, usługa zwraca `invalid_purchase_data` z tym samym rozdzieleniem kapitału od odsetek. Oba warianty wpływają na kompletność odsetek. Awaria bazy, schematu lub wyjątek providera może przerwać cały GET. Udany odczyt pustej tablicy pozostaje osobnym stanem. [Usługa:50–71,106–139](../../../src/lib/services/purchases.ts#L106-L139) · [Silnik:35–40](../../../src/lib/bonds/calculate.ts#L35-L40) · [Testy GET:245–278](../../../scripts/purchase-api.test.mjs#L245-L278)
- Sumowanie zwróconych kwot jako całkowitych groszy w `BigInt` zachowa dokładność już zaokrąglonych wyników. Limit liczby sztuk dotyczy pojedynczego zakupu, więc nie ustanawia limitu agregatu w bezpiecznym zakresie `Number`. `centsToPln` tworzy zapis z dwoma miejscami, a `formatPln` wyświetla go bez konwersji kwoty na `Number`. [Walidacja:6,24–33](../../../src/lib/bonds/validation.ts#L24-L33) · [Arytmetyka:44–47](../../../src/lib/bonds/exact-arithmetic.ts#L44-L47) · [Formaty:1–11](../../../src/lib/portfolio-format.ts#L1-L11) · [Test formatu:29–37](../../../scripts/portfolio-ui.test.mjs#L29-L37)

### Odświeżenie po zapisie

- Po sukcesie POST `Portfolio` wywołuje `refresh(true)`, które zastępuje wcześniejszy odczyt. Czytnik ignoruje anulowaną odpowiedź oraz odrzuca wynik starszy według daty wyceny lub czasu serwera. Hook aktualizuje całą listę po sukcesie. Przy błędzie odczytu zachowuje poprzednią listę, a widok rozróżnia potwierdzony zapis od problemu z odświeżeniem. Wygasła sesja ukrywa listę także po błędzie autoryzacji zapisu. [Portfolio:8–32,56–92](../../../src/components/portfolio/Portfolio.tsx#L56-L92) · [Hook:22–45](../../../src/components/hooks/usePortfolio.ts#L22-L45) · [Czytnik:54–84](../../../src/lib/portfolio-client.ts#L54-L84)
- Ponowienie tego samego zapisu może zwrócić pierwszy utrwalony snapshot. Przeglądarka traktuje odpowiedź POST jako potwierdzenie, a bieżący GET dostarcza listę do wyświetlenia. Agregacja z tej listy zachowuje spójność daty i wyniku po ponowieniu bez doliczania kwoty bezpośrednio z POST. [RPC zapisu:143–183](../../../supabase/migrations/20261120120000_purchase_valuation.sql#L143-L183) · [Klient POST:113–135](../../../src/lib/portfolio-client.ts#L113-L135) · [Portfolio:23–26](../../../src/components/portfolio/Portfolio.tsx#L23-L26)

### Dowody do wykorzystania przy planowaniu odbioru

- Istniejące testy `portfolio-ui` sprawdzają format dużej kwoty, zegar Warszawy, błędy i kolejność GET oraz identyfikator ponowienia POST. Przypadki czytnika używają pustych list. W tym zestawie brakuje agregacji wielu wierszy i sprawdzenia wyrenderowanej sekcji. [Testy UI:17–18,29–37,58–153](../../../scripts/portfolio-ui.test.mjs#L58-L153)
- Testy API i workerd sprawdzają dane wejściowe agregatu, między innymi pełny odczyt, izolację, powody niedostępności i wspólną datę. Test preview w runnerze sprawdza bezpośrednio Supabase RPC. Odbiór przeglądarki opisuje osobny raport S-01. [Testy API:210–292](../../../scripts/purchase-api.test.mjs#L210-L292) · [Test lokalny:364–430](../../../scripts/purchase-integration-worker.mjs#L364-L430) · [Runner:26–48](../../../scripts/test-purchases.mjs#L26-L48) · [Odbiór preview S-01:25–29](../../archive/2026-11-19-add-purchase-with-current-interest/verification.md#odbiór-po-wdrożeniu)

## Code References

- [`src/lib/services/purchases.ts:106–139`](../../../src/lib/services/purchases.ts#L106-L139) — bieżąca wycena wierszy i kontrakt pełnego odczytu.
- [`src/components/portfolio/Portfolio.tsx:8–26,80–92`](../../../src/components/portfolio/Portfolio.tsx#L80-L92) — stan wyspy, integracja po zapisie i miejsce nad listą.
- [`src/components/hooks/usePortfolio.ts:22–45,80–83`](../../../src/components/hooks/usePortfolio.ts#L22-L45) — wymiana listy i rozróżnienie daty od błędu odczytu.
- [`src/lib/portfolio-format.ts:1–11`](../../../src/lib/portfolio-format.ts#L1-L11) — istniejące formatowanie PLN i daty kalendarzowej.

## Architecture Insights

Najprostszy wariant do rozważenia w planie to wyprowadzenie sum z pełnego `list` w wyspie `Portfolio`, także w renderze początkowym. Kwoty i data mają wtedy wspólne źródło z listą i nie wymagają dodatkowego żądania ani migracji. Sekcja powinna korzystać z tej samej granicy sesji. Gdy S-04 doda filtr, wybór wierszy do wyświetlenia powinien następować po ustaleniu danych całego portfela. S-03 i S-05 również skorzystają z wyprowadzania podsumowania z odczytanej listy, jeśli zachowają jej kontrakt. [Dashboard:11–22,40–42](../../../src/pages/dashboard.astro#L11-L22) · [Portfolio:8–26,80–92](../../../src/components/portfolio/Portfolio.tsx#L80-L92) · [Roadmapa:137–179](../../foundation/roadmap.md#s-04-filtrowanie-listy-według-daty-zakupu)

## Historical Context (from prior changes)

- Raport S-01 dokumentuje odbiór zapisu, prywatności i listy oraz osobne porównanie kapitału i odsetek z PKO. Symulacja zmiany dnia i braku CPI dotyczyła istniejącej listy. To dowody historyczne dotyczące wejścia do S-02. W tym researchu sprawdzono kod i zapisane wyniki. [Weryfikacja S-01:5–11,25–29](../../archive/2026-11-19-add-purchase-with-current-interest/verification.md)
- W zgłoszeniu #3 opis nadal przytacza `proposed`. Aktualna roadmapa i etykieta `status:ready` odzwierciedlają zakończenie S-01. Kryteria odbioru ze zgłoszenia są zgodne z zakresem PRD i roadmapy. [Roadmapa:123–135,206](../../foundation/roadmap.md#s-02-podsumowanie-stanu-portfela-na-dziś) · [GitHub #3](https://github.com/wstejka/asset-ledger/issues/3)

## Related Research

- [S-01 — research](../../archive/2026-11-19-add-purchase-with-current-interest/research.md) — źródła zasad, zakres CPI i stan projektu przed implementacją S-01.
- [S-01 — verification](../../archive/2026-11-19-add-purchase-with-current-interest/verification.md) — wyniki implementacji i odbiór preview.
- [Kontrakt danych i wyceny:64–80](../../../docs/reference/contract-surfaces.md#portfolio-dashboard) — wersje wycen, formaty oraz znaczenie kwot.

## Open Questions

- Przy częściowym pokryciu decyzją planu jest sposób prezentacji znanej części odsetek i informacja o skali braków. Przy braku odsetek dla wszystkich zakupów w niepustym portfelu nadal wiadomo, ile wynosi kapitał. Komunikat powinien odróżniać ten przypadek od pustego udanego odczytu i kompletnego wyniku zero. [PRD:79–83,94–96](../../foundation/prd.md#business-logic) · [Testy GET:245–278](../../../scripts/purchase-api.test.mjs#L245-L278)
- Plan powinien ustalić, czy przy odświeżaniu po zapisie, awarii odczytu lub zmianie dnia wyświetlać ostatnie kwoty z odpowiednim oznaczeniem, czy je czasowo ukryć. Kryterium odbioru: lista i suma aktualizują się razem po udanym GET, zapis liczy się raz po ponowieniu, a poprzednie kwoty mają faktyczną datę i nie sugerują uwzględnienia właśnie zapisanego zakupu. [Portfolio:23–26,80–92](../../../src/components/portfolio/Portfolio.tsx#L80-L92) · [Hook:22–45,80–83](../../../src/components/hooks/usePortfolio.ts#L22-L45)
- Do doboru w planie pozostają testy dokładnej agregacji i widoku, w tym zakończona emisja, obie przyczyny braku wyceny, przejście przez północ, odczyt po zapisie i granica sesji. Ustalenie formy przyszłego filtra należy do S-04. [Testy UI:29–37,58–153](../../../scripts/portfolio-ui.test.mjs#L58-L153) · [Roadmapa:151–164](../../foundation/roadmap.md#s-04-filtrowanie-listy-według-daty-zakupu)
