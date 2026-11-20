---
date: 2026-11-19T21:06:36+01:00
researcher: Codex
git_commit: 8d7f76761dec3127104edec4878b459db43a68c4
branch: master
repository: asset_ledger
topic: "S-01: dodanie zakupu i prywatna lista z odsetkami na dziś"
tags: [research, codebase, purchases, valuation, inflation, auth]
status: complete
last_updated: 2026-11-19
last_updated_by: Codex
last_updated_note: "Ponowna weryfikacja kodu i kontraktów; korekta kotwic oraz jawne ograniczenie odczytu GitHuba."
---

# Research: S-01, dodanie zakupu z odsetkami na dziś

**Date**: 2026-11-19T21:06:36+01:00

**Researcher**: Codex

**Git Commit**: `8d7f76761dec3127104edec4878b459db43a68c4`

**Branch**: `master`

**Repository**: `asset_ledger`

## Research Question

Co w aktualnym repozytorium można wykorzystać do S-01, jakie kontrakty trzeba zachować i czego brakuje do zapisu zakupu ROS/EDO/ROD oraz prywatnej listy z odsetkami na początek dzisiejszego dnia Europe/Warsaw?

Zakres wynika z [roadmapy](../../foundation/roadmap.md), sekcji S-01, oraz PRD. Roadmapa wiąże zmianę z [issue #2](https://github.com/wstejka/asset-ledger/issues/2) w `context/foundation/roadmap.md:203`. W ponownej weryfikacji nie udało się odczytać bieżącej treści issue ani komentarzy; nie są one niezależnie potwierdzonym źródłem tego uzupełnienia. Badanie obejmuje kod, konfigurację i zaakceptowane materiały repozytorium. Nie obejmuje implementacji, ponownego badania źródeł finansowych, audytu uruchomionych środowisk ani wyboru rozwiązania produktowego. `complete` oznacza zakończenie lokalnego rozpoznania, nie gotowość aplikacji lub kompletność produkcyjnej historii CPI.

## Summary

- Istnieją tabela zakupów z RLS oraz logowanie przez request-scoped klienta Supabase. W zbadanym przebiegu middleware weryfikuje użytkownika, ale przekierowanie niezalogowanego obejmuje prefiks `/dashboard`; nowa ścieżka API zakupów wymaga własnej obsługi tego warunku. Źródła: `supabase/migrations/20261117190000_create_purchases.sql:3`, `src/middleware.ts:32`, `src/middleware.ts:44`.
- W przejrzanym drzewie `src/pages` dashboard wyświetla konto i wylogowanie, bez przebiegu zakupów. W `src/lib`, `supabase/migrations`, `workers` i `scripts` nie znaleziono produkcyjnego silnika wyceny, zasilania CPI ani zapisu wyników. Tabela zakupów pozostawia wyceny do przyszłych migracji. Punkty kontrolne: `src/pages/dashboard.astro:7`, `supabase/migrations/20261117190000_create_purchases.sql:2`, `workers/jobs/index.ts:6`, `scripts/validate-bond-reference-cases.mjs:416`.
- Pakiet F-01 jest gotowym wejściem do implementacji: zaakceptowane reguły oraz JSON v1 z 36 wycenami i 12 przypadkami wyboru daty. To zestaw odniesienia, nie gotowy silnik ani pełne dane do zasilenia historii. Źródła: `docs/reference/contract-surfaces.md:55`, `docs/reference/bond-calculation-cases.json:1`, `docs/reference/bond-calculation-cases.json:1067`.
- Największą luką wejściową jest pierwsze zasilenie historii od CPI `2015-09`, z zachowaniem publikacji właściwych przy ustalaniu rocznych stóp. D8 dowodzi, że późniejsze rewizje bieżącego CSV nie mogą zastąpić tych wartości. Źródła: `docs/reference/bond-calculation-rules.md:879`, `docs/reference/bond-calculation-rules.md:923`.
- Lokalna konfiguracja API ma limit 1000 zwracanych wierszy. Wymaganie pełnej listy musi zostać zrealizowane bez cichego ucięcia; badanie nie sprawdzało limitu hostowanego projektu. Źródła: `supabase/config.toml:18`, `context/foundation/prd.md:58`.

## Detailed Findings

### 1. Zakres już ustalony w dokumentach

S-01 obejmuje ręczne parametry zakupu, trwały zapis i prywatną listę z emisją, datą zakupu, kwotą nominalną, odsetkami na dziś oraz przyciskiem „Dodaj nowe”. Dodanie ma od razu obliczać wynik. Brak danych obliczeniowych pozwala zapisać zakup, ale nie pozwala udawać zerowych odsetek. Źródła: `context/foundation/prd.md:30`, `context/foundation/prd.md:54`, `context/foundation/prd.md:58`, `context/foundation/prd.md:81`.

Podsumowanie portfela, edycja, filtr dat i cykliczna aktualizacja mają własne zadania. S-01 obejmuje pierwsze zweryfikowane zasilenie historii oraz kontrolę daty wyniku przy odczycie. Wynik sprzed dzisiejszego dnia nie może otrzymać etykiety dzisiejszego. Źródła: `context/foundation/roadmap.md:115`, `context/foundation/roadmap.md:119`, `context/foundation/roadmap.md:121`, `context/foundation/roadmap.md:135`, `context/foundation/roadmap.md:149`, `context/foundation/roadmap.md:164`.

F-01 ma w lokalnej roadmapie status `done`, a S-01 `ready`. Pytania 1–2 są rozstrzygnięte. Pytanie 3 o pogodzenie codziennego sprawdzania z limitem aktualności pozostaje otwarte dla końcowego odbioru S-06. To stan dokumentu, nie wynik nowego sprawdzenia środowiska. Źródła: `context/foundation/roadmap.md:50`, `context/foundation/roadmap.md:51`, `context/foundation/roadmap.md:210`.

### 2. Zakupy i brakujące dane wynikowe

W przejrzanym katalogu migracji znajduje się `20261117190000_create_purchases.sql`. Definiuje `public.purchases`: UUID, właściciela, typ, emisję, datę zakupu, liczbę sztuk, pierwszą stopę, marżę i czas utworzenia. Stopy mają jednostkę punktów procentowych i typ `numeric(10,6)`. Liczba sztuk jest dodatnim PostgreSQL `integer`; stopy są nieujemne, a NaN jest odrzucane. Źródło: `supabase/migrations/20261117190000_create_purchases.sql:1`.

Sprawdzony SQL kontroluje prefiks i kształt symbolu oraz zgodność z typem. Dla daty narzuca dolną granicę `2014-11-15`. Te warunki nie sprawdzają przynależności do rejestru F-01, rzeczywistego miesiąca emisji, okna sprzedaży ani daty przyszłej. To różnica między obecnym kontraktem SQL a zweryfikowanymi rzeczywistymi emisjami, nie dowód, że formularz powinien przyjmować dowolne takie wejście. Źródła: `supabase/migrations/20261117190000_create_purchases.sql:6`, `docs/reference/bond-calculation-rules.md:405`, `docs/reference/bond-calculation-rules.md:861`.

W tej tabeli nie ma kwot wyceny, dostępności odsetek, daty wyceny ani powiązania z wersją CPI. Komentarz migracji odkłada wyniki i dane zadań do przyszłych migracji. Indeks obejmuje `(user_id, purchase_date)`; nie ma w tym schemacie ograniczenia unikalności opisującego duplikat zakupu poza UUID. Źródło: `supabase/migrations/20261117190000_create_purchases.sql:2`.

Wniosek dla planowania: potrzebny jest kontrakt przechowania wyniku i jego daty oraz sposób powiązania z danymi obliczenia. Badanie nie wybiera tabeli, RPC ani modelu atomowości. Trzeba odróżnić poprawnie zapisany zakup z niedostępnymi odsetkami od nieudanego zapisu zakupu. Wymóg wynika z `context/foundation/prd.md:81`, a brak odpowiednich pól z migracji `:3`.

### 3. Weryfikacja użytkownika i granice dostępu

Middleware sprawdza konfigurację środowiska i przy jej odrzuceniu zwraca HTTP 503 z zakazem cache. W normalnym przebiegu tworzy klienta SSR, odczytuje `auth.getUser()` i zapisuje użytkownika lub null w locals. Następnie dla odpowiedzi propaguje nagłówki prywatności i odświeżenia sesji. Źródła: `src/middleware.ts:9`, `src/middleware.ts:27`, `src/middleware.ts:35`, `src/middleware.ts:46`.

Reguła przekierowania niezalogowanego używa listy `PROTECTED_ROUTES` z `/dashboard` i sprawdza `startsWith`. Nie zapewnia odrzucenia żądania do przyszłej ścieżki `/api/purchases`. Taka ścieżka otrzyma locals, ale musi świadomie użyć nullable użytkownika i klienta. Źródła: `src/middleware.ts:6`, `src/middleware.ts:44`, `src/env.d.ts:2`.

Klient SSR korzysta ze skonfigurowanego publicznego klucza aplikacji oraz cookies żądania. Cookies mają HttpOnly, SameSite=Lax i ścieżkę `/`; middleware przekazuje `secure=true` poza trybem local. Kontrola typu klucza nie zastępuje walidacji sesji w Supabase. Źródła: `src/lib/supabase.ts:14`, `src/middleware.ts:32`, `src/lib/deployment-config.ts:22`, `src/lib/deployment-config.ts:36`.

W migracji RLS ogranicza SELECT i DELETE do właściciela, INSERT sprawdza wynikowego właściciela, a UPDATE sprawdza właściciela przed i po zmianie. Własność domyślnie pochodzi z `auth.uid()`. Aplikacyjny filtr użytkownika nie zastępuje tych polityk. Źródło: `supabase/migrations/20261117190000_create_purchases.sql:17`.

Inspekcja middleware i ścieżek auth nie wykazała gotowego wspólnego guardu dla mutacji zakupów, w tym obsługi Origin/CSRF. Nie jest to ustalenie o zabezpieczeniach domyślnych frameworka, których tu nie badano. Canonicalizacja hosta w Google OAuth dotyczy innego kontraktu. Źródła: `src/pages/api/auth/google.ts:12`, `src/pages/api/auth/signin.ts:5`, `src/middleware.ts:8`.

### 4. UI i istniejące wzorce formularzy

Dashboard renderuje email i formularz wylogowania. W sprawdzonej stronie nie ma odczytu zakupów, listy, formularza dodawania ani etykiety dnia wyceny. Layout dostarcza style, bannery i slot; ma obecnie `lang="en"`. Nie przesądza to języka przyszłego UI portfela. Źródła: `src/pages/dashboard.astro:4`, `src/pages/dashboard.astro:7`, `src/layouts/Layout.astro:2`, `src/layouts/Layout.astro:14`.

Astro jest skonfigurowane jako SSR z React i adapterem Cloudflare. Formularz lokalnego logowania jest wyspą `client:load`; Google jest zwykłym odnośnikiem. Formularz React przechowuje stringi w stanie, ma błędy pól i natywny POST; handler blokuje wysłanie przy nieudanej walidacji klienta. To wzorzec do rozważenia, a nie zatwierdzony projekt formularza zakupów. Źródła: `astro.config.mjs:11`, `src/pages/auth/signin.astro:20`, `src/pages/auth/signin.astro:26`, `src/components/auth/SignInForm.tsx:13`, `src/components/auth/SignInForm.tsx:36`.

`FormField` obsługuje zwykły input, label, komunikat i hint. Jego sprawdzony interfejs nie udostępnia m.in. min/max/step/inputMode ani powiązań aria dla błędu i nie obsługuje selecta. `SubmitButton` korzysta z `useFormStatus`, lecz rzeczywistego działania pending przy natywnych akcjach nie sprawdzano w przeglądarce. Nie należy uznać go za potwierdzoną ochronę przed podwójnym zapisem. Źródła: `src/components/auth/FormField.tsx:8`, `src/components/auth/FormField.tsx:42`, `src/components/auth/SubmitButton.tsx:11`, `src/components/auth/SignInForm.tsx:43`.

Z istniejącego UI można wykorzystać Tailwind, tokeny i `Button`, ale miejsce formularza, porządek listy i formaty danych nie mają ustalonego kontraktu w zbadanym przebiegu. Źródła: `src/styles/global.css:1`, `src/components/ui/button.tsx:35`, `src/pages/dashboard.astro:7`.

### 5. Wycena i źródło historii CPI

Zaakceptowany rejestr F-01 opisuje 389 emisji w trzech grupach, stan na 2026-11-19. Kontrola 388 pobranych PDF i wyjątek EDO1125 odczytany z cache są jawnie rozróżnione. Przyszła emisja wymaga sprawdzenia warunków przed przypisaniem do grupy. Ten rejestr dowodów nie jest istniejącym produkcyjnym katalogiem runtime. Źródła: `docs/reference/bond-calculation-rules.md:7`, `docs/reference/bond-calculation-rules.md:9`, `docs/reference/bond-calculation-rules.md:405`.

Istotne kontrakty obliczeń nie wymagają nowej decyzji produktowej:

- Nominał to 100 PLN na sztukę; kapitał i całość odsetek brutto są osobnymi wielkościami. Pierwsza stopa i marża są w punktach procentowych. Źródło: `docs/reference/bond-calculation-rules.md:841`.
- CPI jest wskaźnikiem rok do roku o bazie 100, wybieranym według właściwej publikacji. Inflacyjny składnik stopy ma podłogę zero. Źródła: `docs/reference/bond-calculation-rules.md:843`, `docs/reference/bond-calculation-rules.md:847`.
- Kapitalizacja jest roczna, z pełną precyzją pośrednią; w niepełnym okresie przyrost jest liniowy względem rzeczywistych dni okresu. Źródło: `docs/reference/bond-calculation-rules.md:853`.
- Datą wyniku jest początek dnia Europe/Warsaw. Dzień zakupu daje zero, a naliczanie zatrzymuje się na planowym końcu. Końcowa nieujemna wartość jednej sztuki podlega HALF_UP przed mnożeniem liczby sztuk. Źródła: `docs/reference/bond-calculation-rules.md:859`, `docs/reference/bond-calculation-rules.md:867`.
- Przy brakującym wymaganym CPI kapitał pozostaje znany, a odsetki są niedostępne. Na samej rocznicy przypadki pierwszego roku mają wynik dostępny bez CPI nowego okresu, gdy liczba jego upłyniętych dni wynosi zero. Źródła: `docs/reference/bond-calculation-rules.md:875`, `docs/reference/bond-calculation-cases.json:101`.

Najwcześniejszy wymagany miesiąc danych to `2015-09`. F-01 potwierdziło wartości miesięcy w odczytanej kopii CSV, ale nie pełny historyczny rejestr dat publikacji. D8 wymaga zachowania odczytu właściwego przy ustalaniu okresu: późniejsza rewizja stycznia w bieżącej tabeli nie zmienia już ustalonej stopy. Wniosek: pierwsze zasilenie historii musi rozwiązać pochodzenie i wersje publikacji; pobranie dzisiejszego CSV nie jest samo w sobie dowodem odtworzenia historycznych okresów. Źródła: `docs/reference/bond-calculation-rules.md:879`, `docs/reference/bond-calculation-rules.md:883`, `docs/reference/bond-calculation-rules.md:925`.

Pełny odczyt i zliczenie JSON-a podczas badania dały 36 wycen: 20 `official-table` i 16 `synthetic-derived`, oraz 12 `dateSelectionCases`. W obserwacjach wycen są cztery różne rzeczywiste odczyty: 2015-09, 2016-02, 2016-09 i 2025-01. Pozostałe wejścia CPI występujące w scenariuszach są jawnie syntetyczne. Ta liczba dotyczy danych zmaterializowanych w fixture, nie zakresu artykułów w rejestrze źródeł. JSON nie jest pełnym seedem historii produkcyjnej. Źródła: `docs/reference/bond-calculation-cases.json:1`, `docs/reference/bond-calculation-cases.json:523`, `docs/reference/bond-calculation-cases.json:578`, `docs/reference/bond-calculation-cases.json:646`, `docs/reference/bond-calculation-cases.json:1050`, `docs/reference/bond-calculation-cases.json:1067`.

W sprawdzonej liście bezpośrednich dependencies nie ma biblioteki arytmetyki dziesiętnej. Walidator używa BigInt do kapitału, nie do produkcyjnego naliczania odsetek. Reprezentacja dokładnych obliczeń jest jeszcze decyzją techniczną; reguły precyzji i zaokrąglenia są ustalone. Źródła: `package.json:23`, `scripts/validate-bond-reference-cases.mjs:275`, `docs/reference/bond-calculation-rules.md:855`.

### 6. Pełna lista, aktualność i testy

`supabase/config.toml:18` ustawia lokalne `max_rows=1000`. Istniejący test listy RLS oczekuje jednego zakupu użytkownika w swojej fixture. Potwierdza izolację tego scenariusza, nie kompletność listy przekraczającej limit API. Źródło: `scripts/test-rls.mjs:38`.

W przyszłym odczycie potrzebny będzie zdefiniowany porządek i sposób pobrania kompletu zakupów. Z lokalnej konfiguracji nie wynika, że hostowany projekt ma ten sam limit. Z braku obecnej listy nie wynika też wybór między stronicowaniem widocznym dla użytkownika a technicznym pobieraniem kolejnych porcji. Wymaganie kompletności pozostaje wspólne obu mechanizmom. Źródła: `context/foundation/prd.md:58`, `src/pages/dashboard.astro:7`, `supabase/config.toml:18`.

W normalnym odczycie S-01 nie może podpisać starego wyniku jako dzisiejszego. Pozostaje do zaprojektowania odczyt po zmianie dnia i zachowanie strony pozostawionej otwartej przez warszawską północ. Cron nie dostarcza dziś rozwiązania: oba środowiska w sprawdzonym pliku jobs mają puste listy cron i `JOBS_ENABLED=false`, a entrypoint rzuca błąd przy próbie włączenia niezaimplementowanej pracy. Źródła: `context/foundation/roadmap.md:119`, `workers/jobs/wrangler.jsonc:10`, `workers/jobs/wrangler.jsonc:22`, `workers/jobs/index.ts:6`.

Istnieją następujące punkty oparcia dla przyszłej weryfikacji:

- `node:test` i `node:assert/strict` z bezpośrednimi importami modułów TS występują w testach auth i deployment. W sprawdzonym `package.json` nie ma testu istniejącego silnika wyceny, bo nie znaleziono go w badanym kodzie. Źródła: `scripts/auth-validation.test.mjs:1`, `scripts/deployment-config.test.mjs:1`, `package.json:14`.
- `test-rls.mjs` pokrywa odczyty i mutacje dwóch użytkowników, podszywanie się pod właściciela, upsert oraz anonimowy dostęp. Testy przyszłego endpointu i zapisu wyniku nie są częścią tych istniejących asercji. Źródła: `scripts/test-rls.mjs:8`, `scripts/test-rls.mjs:25`, `scripts/test-rls.mjs:56`, `scripts/test-rls.mjs:62`.
- Helper testowy rozdziela uprzywilejowane przygotowanie syntetycznych kont od zwykłych klientów, ogranicza cel do local lub konkretnego preview i usuwa utworzone konta w `finally`. Nie jest wzorcem dostarczenia uprzywilejowanego klucza do aplikacji. Źródło: `scripts/security-test-support.mjs:9`.
- Skrypt sesji buduje aplikację i uruchamia preview, a następnie testuje HTTP i cookies. Jego helper `browser()` jest klientem fetch, nie renderowaną przeglądarką. Nie potwierdza hydratacji React, pending formularza ani klawiaturowej obsługi nowego UI. Źródła: `scripts/with-short-local-tokens.mjs:38`, `scripts/test-session-refresh.mjs:12`.
- Kontrakt S-01 wymaga użycia przypadków przeciw rzeczywistemu silnikowi i konwersji dat, także w workerd. Obecny walidator struktury JSON tego nie wykonuje. Źródła: `docs/reference/contract-surfaces.md:63`, `scripts/validate-bond-reference-cases.mjs:416`.

Podczas tego badania nie uruchamiano testów produktu, buildów, lokalnej bazy ani zapytań o aktualny schemat zdalny. Inspekcja wyjaśnia istniejące mechanizmy, nie potwierdza ich dzisiejszego działania w hostowanym środowisku.

## Code References

- [Migracja zakupów](../../../supabase/migrations/20261117190000_create_purchases.sql), linie 1–38: pola, indeks i RLS.
- [Middleware](../../../src/middleware.ts), linie 6–49: locals, weryfikacja użytkownika, przekierowanie i cache.
- [Klient Supabase](../../../src/lib/supabase.ts), linie 14–30: klient SSR i cookies.
- [Dashboard](../../../src/pages/dashboard.astro), linie 7–28: obecny ekran bez portfela.
- [SignInForm](../../../src/components/auth/SignInForm.tsx), linie 13–43: przykład formularza React i natywnego POST.
- [Reguły F-01](../../../docs/reference/bond-calculation-rules.md), sekcje Calculation rules, Inflation coverage i D8: kontrakt domenowy.
- [Przypadki JSON](../../../docs/reference/bond-calculation-cases.json), tablice `cases` i `dateSelectionCases`: wejścia i oczekiwania.
- [Walidator fixture](../../../scripts/validate-bond-reference-cases.mjs), linie 275 i 416: kapitał BigInt i granica kontroli struktury.
- [Testy RLS](../../../scripts/test-rls.mjs), linie 8–82: izolacja na syntetycznych kontach.
- [Test sesji](../../../scripts/test-session-refresh.mjs), linie 12–48: przykład klienta HTTP z cookies.
- [Worker jobs](../../../workers/jobs/index.ts), linie 6–8: wyłączony scaffold.

## Architecture Insights

Obecny przebieg to Astro SSR z request-scoped klientem i użytkownikiem w locals, zwykłym kluczem aplikacji i RLS jako granicą danych. Nowy endpoint nie dziedziczy automatycznie dashboardowego przekierowania. To zastany wzorzec i istotna granica integracji, nie projekt nowej warstwy dostępu. Źródła: `astro.config.mjs:11`, `src/middleware.ts:32`, `src/middleware.ts:44`, migracja zakupów `:17`.

Wniosek z kontraktu F-01: obliczenia, wybór daty i dostęp do CPI powinny pozostać możliwe do sprawdzenia niezależnie od formularza oraz od przyszłego harmonogramu. Research nie ustala nazw nowych modułów, schematu wyników ani mechanizmu transakcji. Źródła: `docs/reference/contract-surfaces.md:60`, `docs/reference/contract-surfaces.md:63`, `context/foundation/roadmap.md:119`.

Przy późniejszym planowaniu należy użyć zaakceptowanych lekcji: brak nieuzasadnionego lodash i aktualizacja bieżących opisów przekazania po odbiorze, z zachowaniem historycznych decyzji. Źródło: `context/foundation/lessons.md:5`, `context/foundation/lessons.md:12`.

## Historical Context (from prior changes)

- **Potwierdzone**: F-01 dostarczyło reguły, grupy i przypadki odniesienia oraz udokumentowane porównanie PKO. Archiwalny raport opisuje osobne wyniki kapitału i odsetek. To zapis wcześniejszego odbioru, nie nowe porównanie wykonane w tym badaniu. Źródło: `context/archive/2026-11-19-verified-bond-calculation-rules/verification.md:67`.
- **Potwierdzone z ograniczeniem**: materiały mają rejestr zakresu CPI i pierwotne publikacje wybranych miesięcy, ale nie pełny produkcyjny backfill. Samo ukończenie F-01 nie dowodzi gotowego zasilenia danych aplikacji. Źródła: `docs/reference/bond-calculation-rules.md:883`, `docs/reference/bond-calculation-rules.md:931`.
- **Rozstrzygnięte**: poprawka F1 nadała przypadkom końca emisji dodatnią marżę. Oczekiwane odsetki 23,09 PLN odróżniają zatrzymanie od błędnego przedłużenia okresu dającego 23,10 PLN. Źródła: `docs/reference/bond-calculation-cases.json:943`, `context/archive/2026-11-19-verified-bond-calculation-rules/reviews/impl-review.md:36`.
- **Historyczny opis nie jest bieżącą blokadą**: D2 nadal zapowiada dowody fazy 2, lecz ich odbiór jest w raporcie, a F2 w triage ma decyzję „tylko lekcja”. To nie podważa poprawnych w tym dokumencie reguł ani dolnej granicy CPI. Źródła: `docs/reference/bond-calculation-rules.md:895`, `context/archive/2026-11-19-verified-bond-calculation-rules/verification.md:79`, `context/archive/2026-11-19-verified-bond-calculation-rules/reviews/impl-review.md:46`.

## Related Research

Bezpośrednim poprzednikiem tego badania jest pakiet F-01: [raport weryfikacji](../../archive/2026-11-19-verified-bond-calculation-rules/verification.md), [przegląd implementacji](../../archive/2026-11-19-verified-bond-calculation-rules/reviews/impl-review.md) oraz [rejestr kontraktów](../../../docs/reference/contract-surfaces.md). Nie są to nowe ustalenia dotyczące aktualnie uruchomionych usług.

## Open Questions

Poniższe punkty są przekazaniem do planowania. Research nie wybiera za właściciela produktu i nie zmienia wymagań.

1. **Pierwsze zasilenie historii i pochodzenie danych.** Trzeba ustalić sprawdzalny sposób przygotowania, przechowania i odbioru historii publikacji lub ogłoszonych stóp. Luka dotyczy wykonania backfillu, a nie ponownego wyboru dolnej granicy czy odrzucenia D8. Dane syntetyczne z fixture nie mogą zostać przedstawione jako historia GUS.
2. **Emisja i data spoza rejestru.** SQL dopuszcza szerszy zbiór niż zweryfikowane okna F-01. Nie ustalono aplikacyjnego zachowania dla nieznanej emisji, daty poza jej sprzedażą ani zakupu przyszłego. Nie należy utożsamiać nieprawidłowego wejścia z poprawnym zakupem, któremu brakuje CPI.
3. **Zapis zakupu i wyniku.** Do ustalenia pozostają model persystencji, spójność po niepowodzeniu obliczenia lub zapisu wyniku, ochrona przed niezamierzonym powtórzeniem wysłania i sposób zachowania dokładnych liczb. Sam brak CPI ma już rozstrzygnięte zachowanie produktowe.
4. **Pełna lista.** Potrzebne są kolejność i reguła remisów oraz mechanizm odczytu bez cichego ucięcia. Aktualny limit hostowanego API nie został sprawdzony; lokalny limit jest znany. Nie ma zatwierdzonego limitu liczby zakupów użytkownika.
5. **Interakcje i formaty.** Brakuje wyboru miejsca formularza, języka nowego UI, formatów wpisywania i wyświetlania dat oraz stóp, zachowania wpisanych danych po błędzie i komunikatu zapisu z niedostępnymi odsetkami. Istniejące komponenty auth nie rozstrzygają tych wyborów.
6. **Aktualność i odbiór.** Trzeba wybrać mechanizm wyniku po zmianie dnia, także dla otwartej strony, oraz zaprojektować sprawdzenie silnika i UTC w workerd. Obecne testy sesji nie zastępują tego odbioru. Zdalne migracje i aktualny stan preview wymagają weryfikacji podczas realizacji, zanim zostaną uznane za gotowe zależności.

Badanie zakończyło mapowanie tych obszarów na sprawdzone źródła. Nie zmieniono kodu produktu, roadmapy, GitHuba, archiwum ani ustawień wdrożeń. Nie otwierano prywatnych plików PKO i nie kopiowano danych portfela do materiału badania. Zaktualizowano istniejący dokument; metadane aktywnej zmiany obsługuje helper skilla.

## Follow-up verification, 2026-11-19

Ponowna inspekcja przy tym samym HEAD `8d7f76761dec3127104edec4878b459db43a68c4`, z metadanymi środowiska odczytanymi o `2026-11-19T21:10:56+01:00`, potwierdziła opisane granice implementacji. Równolegle sprawdzono ścieżki zakupów, auth, UI i testów oraz kontrakty wyceny i dowody historyczne. Nie stwierdzono sprzeczności wymagającej zmiany głównych wniosków. Poprawiono kotwice wymogu sprawdzenia rzeczywistego silnika i konwersji dat na `docs/reference/contract-surfaces.md:63`.

Na potrzeby `/10x-plan` pozostają rozdzielone następujące fakty i prace:

- Reguły obliczeń są przyjętym kontraktem. Brakuje ich implementacji i sprawdzenia przez przypadki odniesienia w docelowym runtime. Źródła: `docs/reference/contract-surfaces.md:55`, `docs/reference/contract-surfaces.md:63`, `workers/jobs/index.ts:6`.
- Historia CPI od `2015-09` jest wymaganiem zasilenia S-01. Jej przygotowanie musi zachować właściwe publikacje; nie jest to ponowne otwarcie ustalonej dolnej granicy ani zgoda na syntetyczne dane. Źródła: `context/foundation/roadmap.md:117`, `docs/reference/bond-calculation-rules.md:931`.
- Istniejące RLS oraz request-scoped klient są punktami integracji. Nowy przebieg musi dodać własną obsługę niezalogowanego API, walidację wejścia i persystencję wyniku. Źródła: `src/middleware.ts:44`, `supabase/migrations/20261117190000_create_purchases.sql:2`, `supabase/migrations/20261117190000_create_purchases.sql:17`.
- Podsumowanie i cykliczne odświeżanie pozostają odpowiednio S-02 i S-05. Kontrola daty odczytanego wyniku należy już do S-01. Źródło: `context/foundation/roadmap.md:119`.

Ograniczenie tej weryfikacji: konektor GitHub zwrócił 404 dla issue #2 i komentarzy, a próba odczytu przez `gh` zakończyła się błędem połączenia. Nie potwierdzono bieżących dodatkowych decyzji w dyskusji issue. Przed oparciem planu na takiej dyskusji należy ją odczytać; lokalny zakres S-01 ma bezpośrednie źródło w `context/foundation/roadmap.md:101` i `context/foundation/prd.md:56`. Nie uruchamiano buildów ani testów produktu. Powtórne parsowanie fixture służyło sprawdzeniu liczności i pochodzenia danych opisanych w sekcji 5, bez weryfikacji obliczeń silnika.
