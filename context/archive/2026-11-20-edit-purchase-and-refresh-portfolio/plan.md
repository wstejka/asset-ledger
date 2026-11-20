# S-03. Edycja zakupu i odświeżenie portfela

## Overview

Właściciel otwiera zakup na dashboardzie, poprawia dane i zapisuje korektę. Odsetki i podsumowanie odpowiadają danym po korekcie oraz dacie wyceny w Europe/Warsaw. Zakres wynika z FR-005, FR-003, FR-007 i kryteriów zgłoszenia #4.

## Current State Analysis

- Dashboard i GET korzystają z tej samej usługi. Wiersz zawiera ID oraz wszystkie pola formularza. Usługa przelicza odsetki z odczytanych parametrów na jedną datę i rozróżnia brak CPI od nieprawidłowych danych starszego zakupu. [Dashboard](../../../src/pages/dashboard.astro#L7-L22) · [Usługa](../../../src/lib/services/purchases.ts#L106-L139)
- Formularz obsługuje dodawanie i ponowienie po utracie odpowiedzi. Po zapisie dashboard uruchamia odczyt zastępujący żądanie w toku. Lista i podsumowanie korzystają ze wspólnego wyniku, a przy nieudanym odczycie widok pokazuje ostatnie kwoty i pozwala ponowić odczyt. [Formularz](../../../src/components/portfolio/PurchaseForm.tsx#L39-L111) · [Dashboard](../../../src/components/portfolio/Portfolio.tsx#L17-L33) · [Czytnik](../../../src/lib/portfolio-client.ts#L55-L91)
- RLS już ogranicza operacje do właściciela. Trigger czyści snapshot po zmianie parametrów, a RPC dodawania przy ponowieniu odczytuje bieżący wiersz zakupu. Po wprowadzeniu edycji porównanie z tym wierszem zmieniłoby kontrakt ponawiania POST. [Polityki](../../../supabase/migrations/20261117190000_create_purchases.sql#L17-L38) · [Trigger](../../../supabase/migrations/20261120120000_purchase_valuation.sql#L28-L51) · [Ponowienie POST](../../../supabase/migrations/20261120120000_purchase_valuation.sql#L143-L183)

## Desired End State

- Przy każdym własnym zakupie jest akcja „Edytuj”. Formularz wypełnia datę zakupu, emisję, liczbę sztuk, oprocentowanie pierwszego roku i marżę. Można otworzyć również zakup zakończony, z brakiem CPI albo starszymi nieprawidłowymi danymi. Poprawione dane podlegają tej samej walidacji co dodawanie.
- Zapis zachowuje ID i datę utworzenia. Dla dostępnej wyceny widok pokazuje nowe kwoty. Przy braku CPI wiersz zachowuje pełny kapitał i pokazuje przyczynę niedostępności odsetek. Podsumowanie pełnego portfela stosuje rozróżnienie S-02 między częściową sumą, brakiem wszystkich wycen i dostępnym zerem.
- Jeśli na jednym urządzeniu zapisano zmianę z 2 na 3 sztuki, a na drugim pozostaje formularz z wpisaną liczbą 4 oparty na wersji z 2 sztukami, zapis pozostawia w bazie 3. Widok zachowuje szkic z 4, pokazuje aktualną wersję i umożliwia ponowny zapis po świadomym przeglądzie.
- Przy utracie odpowiedzi aplikacja odczytuje bieżący portfel i porównuje pola po normalizacji. Zgodność potwierdza bieżące dane. Jeśli po próbie zapisu 3 drugie urządzenie zapisało 4, widok pokazuje 4 i zachowuje szkic z 3. Ponowny zapis wymaga świadomej akcji z aktualną wersją. Gdy odczyt się nie uda, wynik próby pozostaje niepewny i użytkownik może ponowić odczyt.
- Obcy identyfikator i nieistniejący zakup mają tę samą odpowiedź. Utrata sesji ukrywa dane portfela i pozwala wrócić do logowania.

### Key Discoveries:

- Typ obligacji wynika z emisji. Stopy przechodzą jako ciągi dziesiętne, a kapitał aktualizuje się zgodnie z nominałem 100 PLN na sztukę. [Walidacja](../../../src/lib/bonds/validation.ts#L10-L55) · [Typy](../../../src/types.ts#L4-L11)
- Próbę z inną datą, kwotą i wersją wyceny sprawdza bezpośredni test RPC na preview. Lokalny test HTTP ponawia POST w tym samym kontekście. S-03 dołoży korektę istniejącego zakupu przed ponowieniem. [Test RPC](../../../scripts/purchase-preview-rpcs.mjs#L66-L85) · [Test workerd](../../../scripts/purchase-integration-worker.mjs#L208-L235)
- Odczyt z S-02 już zastępuje pełną listę. Ten sam mechanizm może obsłużyć edycję i zachować spójność z przyszłym filtrem S-04. [Plan S-02](../../archive/2026-11-20-current-portfolio-summary/plan.md#phase-2-widok-i-odświeżanie)

## What We're NOT Doing

Filtrowanie należy do S-04, a zadania cykliczne, aktualizacja CPI i kolejność publikacji wycen przez zadanie działające w tle do S-05. Wdrożenie na hostowane środowiska przechodzi odrębną ścieżkę wydania. S-03 obejmuje korektę danych bieżącego zakupu. Dane pierwotnego dodania służą wyłącznie ponowieniu POST. Historia edycji, usuwanie zakupów i dobór historycznej daty wyceny są poza zakresem S-03.

## Implementation Approach

Rozszerz istniejącą usługę i formularz. Ten sam walidator i silnik przygotują dane dla zapisu edycji. Atomowa funkcja bazy sprawdzi właściciela i wersję danych, zapisze parametry oraz wycenę. Dashboard po zapisie pobierze pełną listę ponownie. Odpowiedź zapisu potwierdza operację, a zaakceptowany GET dostarcza kwoty do listy i podsumowania.

## Critical Implementation Details

Trigger unieważnia snapshot, nawet gdy nowe parametry i nowy snapshot pojawią się w tej samej instrukcji UPDATE. W jednej transakcji zaktualizuj najpierw parametry, a następnie zapisz wycenę bez kolejnej zmiany parametrów. Zachowaj unieważnianie po bezpośredniej zmianie parametrów i sprawdź wycofanie obu operacji przy błędzie po pierwszej.

## Phase 1: Zapis i ochrona danych

### Overview

Ustal kontrakt zapisu korekty w bazie i sprawdź zgodność z dodawaniem oraz istniejącymi danymi.

### Changes Required:

#### 1. Migracja i zapisy RPC

**File** Nowa migracja w `supabase/migrations/`.

**Intent** Dodaj edycję bez utraty izolacji, zgodności z poprzednim odczytem i semantyki ponawiania dodawania.

**Contract** Nadaj wszystkim wierszom identyfikator wersji parametrów, generowany przez bazę i zwracany przez `get_own_purchases()` jako `revision`. Zmiana któregokolwiek parametru wyceny zmienia wersję także przy bezpośrednim zapisie właściciela. Sam zapis snapshotu jej nie zmienia. Zabezpiecz wersję przed dowolną podmianą w bezpośrednim UPDATE. Nowe `update_purchase_with_valuation(p_id uuid, p_expected_revision uuid, p_input jsonb, p_valuation jsonb)` sprawdza `auth.uid()`, własność wiersza i wersję pod blokadą wiersza, a następnie zapisuje komplet parametrów wraz ze snapshotem. Wynik rozróżnia sukces z ID i wersją, brak widocznego rekordu i konflikt wersji. Zgodna wersja i semantycznie identyczne parametry dają sukces bez zmiany wiersza. RPC waliduje kształt, typy, daty i precyzję na granicy bazy przed zapisem. Zachowaj RLS, `SECURITY INVOKER`, pusty `search_path` i EXECUTE wyłącznie dla uwierzytelnionych. Aplikacja używa klienta żądania z sesją użytkownika.

**Contract dla dodawania** Dla nowego klucza `(user_id, submission_id)` utrwal znormalizowane pola i dane pierwszej odpowiedzi w tej samej transakcji co dodanie. Zachowaj powiązanie klucza z zakupem, w tym ID, datę utworzenia i pierwszy snapshot. Zabezpiecz utrwalone dane oraz powiązanie przed zmianą przez edycję RPC i bezpośredni UPDATE właściciela. RPC dodawania zachowuje sygnaturę i format odpowiedzi. Ponowienie zgodnych parametrów zwraca 200 z utrwalonym wynikiem. Użycie tego samego klucza z innymi parametrami daje 409, także gdy odpowiadają aktualnemu wierszowi. Nowy klucz nadal pozwala dodać identyczny zakup.

**Contract dla kluczy sprzed migracji** Utrwal pola, ID, datę utworzenia i snapshot dostępne w chwili migracji. Gdy wcześniej zmieniono zakup z 2 na 3 sztuki i trigger usunął snapshot, porównanie używa 3 sztuk, a odpowiedź zachowuje `null`. W tym przypadku ponowienie 2 sztuk daje 409, a ponowienie 3 sztuk daje 200 z utrwalonym stanem migracji, także po kolejnej edycji. Istniejące wiersze bez klucza pozostają edytowalne.

#### 2. Weryfikacja migracji i kontraktu bazy

**Files** `scripts/test-purchases.mjs`, `scripts/purchase-integration-worker.mjs`, `scripts/test-rls.mjs`, `docs/reference/contract-surfaces.md`.

**Intent** Sprawdź migrację na zachowanych danych, realną transakcję i regresję kontraktu dodawania.

**Contract** Dodaj izolowany przebieg aktualizacji schematu uruchamiany przez `npm run test:purchases:local -- --migration`. Na osobnej lokalnej bazie z migracjami do S-01 utwórz trzy syntetyczne zakupy: zapis z kluczem i snapshotem, zapis z kluczem zmieniony bezpośrednio z 2 na 3 sztuki z wyczyszczonym snapshotem oraz wiersz bez klucza. Zastosuj S-03 do tej bazy bez resetu między przygotowaniem danych a weryfikacją. Porównaj liczbę wierszy, ID, właścicieli, pola, daty utworzenia i snapshoty, sprawdź nadane wersje oraz odczyt i ponowienia zgodne z ustalonym kontraktem, także po edycji migrowanego wiersza. Zwykły przebieg integracyjny uruchamiaj na bazie z docelowym schematem.

W zwykłym przebiegu sprawdź dwie próby zapisu z tą samą wersją, odmowę podmiany wersji lub danych utrwalonych dla klucza, bezpośrednią zmianę parametrów, odmowę dla obcego użytkownika i anonima oraz kontrolowany błąd po aktualizacji parametrów. Porównaj po błędzie parametry, wersję i snapshot ze stanem sprzed próby.

Dla nowego klucza utwórz 2 sztuki z wyceną V1 i zaktualizuj je do 3 sztuk z V2. W lokalnym teście rzeczywistego RPC użyj pierwotnego klucza i parametrów oraz przekaż inną poprawną datę, kwotę i wersję danych wyceny niż w V1. Zastosuj wzorzec z `scripts/purchase-preview-rpcs.mjs`. Sprawdź ten sam ID i V1 w odpowiedzi i w danych pierwszego zapisu oraz jeden bieżący wiersz z 3 sztukami i V2. Osobny test HTTP tego scenariusza sprawdza POST 200 z V1 dla pierwotnych pól oraz 409 po wysłaniu 3 sztuk z tym samym kluczem. Zapisz kontrakt wersji dla S-05. Obliczenia z wcześniejszej wersji parametrów muszą zostać odrzucone przy przyszłym zapisie wyceny.

### Success Criteria:

#### Automated Verification:

- Przebieg `npm run test:purchases:local -- --migration` wykazuje zgodność stanu przed i po migracji, a `npm run test:purchases:local` potwierdza kontrolę wersji, atomowość zapisu i rollback po wymuszonym błędzie.
- Odmowa zapisu przez drugie konto i anonima oraz izolacja właściciela przechodzą w `npm run test:purchases:local` i `npm run test:rls:local`.
- W `npm run test:purchases:local` ponowienie przez RPC z inną datą, kwotą i wersją wyceny zachowuje pierwszy wynik oraz poprawioną pozycję, a osobny test HTTP potwierdza POST 200 i 409.

## Phase 2: API i wycena

### Overview

Podepnij zapis korekty pod zweryfikowaną sesję i istniejący kontekst wyceny. Sprawdź połączenie handlera, silnika i bazy w workerd.

### Changes Required:

#### 1. Endpoint i usługa korekty

**Files** `src/pages/api/purchases/[id].ts` (nowy), `src/lib/purchase-api.ts`, `src/lib/purchase-validation.ts`, `src/lib/services/purchases.ts`, `src/types.ts`.

**Intent** Przelicz dane z poprawionego formularza i zapisz je z autoryzacją właściciela. Przenieś wersję wiersza do SSR i GET, żeby edytor znał wersję pobranych danych.

**Contract** `PATCH /api/purchases/:id` przyjmuje UUID w ścieżce, `expectedRevision` jako UUID i komplet pól `PurchaseInput`. Używa wspólnych zasad sesji, dokładnego `Origin`, JSON, ścisłej walidacji, błędów pól i `private, no-store` z POST. Klient nie podaje właściciela, kwot ani daty wyceny. Usługa bierze jedną datę z kontekstu serwera w Europe/Warsaw i wywołuje istniejący silnik przy tych samych regułach co dodanie. Zapis zwraca 200 z `purchaseId` i `revision`. Błędne dane dają 400, wygasła sesja 401, niezgodny Origin 403, niedostępny rekord 404, konflikt wersji 409, niewłaściwy typ treści 415. Błąd wewnętrzny ma stały komunikat 500, który pozwala klientowi potraktować wynik jako niepewny. Wymagaj `revision` w schemacie i typie wiersza używanego przez `get_own_purchases()` i GET/SSR. Rozszerz schemat wiersza listy niezależnie od współdzielonych pól. Parser i typ odpowiedzi dodawania zachowują kontrakt POST 201 i 200. W testach uzupełnij dane listy o `revision` i sprawdź pełne wcześniejsze odpowiedzi POST, także przy ponowieniu.

#### 2. Testy ścieżki edycji

**Files** `scripts/purchase-api.test.mjs`, `scripts/purchase-integration-worker.mjs` i lokalny punkt wejścia testu workerd.

**Intent** Zweryfikuj odpowiedzi HTTP i faktyczną wycenę edycji na pełnym odczycie właściciela.

**Contract** Pokryj zmianę parametrów i kapitału, zapis bez zmian, walidację okna sprzedaży, korektę nieprawidłowego starszego zakupu, błędy sesji i konflikt wersji. W pełnym przebiegu dostępnej wyceny sprawdź zmianę odsetek w utrwalonym snapshocie i w GET na zestawie z sekcji Testing Strategy. Sprawdź również przejście z dostępnej wyceny do `missing_cpi` przez rzeczywisty handler, silnik i RPC. W obu ścieżkach, PATCH i GET, użyj tego samego kontrolowanego zegara i resolvera przekazanych przez moduł testowy workerd. Dla braku CPI sprawdź sukces HTTP, kapitał 200,00 PLN, `null` odsetek i `missing_cpi` w bazie i GET. Ponowienie z pierwotną wersją po dokonanej zmianie ma dać 409 i pozostawić zapis. Użyj syntetycznych kont i istniejącego nadzorcy procesów, który obejmuje start oraz zamknięcie runtime.

### Success Criteria:

#### Automated Verification:

- Kontrakt PATCH, w tym kody błędów, granica sesji i Origin oraz wspólna walidacja z POST, przechodzi w `npm run test:purchases:unit`.
- W `npm run test:purchases:local` pełny przebieg PATCH → wycena → baza → GET potwierdza precyzyjne kwoty przed i po korekcie, korektę starszego wiersza i przejście z dostępnej wyceny do `missing_cpi`. Ponowienie ze starą wersją daje 409 i zachowuje zapis.
- Regresje reguł wyceny, lint, typy i kontrole konfiguracji przechodzą w `npm run test:bonds` oraz `npm run verify:cloudflare`.

## Phase 3: Edycja na dashboardzie

### Overview

Podłącz formularz edycji i obsługę odpowiedzi. Odbierz lokalnie wspólne odświeżenie listy i podsumowania.

### Changes Required:

#### 1. Formularz z danych listy

**Files** `src/components/portfolio/PurchaseList.tsx`, `src/components/portfolio/PurchaseForm.tsx`, `src/components/portfolio/Portfolio.tsx`.

**Intent** Dodaj akcję „Edytuj” przy zakupie i wykorzystaj istniejący formularz.

**Contract** Formularz pokazuje bieżące pola pozycji i przechowuje pobraną wersję jako wersję podstawy szkicu. Stopy pozostają ciągami dziesiętnymi. Jeden formularz jest aktywny naraz, a automatyczny odczyt zachowuje szkic i jego wersję podstawy. Błędy walidacji zachowują pola. Anulowanie nie wysyła żądania. Po zapisie lub anulowaniu oddaj fokus do przycisku pozycji, a gdy go nie ma, do nagłówka listy. Sprawdź klawiaturę, czytelne komunikaty oraz wąski ekran.

#### 2. Potwierdzenie, konflikt i utracona odpowiedź

**Files** `src/lib/portfolio-client.ts`, `src/components/hooks/usePortfolio.ts`, `src/components/portfolio/Portfolio.tsx`, `src/components/portfolio/PurchaseForm.tsx`, `scripts/portfolio-ui.test.mjs`.

**Intent** Pokaż użytkownikowi, co wiadomo po zapisie, i aktualizuj kwoty razem z listą.

**Contract** Po potwierdzonym zapisie natychmiast zastąp odczyt w toku nowym GET. Lista i podsumowanie korzystają z tej samej zaakceptowanej odpowiedzi, z datą wyceny i regułami kompletności S-02. Przy porażce odczytu zachowaj poprzednie kwoty z datą i informacją, że widok czeka na odświeżenie po zapisie. Przy 409 albo niejednoznacznej odpowiedzi użyj zastępującego GET. Hook przekazuje edytorowi dokładny, zaakceptowany `PurchaseList` z tego odczytu, również gdy odczyt trzeba powtórzyć z powodu zmiany dnia Warszawy. Odrzucone, anulowane i zastąpione żądania nie dostarczają danych do porównania. Formularz dodawania zachowuje dotychczasową informację o powodzeniu odczytu. Przy 409 pokaż pola i wersję z zaakceptowanej listy obok szkicu i pozwól świadomie ponowić zapis. Po utracie odpowiedzi porównaj znormalizowane pola z tej listy z zamrożonym szkicem wysłanej próby. Przy wyznaczaniu brakującego rekordu korzystaj z pełnej listy tego samego odczytu. Przy zgodności potwierdź stan z chwili GET. Sam odczyt nie rozstrzyga, która próba ustawiła te wartości. Przy różnicy pokaż aktualne wartości i zachowaj szkic. Przy braku wiersza pokaż niedostępność pozycji i zablokuj ponowny zapis na niej. Przy błędzie odczytu zachowaj stan niepewny i udostępnij ponowienie odczytu. Każdy kolejny zapis wymaga akcji użytkownika i aktualnej wersji po przeglądzie. Zastosuj istniejące reguły odrzucania spóźnionych odpowiedzi i widoczności danych po 401.

### Success Criteria:

#### Automated Verification:

- W `npm run test:portfolio-ui` przechodzą wypełnienie i normalizacja pól, odświeżenie po edycji, przekazanie zaakceptowanej listy mimo spóźnionego GET i zmiany dnia, konflikt, utrata odpowiedzi, brak wiersza, błąd odczytu i 401.
- Regresje dodawania, pełnego odczytu i konfiguracji przechodzą w `npm run test:purchases:unit`, `npm run test:purchases:local` i `npm run verify:cloudflare`.

#### Manual Verification:

- Na lokalnym koncie syntetycznym z dwoma zakupami korekta z 2 na 3 sztuki zmienia kapitał pozycji z 200,00 na 300,00 PLN i jej odsetki z 2,00 na 3,00 PLN. Na dzień warszawski podsumowanie zmienia się z 300,00 na 400,00 PLN kapitału i z 4,00 na 5,00 PLN odsetek. Po przeładowaniu wynik się zgadza.
- W lokalnej przeglądarce zakup zakończony i zakup ze starszymi błędnymi danymi można otworzyć. Przy korekcie dającej brak CPI widać zachowany kapitał, częściową sumę 7,28 PLN i jedną niedostępną wycenę. Sprawdzono też anulowanie, błędy formularza, powrót fokusu i wąski ekran.
- Dwie sesje tego samego konta pokazują konflikt ze starszym formularzem. Utrata odpowiedzi po zapisie 3 i późniejszy zapis 4 na drugim urządzeniu pozostawia 4 oraz szkic z 3. Próba obcego konta kończy się odmową.
- Po udanym zapisie i wymuszonym błędzie GET poprzednie kwoty są jawnie oznaczone. Ponowienie odczytu aktualizuje listę i podsumowanie razem. Kontrolowana zmiana dnia Warszawy i wygaśnięcie sesji zachowują komunikaty S-02.

## Testing Strategy

### Unit Tests:

Użyj istniejących runnerów Node. Do sprawdzenia kolejności odpowiedzi użyj kontrolowanych obietnic i zegara. Sprawdź równoważne zapisy stóp, np. `6.500000` i `6.5`, oraz odróżnienie braku od dokładnego zera w odczycie wyceny.

### Integration Tests:

W lokalnym workerd i Supabase użyj rzeczywistych handlerów i zapisów, dwóch kont i dwóch sesji właściciela. Asercje transakcji i skutków korekty sprawdzaj w bazie oraz w odpowiedzi GET. Zastosuj migrację również do bazy z zachowanymi danymi sprzed S-03. W zestawie kwot ustaw dzień warszawski 2022-09-23 oraz zakup EDO0632 z 2022-06-15 ze stopą pierwszego roku 3,65%. Po 100 dniach z 365 przypada 1,00 PLN na sztukę, więc korekta z 2 na 3 sztuki daje 2,00 → 3,00 PLN odsetek i 200,00 → 300,00 PLN kapitału. Drugi zakup tej samej emisji i daty ma jedną sztukę ze stopą 7,30%, czyli 2,00 PLN odsetek i 100,00 PLN kapitału. Suma wynosi 4,00 → 5,00 PLN odsetek i 300,00 → 400,00 PLN kapitału. Te wartości sprawdź w bazie i GET na poziomie pozycji oraz w podsumowaniu na poziomie portfela.

W osobnym scenariuszu ustaw dzień warszawski 2023-06-14. Popraw datę zakupu dwóch sztuk EDO0632 z 2022-06-15 na 2022-06-13. Po korekcie zakup wymaga CPI do drugiego okresu, którego kontrolowany resolver nie zwraca. Drugi zakup to jedna sztuka EDO0632 z 2022-06-15 ze stopą 7,30%. Kapitał portfela wynosi 300,00 PLN przed i po zapisie. Podsumowanie zmienia się z 14,56 PLN odsetek na 7,28 PLN z oznaczeniem częściowego wyniku i jednej niedostępnej wyceny. Regresję reguł silnika oprzyj o zestaw F-01 i istniejące porównania S-01.

### Manual Testing Steps:

1. Otwórz z listy zakup testowy, sprawdź pola, anuluj i ponownie otwórz. Zmień 2 sztuki na 3 na kontrolowanym zestawie i porównaj kapitał oraz odsetki wiersza i pełnego podsumowania z podanymi oczekiwaniami. Powtórz na wąskim ekranie. Osobno sprawdź korektę starego wiersza oraz zakup z niedostępnymi odsetkami.
2. Otwórz ten sam zakup w dwóch sesjach właściciela i odtwórz konflikt. Następnie zasymuluj utratę odpowiedzi po zapisie i sprawdź zarówno zgodny odczyt, jak i stan po późniejszej korekcie w drugiej sesji. Sprawdź odmowę dla osobnego konta.
3. Wymuś błąd GET po potwierdzonym zapisie, ponów odczyt i porównaj kwoty z kompletną listą. Sprawdź zmianę dnia i 401. W zapisie odbioru wskaż przypadki z symulowaną siecią, datą lub źródłem CPI.

## Performance Considerations

Otwarcie edycji korzysta z pobranego wiersza. Zapis typowej korekty wykonuje jedno przeliczenie na serwerze i jedną transakcję. Po zapisie korzysta z dotychczasowego pełnego GET, a podsumowanie powstaje z jego danych. Porównanie przy niepewnym zapisie dotyczy jednej pozycji.

## Migration Notes

Najpierw zastosuj dodatkową migrację bazy, która zachowuje sygnatury i kontrakt dotychczasowych RPC oraz uzupełnia wersje i dostępne dane do ponowień. Dopiero potem wdrożenie kodu może odczytywać nowe pole i wywoływać edycję. Przy wycofaniu kodu pozostaw migrację i dokonane korekty, aby poprzednia aplikacja odczytała zaktualizowane zakupy, a ponowienia POST nadal korzystały z danych utrwalonych dla danego klucza. Zweryfikuj zgodność poprzedniego GET i POST po migracji w fazie 1. Planuj i weryfikuj zmianę lokalnie. Wydanie hostowane podlega oddzielnemu procesowi.

## References

- [Brief](plan-brief.md), [przegląd planu](reviews/plan-review.md), [PRD](../../foundation/prd.md#functional-requirements), [roadmapa S-03](../../foundation/roadmap.md#s-03-poprawienie-zakupu-z-aktualnym-wynikiem) i [zgłoszenie #4](https://github.com/wstejka/asset-ledger/issues/4).
- [Odbiór S-01](../../archive/2026-11-19-add-purchase-with-current-interest/verification.md) i [plan S-02](../../archive/2026-11-20-current-portfolio-summary/plan.md).
- [Kontrakt zakupów](../../../docs/reference/contract-surfaces.md#purchase-api-and-valuation-snapshots), [lekcje projektu](../../foundation/lessons.md) i [workflow GitHub](../../../docs/github-workflow.md).

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles.

### Phase 1: Zapis i ochrona danych

#### Automated

- [x] 1.1 Przebieg `npm run test:purchases:local -- --migration` wykazuje zgodność stanu przed i po migracji, a `npm run test:purchases:local` potwierdza kontrolę wersji, atomowość zapisu i rollback po wymuszonym błędzie. — bed6084
- [x] 1.2 Odmowa zapisu przez drugie konto i anonima oraz izolacja właściciela przechodzą w `npm run test:purchases:local` i `npm run test:rls:local`. — bed6084
- [x] 1.3 W `npm run test:purchases:local` ponowienie przez RPC z inną datą, kwotą i wersją wyceny zachowuje pierwszy wynik oraz poprawioną pozycję, a osobny test HTTP potwierdza POST 200 i 409. — bed6084

### Phase 2: API i wycena

#### Automated

- [x] 2.1 Kontrakt PATCH, w tym kody błędów, granica sesji i Origin oraz wspólna walidacja z POST, przechodzi w `npm run test:purchases:unit`. — 8dcfc1f
- [x] 2.2 W `npm run test:purchases:local` pełny przebieg PATCH → wycena → baza → GET potwierdza precyzyjne kwoty przed i po korekcie, korektę starszego wiersza i przejście z dostępnej wyceny do `missing_cpi`. Ponowienie ze starą wersją daje 409 i zachowuje zapis. — 8dcfc1f
- [x] 2.3 Regresje reguł wyceny, lint, typy i kontrole konfiguracji przechodzą w `npm run test:bonds` oraz `npm run verify:cloudflare`. — 8dcfc1f

### Phase 3: Edycja na dashboardzie

#### Automated

- [x] 3.1 W `npm run test:portfolio-ui` przechodzą wypełnienie i normalizacja pól, odświeżenie po edycji, przekazanie zaakceptowanej listy mimo spóźnionego GET i zmiany dnia, konflikt, utrata odpowiedzi, brak wiersza, błąd odczytu i 401. — e44dcaa
- [x] 3.2 Regresje dodawania, pełnego odczytu i konfiguracji przechodzą w `npm run test:purchases:unit`, `npm run test:purchases:local` i `npm run verify:cloudflare`. — e44dcaa

#### Manual

- [x] 3.3 Na lokalnym koncie syntetycznym z dwoma zakupami korekta z 2 na 3 sztuki zmienia kapitał pozycji z 200,00 na 300,00 PLN i jej odsetki z 2,00 na 3,00 PLN. Na dzień warszawski podsumowanie zmienia się z 300,00 na 400,00 PLN kapitału i z 4,00 na 5,00 PLN odsetek. Po przeładowaniu wynik się zgadza. — e44dcaa
- [x] 3.4 W lokalnej przeglądarce zakup zakończony i zakup ze starszymi błędnymi danymi można otworzyć. Przy korekcie dającej brak CPI widać zachowany kapitał, częściową sumę 7,28 PLN i jedną niedostępną wycenę. Sprawdzono też anulowanie, błędy formularza, powrót fokusu i wąski ekran. — e44dcaa
- [x] 3.5 Dwie sesje tego samego konta pokazują konflikt ze starszym formularzem. Utrata odpowiedzi po zapisie 3 i późniejszy zapis 4 na drugim urządzeniu pozostawia 4 oraz szkic z 3. Próba obcego konta kończy się odmową. — e44dcaa
- [x] 3.6 Po udanym zapisie i wymuszonym błędzie GET poprzednie kwoty są jawnie oznaczone. Ponowienie odczytu aktualizuje listę i podsumowanie razem. Kontrolowana zmiana dnia Warszawy i wygaśnięcie sesji zachowują komunikaty S-02. — e44dcaa
