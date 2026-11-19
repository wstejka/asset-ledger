# F-01: Potwierdzone reguły wyceny i przypadki odniesienia Implementation Plan

## Overview

Zmiana `verified-bond-calculation-rules`, powiązana z [issue #1](https://github.com/wstejka/asset-ledger/issues/1), dostarcza zweryfikowane reguły oraz przypadki odniesienia dla pierwszej wyceny ROS, EDO i ROD. Wyniki mają umożliwić implementację S-01 bez zgadywania zasad dat, inflacji i zaokrągleń.

Plan uzgodniono 2026-11-19. Użytkownik zatwierdził trzy fazy, weryfikację grupami emisji o udokumentowanych wspólnych zasadach, dostarczenie przykładu PKO podczas realizacji oraz własną decyzję o ewentualnej korekcie reguł PRD.

## Current State Analysis

PRD określa sześć zaakceptowanych reguł i wymagania dokładności. Dotychczasowe badanie opisuje trzy przykładowe emisje z 2022 roku, a nie cały historyczny zakres. Brakuje rejestru pokrycia emisji, dowodów dla granic dat i dokładnie połowy grosza, wyznaczonego początku danych GUS oraz zestawu wartości odniesienia.

Istnieje tabela `public.purchases` z danymi zakupu, ale nie ma silnika wyceny, historii inflacji ani domenowych testów obliczeń. Narzędzia repozytorium używają skryptów `.mjs` i wbudowanego runnera Node. Bazą rozpoznania jest commit `942d3bf5ab54e60e0566be54a9d3f7c470929754`; podczas planowania nie uruchamiano testów produktu ani badań zewnętrznych reguł obligacji.

## Desired End State

Implementer S-01 otrzymuje dokument zasad z dowodami, pełne przypisanie obsługiwanych emisji do zweryfikowanych grup, maszynowo czytelne przypadki odniesienia i zapis zakończonego porównania PKO. Pytania 1–2 PRD i roadmapy mają odpowiedzi oparte na źródłach, a każda wymagana granica ma określone zachowanie i ścieżkę sprawdzenia.

Zakończenie F-01 wymaga dowodów, nie tylko poprawnego formatu plików. Brak źródła, nierozstrzygnięta sprzeczność lub brak odpowiedniego odniesienia PKO zatrzymuje odbiór. Nie ograniczamy wtedy po cichu zakresu obsługiwanych obligacji.

### Key Discoveries:

- `context/foundation/roadmap.md:81`: F-01 kończy się dowodami i kryteriami odbioru, bez silnika ani warstwy danych.
- `context/foundation/prd.md:67`: PKO rozstrzyga odbiór; błąd najwyżej 0,1% osobno dla kapitału i odsetek, a zero odniesienia wymaga dokładnego zera.
- `context/foundation/prd.md:85`: sześć reguł jest zatwierdzonych produktowo; historyczne pokrycie, zgodność dzienna i niektóre granice wymagają potwierdzenia.
- `supabase/migrations/20261117190000_create_purchases.sql:1`: oprocentowanie i marża są w punktach procentowych, data zakupu zaczyna się 2014-11-15, liczba obligacji jest dodatnią liczbą całkowitą.
- `scripts/auth-validation.test.mjs:1`: istnieje konwencja `node:test` i `node:assert/strict`; nowy walidator nie potrzebuje dodatkowego frameworka.
- `docs/github-workflow.md:14`: roadmapa jest źródłem statusów, synchronizowanych w jednym kierunku do GitHuba.

## What We're NOT Doing

- Silnik wyceny, obliczenia produkcyjne, nowe tabele, importer GUS, API i interfejs portfela należą do kolejnych zadań.
- Nie zmieniamy logowania, RLS, konfiguracji wdrożeń ani wyłączonych zadań cyklicznych.
- Nie dodajemy podatku, wcześniejszego wykupu, obligacji czteroletnich, prognoz ani interfejsu historycznej daty wyceny. Daty historyczne są potrzebne wyłącznie do sprawdzania przypadków.
- Nie zapisujemy prywatnego portfela, zrzutów konta PKO ani rzeczywistych danych zakupów właściciela w repozytorium.
- Nie traktujemy wyników własnego przyszłego silnika ani arkusza pomocniczego jako niezależnego źródła oczekiwanych kwot.
- Planowanie nie oznacza ukończenia F-01, odblokowania S-01 ani zgody na implementację produktu.

## Implementation Approach

Najpierw zinwentaryzować emisje rzeczywiście dostępne do zakupu w obsługiwanym przedziale od 2014-11-15 do daty badania. Dla każdej wskazać dokument źródłowy i grupę zasad. Grupowanie wymaga wykazania zgodności postanowień dotyczących obliczeń; wspólny prefiks ROS/EDO/ROD lub podobne oprocentowanie nie wystarczą. Różnica stopy wpisywanej przez użytkownika nie musi tworzyć nowej grupy, ale zmiana kapitalizacji, dat, wyboru CPI lub zaokrągleń już wymaga osobnej analizy.

Następnie wyprowadzić przypadki referencyjne z oficjalnych tabel, dokumentów i porównania PKO. Syntetyczne przypadki graniczne muszą być oznaczone i opierać się na niezależnie potwierdzonej regule. Walidator sprawdza strukturę oraz pokrycie danych, nie zastępuje oceny źródeł i nie implementuje naliczania odsetek.

Jeżeli źródła przeczą zatwierdzonej zasadzie, udokumentować rozbieżność, wpływ liczbowy i rekomendację. Właściciel zatwierdza korektę przed uznaniem danej reguły za rozstrzygniętą. Nie wpisywać teraz niezweryfikowanych rozstrzygnięć jako faktów.

## Phase 1: Potwierdzenie zasad i zakresu danych

### Overview

Ustalić pokrycie historyczne, zweryfikować reguły i wyprowadzić wymagany zakres danych inflacji.

### Changes Required:

#### 1. Rejestr zasad, źródeł i grup emisji

**File**: `docs/reference/bond-calculation-rules.md` (nowy)

**Intent**: Zebrać dowody potrzebne do implementacji, rozróżniając zatwierdzone wymagania od ustaleń potwierdzonych dokumentami. Zapewnić sprawdzalne pokrycie całego obsługiwanego przedziału.

**Contract**: Dokument ma sekcje `Scope and coverage`, `Sources`, `Rule groups`, `Calculation rules`, `Inflation coverage` i `Discrepancies`. Każda emisja w zakresie ma identyfikator, przedział sprzedaży, źródło i identyfikator grupy; każda grupa ma uzasadnienie równoważności oraz przypisane reguły. Rejestr źródeł podaje stabilne ID, oficjalny URL, tytuł, datę dostępu oraz stronę, paragraf lub komórkę pozwalającą odtworzyć ustalenie. Zapis obejmuje datę zamknięcia inwentaryzacji i procedurę sprawdzenia nowych emisji przed użyciem tych samych reguł.

Rejestr ma trzy tabele Markdown stanowiące kontrakt odczytu dla walidatora. Pod `Sources` wymaga kolumn `source_id`, `url`, `title`, `accessed_on`, `locator`; pod `Rule groups` kolumn `rule_group_id`, `source_ids`, `rationale`; pod `Scope and coverage` kolumn `issue`, `sale_start`, `sale_end`, `rule_group_id`, `source_ids`. Każda z tych sekcji zawiera dokładnie jedną tabelę rejestru. Identyfikatory źródeł i grup są unikalnymi slugami kebab-case; `source_ids` jest niepustą listą ID rozdzielonych przecinkami, bez odwołań zakodowanych w prozie. Daty mają format `YYYY-MM-DD`. Tekst uzasadnień może odsyłać do rozwinięcia poniżej tabeli. Walidator identyfikuje kolumny po nazwach, niezależnie od kolejności, wyrównania i otaczających spacji; obsługuje separator Markdown oraz escapowane pionowe kreski, ale komórki nie są wielowierszowe. Brak tabeli, wymaganej kolumny, duplikat ID albo nieznane odwołanie kończy walidację błędem. Dodatkowa proza nie wpływa na odczyt rejestru.

Reguły obejmują ręczne stopy w punktach procentowych, nominał 100 PLN, nieujemną inflację, roczną kapitalizację, dzienny przyrost brutto, długość okresu, rocznice i 29 lutego, koniec emisji oraz dokładnie połowę grosza. Oddzielić kapitał bez odsetek od wartości z odsetkami. Potwierdzić kolejność zaokrąglenia jednej obligacji i mnożenia przez liczbę sztuk oraz zgodność z tabelami, zamiast wywodzić ją z domyślnego zaokrąglenia JavaScript.

W `Inflation coverage` wskazać konkretny najwcześniejszy miesiąc danych GUS i wyprowadzenie z pierwszego okresu wymagającego indeksacji dla najwcześniejszych dopuszczalnych zakupów. Rozróżnić miesiąc danych, miesiąc publikacji i początek okresu odsetkowego; używać wyłącznie serii rok do roku o bazie 100. Sprawdzić dostępność wymaganych danych, nie budować importera. Brak historycznej emisji danego rodzaju w części przedziału potwierdzić źródłem, nie tworzyć fikcyjnych emisji.

### Success Criteria:

#### Automated Verification:

- Dokument zasad jest poprawnie sformatowany: `npx --no-install prettier --check docs/reference/bond-calculation-rules.md`.

#### Manual Verification:

- Właściciel zaakceptował pokrycie emisji grupami, dowody reguł i wyprowadzenie najwcześniejszego miesiąca CPI; wszystkie sprzeczności wymagające korekty PRD mają jego rozstrzygnięcie.

**Implementation Note**: Po weryfikacji automatycznej zatrzymać fazę do potwierdzenia odbioru ręcznego. Gdy brakuje dowodu, zapisać konkretną lukę i warunek jej zamknięcia; nie oznaczać fazy jako ukończonej.

## Phase 2: Przypadki odniesienia i porównanie z PKO

### Overview

Przygotować powtarzalny zestaw przypadków dla S-01 oraz niezależnie sprawdzić zgodność przyjętych reguł z PKO.

### Changes Required:

#### 1. Publiczne i syntetyczne przypadki odniesienia

**File**: `docs/reference/bond-calculation-cases.json` (nowy)

**Intent**: Zapisać wejścia i oczekiwane wyniki niezależne od przyszłego silnika. Umożliwić późniejszym testom użycie tego samego zestawu.

**Contract**: Główny obiekt zawiera `schemaVersion: 1`, `cases` i `dateSelectionCases`. Przypadek wyceny w `cases` zawiera stabilne `id`, `ruleGroupId`, `bondType`, `issue`, `purchaseDate`, `valuationDate`, `quantity`, `firstYearRate`, `margin`, `inflationObservations`, `expected`, `evidence` i `tags`. Daty mają format ISO daty kalendarzowej, liczba sztuk jest dodatnią liczbą całkowitą, stopy i indeksy są dziesiętnymi stringami; stopy mają jednostkę punktów procentowych. Każda obserwacja CPI podaje `dataMonth`, `publicationDate`, `index` i `sourceId`. `expected` zawiera `status`, `capitalPln` i `interestPln`. `expected.status` ma wartość `available` albo `unavailable`. `expected.capitalPln` zawsze jest stringiem kwoty z dwoma miejscami dziesiętnymi i oznacza wyłącznie nominał razy liczbę sztuk. Przy `expected.status: available` pole `expected.interestPln` jest stringiem kwoty z dwoma miejscami dziesiętnymi, także dla wyniku 0,00 PLN; przy `expected.status: unavailable` musi być `null`. Inne kombinacje są błędem kontraktu.

`evidence` podaje rodzaj `official-table` lub `synthetic-derived`, identyfikatory źródeł oraz lokalizator i opis wyprowadzenia. Nie umieszczać rzeczywistych danych właściciela, nawet po usunięciu nazwiska. Syntetyczne przypadki nie są oznaczane jako pomiary PKO. Co najmniej jeden przypadek reprezentuje każdą grupę; dodatkowe pokrywają zakup dziś, pierwszy dzień naliczania, rocznicę i jej sąsiednie dni, okresy 365/366 dni, 29 lutego, przejście roku i zmianę czasu w Warszawie, kapitalizację wieloletnią, dodatnią/zerową/ujemną inflację, dokładnie połowę grosza i sąsiednie wartości, mnożenie zaokrąglonej wartości przez liczbę sztuk, dzień końca emisji i dzień po nim, brak potrzebnego CPI oraz granicę zakupów 2014-11-15. Przypadki datowe zawierają oczekiwane granice okresu i liczbę dni w opisie dowodu. Wewnętrzna data przypadku jest stała, bez zależności od zegara uruchomienia walidacji.

Osobna tablica `dateSelectionCases` zawiera obiekty z polami `id`, `instantUtc`, `timeZone`, `expectedValuationDate` i `tags`. `instantUtc` jest pełnym znacznikiem ISO 8601 zakończonym `Z`, `timeZone` ma stałą wartość `Europe/Warsaw`, a `expectedValuationDate` ma format `YYYY-MM-DD`. ID są unikalne w całym pliku, także między obiema tablicami. Zestaw zawiera pary chwil przed i po lokalnej północy zimą i latem, przed i po obu zmianach czasu oraz przy przejściu roku. Wymagane tagi kategorii to `winter-midnight`, `summer-midnight`, `dst-start`, `dst-end`, `year-boundary`; każda kategoria ma co najmniej dwa przypadki pokazujące obie strony granicy. Dla zmiany jesiennej uwzględnić dwie różne chwile UTC przypadające na powtarzaną godzinę lokalną. Oczekiwane daty i uzasadnienia doboru chwil sprawdzić niezależnie podczas odbioru danych, zapisując metodę w `verification.md`. Przypadki z samymi datami w `cases` sprawdzają arytmetykę dni; `dateSelectionCases` ustala oczekiwany wybór daty dla konkretnej chwili. F-01 przygotowuje dane odniesienia, bez implementacji funkcji konwersji czasu.

#### 2. Walidacja kontraktu danych

**Files**: `scripts/validate-bond-reference-cases.mjs` (nowy), `package.json`

**Intent**: Wykrywać uszkodzenia trwałego zestawu odniesienia przed wykorzystaniem go w S-01.

**Contract**: `npm run validate:bond-references` uruchamia lokalną walidację JSON bez sieci, bazy i sekretów; sukces kończy kodem 0, błąd kodem niezerowym z ID przypadku i polem. Sprawdza wersję schematu, typy i jednostki, rzeczywiste daty, unikalność ID, powiązania źródeł i grup z trzema tabelami dokumentu fazy 1 według opisanego kontraktu odczytu, pokrycie grup i wymaganych kategorii granicznych, strukturę CPI i rozróżnienie wyniku niedostępnego od zera. Sprawdza kapitał wobec nominału i liczby sztuk bez błędów zmiennoprzecinkowych. Dla `dateSelectionCases` sprawdza obecność obu stron każdej wymaganej kategorii, poprawność znaczników UTC, stałą strefę, format oczekiwanej daty i globalną unikalność ID. Sprawdzenie formatu oraz tagów nie potwierdza semantyki konwersji; oczekiwane wartości odbiera się niezależnie, a rzeczywistą funkcję sprawdzają testy S-01. Nie oblicza oczekiwanych odsetek, nie narzuca niepotwierdzonego przesunięcia miesiąca CPI i nie traktuje tagu jako dowodu poprawności wyniku. Korzysta z natywnych API Node; bez nowych zależności.

#### 3. Porównanie z PKO i zapis pokrycia

**File**: `context/changes/verified-bond-calculation-rules/verification.md` (nowy)

**Intent**: Zachować audytowalny wynik porównania bez publikowania prywatnego portfela.

**Contract**: Podczas realizacji użytkownik dostarcza poza repozytorium przykład PKO: emisję, datę zakupu, liczbę sztuk, stopy, kapitał, odsetki i dzień odniesienia. Uzgodnić znaczenie kwot PKO oraz moment naliczenia z początkiem dnia Europe/Warsaw i kwotami brutto z PRD; kwoty netto lub z opłatą nie są porównywalnym odniesieniem. Porównanie wykonać lokalnie, na podstawie udokumentowanych wyprowadzeń, bez budowy produkcyjnego silnika.

Dla każdej niezerowej wartości PKO sprawdzić `abs(wynik - PKO) / abs(PKO) * 100 <= 0,1%`, osobno dla kapitału i odsetek; odniesienie 0,00 PLN wymaga dokładnie 0,00 PLN. W repozytorium zapisać metodę, datę przeprowadzenia weryfikacji, potwierdzenie porównywalności, anonimowy identyfikator kontroli i wynik pass/fail osobno dla kapitału i odsetek, bez kwot, danych zakupów i zrzutów konta. Surowe materiały i szczegółowy raport pozostają w uzgodnionym przez właściciela miejscu poza repozytorium. Nie kopiować ich do logów, commitów ani issue.

Jeden przykład PKO jest punktem startowym, nie automatycznym dowodem dla wszystkich grup. Raport wskazuje, co potwierdza PKO, co oficjalna tabela, a co syntetyczny przypadek. Jeśli przykład nie pozwala sprawdzić wymaganych rozstrzygnięć, określić dodatkowy potrzebny dowód i uzyskać go przed odbiorem.

### Success Criteria:

#### Automated Verification:

- Zestaw przechodzi walidację kontraktu i pokrycia: `npm run validate:bond-references`.
- Walidator przechodzi lint: `npx --no-install eslint scripts/validate-bond-reference-cases.mjs`.
- Zmienione dane, skrypt i raport mają poprawny format: `npx --no-install prettier --check docs/reference/bond-calculation-cases.json scripts/validate-bond-reference-cases.mjs package.json context/changes/verified-bond-calculation-rules/verification.md`.

#### Manual Verification:

- Właściciel potwierdził porównanie PKO osobno dla kapitału i odsetek według tolerancji PRD, wystarczające pokrycie dowodami oraz brak prywatnych danych w diffie.

**Implementation Note**: Odbiór ręczny wymaga udziału właściciela. Brak przykładu PKO, brak dowodu połowy grosza lub nieporównywalne kwoty zatrzymują zakończenie fazy; walidacja JSON nie zastępuje tych dowodów.

## Phase 3: Odbiór i przekazanie do S-01

### Overview

Utrwalić potwierdzone odpowiedzi i przygotować jednoznaczny kontrakt wejściowy dla implementacji silnika.

### Changes Required:

#### 1. Aktualizacja dokumentacji wymagań i rejestru kontraktów

**Files**: `context/foundation/prd.md`, `context/foundation/roadmap.md`, `docs/reference/contract-surfaces.md`

**Intent**: Zamknąć pytania 1–2 dowodami z poprzednich faz i wskazać źródło reguł dla S-01 bez powielania całego badania.

**Contract**: W PRD sekcje `Calculation rules` i `Open Questions`, a w roadmapie `Open Roadmap Questions` oraz F-01 zawierają potwierdzone odpowiedzi i odnośniki do dowodów. Zachować identyfikację pytań 1–2 i odróżnić ich rozwiązanie od otwartego pytania 3 roadmapy o aktualność danych. Korekta zatwierdzonej reguły wymaga decyzji właściciela zapisanej z uzasadnieniem. Rejestr kontraktów wskazuje dokument zasad, JSON v1, jednostki, definicję kapitału/odsetek i komendę walidacji jako wejście do S-01. Dokumenty nie oznaczają przyszłego silnika jako przetestowanego.

#### 2. Końcowy zapis weryfikacji i przekazania

**File**: `context/changes/verified-bond-calculation-rules/verification.md`

**Intent**: Powiązać każde kryterium issue #1 z dowodem i umożliwić świadomy odbiór F-01.

**Contract**: Raport ma mapowanie pięciu kryteriów odbioru issue do dokumentów, źródeł i wyników kontroli. Zawiera ustalone grupy reguł, odnośniki do przypadków, konkretny początek historii CPI, rozstrzygnięte odstępstwa i warunki wykorzystania zestawu w S-01. Brakujące dowody pozostają jawne i blokują odbiór. Status wykonania zapisuje się wyłącznie w `## Progress` planu. Cykl implementacji aktualizuje roadmapę do `in-progress` i odzwierciedla status na GitHubie zgodnie z `docs/github-workflow.md`; zakończenie i archiwizacja są odrębnym krokiem `/10x-archive`, nie zapisem tego planu. Dopiero po potwierdzeniu ukończenia F-01 przeliczyć gotowość zależnych zadań. Używać `Refs #1`, bez automatycznego zamykania issue przez merge.

### Success Criteria:

#### Automated Verification:

- Końcowy zestaw nadal przechodzi walidację: `npm run validate:bond-references`.
- Końcowa dokumentacja ma poprawny format: `npx --no-install prettier --check docs/reference/bond-calculation-rules.md docs/reference/contract-surfaces.md context/foundation/prd.md context/foundation/roadmap.md context/changes/verified-bond-calculation-rules/verification.md`.
- Diff nie zawiera błędów whitespace: `git diff --check`.

#### Manual Verification:

- Właściciel odebrał wszystkie pięć kryteriów issue #1, odpowiedzi na pytania 1–2 i przekazanie do S-01; nie pozostały nierozstrzygnięte reguły ani wymagane dowody.

**Implementation Note**: Po sprawdzeniach automatycznych uzyskać potwierdzenie odbioru przed oznaczeniem ręcznego kryterium jako spełnionego. Sam komplet dokumentów nie uprawnia do zamknięcia issue.

## Testing Strategy

### Unit Tests:

Walidacja zestawu jest kontrolą kontraktu danych, nie testem silnika. Sprawdzić również, że walidator odrzuca duplikat ID, nieistniejącą datę, brak źródła, nieznaną grupę, brak wymaganej kategorii i zero podstawione za wynik niedostępny. Można użyć tymczasowych kopii danych poza repozytorium; nie dodawać frameworka ani testów powielających implementację walidatora.

### Integration Tests:

Nie ma integracji aplikacyjnej w F-01. Przyszłe testy S-01 muszą użyć `cases` przeciw rzeczywistemu silnikowi, a `dateSelectionCases` przeciw funkcji wyznaczającej dzień Europe/Warsaw z przekazanej chwili UTC; oba rodzaje sprawdzić również w workerd. Pozytywny wynik walidacji zestawu nie potwierdza wykonania tych testów. Build, testy RLS i sesji nie dostarczają nowych dowodów dla tej zmiany.

### Manual Testing Steps:

1. Prześledzić mapowanie emisja → grupa → postanowienia źródła → przypadek odniesienia, także na granicach zmian zasad.
2. Niezależnie sprawdzić wyprowadzenia granic dat, kapitalizacji i dokładnie połowy grosza oraz oczekiwane daty `dateSelectionCases`; oddzielić regułę potwierdzoną źródłem od przykładu syntetycznego.
3. Porównać lokalnie dane PKO dla tego samego zakupu i dnia, kapitał i odsetki osobno, z tolerancją oraz warunkiem dokładnego zera.
4. Przejrzeć diff pod kątem prywatnych danych, zgodności PRD z dowodami i kompletności pięciu kryteriów issue.

## Performance Considerations

Walidator działa lokalnie na małym zestawie danych, bez sieci. Nie wprowadzamy limitów czasu działania silnika ani optymalizacji produkcyjnych przed jego powstaniem. Wysiłek zależy od liczby rzeczywistych zmian zasad i dostępności archiwalnych źródeł; oczekiwane 3–5 sesji roboczych to szacunek, nie termin gwarantowany.

## Migration Notes

Brak migracji danych i zmian środowisk. Nowe dokumenty i zestaw JSON są wersjonowanym kontraktem dla następnej zmiany. Nie modyfikować archiwów. Przy aktualizacji reguł zachować identyfikatory istniejących przypadków i źródeł; zmiana znaczenia schematu wymaga jawnego podniesienia wersji oraz aktualizacji konsumentów.

## References

- [Issue F-01 #1](https://github.com/wstejka/asset-ledger/issues/1), odczytane 2026-11-19; pięć kryteriów odbioru, brak komentarzy.
- `context/foundation/roadmap.md:81`, zakres F-01; `:210`, pytania roadmapy.
- `context/foundation/prd.md:67`, dokładność; `:85`, reguły; `:121`, pytania 1–2.
- `context/foundation/shape-notes.md`, źródło GUS i wcześniejsze decyzje.
- `context/foundation/tech-stack.md`, zaakceptowany stos; `context/foundation/lessons.md`, natywne API zamiast nowych zbędnych zależności.
- `docs/reference/contract-surfaces.md:46`, istniejący kontrakt danych zakupów.
- `docs/github-workflow.md`, synchronizacja statusów i zasady zamknięcia.
- `scripts/auth-validation.test.mjs:1`, konwencja narzędzi Node; `eslint.config.js:73`, skrypty `.mjs`.
- Oficjalne URL-e ROS0628, EDO0632, ROD0634 i GUS zapisane w PRD oraz shape-notes są punktami startowymi badania fazy 1, a nie nowo zweryfikowanymi dowodami tego planu.

## Progress

### Phase 1: Potwierdzenie zasad i zakresu danych

#### Automated

- [x] 1.1 Dokument zasad jest poprawnie sformatowany: `npx --no-install prettier --check docs/reference/bond-calculation-rules.md`. — 096acc7

#### Manual

- [x] 1.2 Właściciel zaakceptował pokrycie emisji grupami, dowody reguł i wyprowadzenie najwcześniejszego miesiąca CPI; wszystkie sprzeczności wymagające korekty PRD mają jego rozstrzygnięcie. — 096acc7

### Phase 2: Przypadki odniesienia i porównanie z PKO

#### Automated

- [x] 2.1 Zestaw przechodzi walidację kontraktu i pokrycia: `npm run validate:bond-references`. — 8774fba
- [x] 2.2 Walidator przechodzi lint: `npx --no-install eslint scripts/validate-bond-reference-cases.mjs`. — 8774fba
- [x] 2.3 Zmienione dane, skrypt i raport mają poprawny format: `npx --no-install prettier --check docs/reference/bond-calculation-cases.json scripts/validate-bond-reference-cases.mjs package.json context/changes/verified-bond-calculation-rules/verification.md`. — 8774fba

#### Manual

- [x] 2.4 Właściciel potwierdził porównanie PKO osobno dla kapitału i odsetek według tolerancji PRD, wystarczające pokrycie dowodami oraz brak prywatnych danych w diffie. — 8774fba

### Phase 3: Odbiór i przekazanie do S-01

#### Automated

- [x] 3.1 Końcowy zestaw nadal przechodzi walidację: `npm run validate:bond-references`. — d23f89a
- [x] 3.2 Końcowa dokumentacja ma poprawny format: `npx --no-install prettier --check docs/reference/bond-calculation-rules.md docs/reference/contract-surfaces.md context/foundation/prd.md context/foundation/roadmap.md context/changes/verified-bond-calculation-rules/verification.md`. — d23f89a
- [x] 3.3 Diff nie zawiera błędów whitespace: `git diff --check`. — d23f89a

#### Manual

- [x] 3.4 Właściciel odebrał wszystkie pięć kryteriów issue #1, odpowiedzi na pytania 1–2 i przekazanie do S-01; nie pozostały nierozstrzygnięte reguły ani wymagane dowody. — d23f89a
