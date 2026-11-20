<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Add purchase with current interest

- **Plan**: context/changes/add-purchase-with-current-interest/plan.md
- **Scope**: Phase 2 of 5, Silnik wyceny
- **Reviewed phases**: 2
- **Date**: 2026-11-20
- **Commit**: abea28f
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 2 warnings, 0 observations
- **Triage**: F1 FIXED; F2 ACCEPTED-AS-RULE, lesson only, current runner remains unfixed. NEEDS ATTENTION remains because F2 is unresolved in code.

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | WARNING |
| Scope Discipline    | PASS    |
| Safety & Quality    | WARNING |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | PASS    |

## Findings

### F1 — Test odrzuci poprawne rozszerzenie historii CPI

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: scripts/bond-calculation.test.mjs:165
- **Detail**: Asercja `resolveInflation("2027-01-01") === null` wiąże test produkcyjnego providera z obecnym końcem manifestu. Poprawne dodanie odczytu za listopad 2026, opublikowanego w grudniu, tworzy fixing dla stycznia 2027, więc test zacznie odrzucać prawidłowe dane. Potwierdzono to przez rozszerzenie kopii datasetu wyłącznie w pamięci: istniejący resolver zwraca obserwację dla tego fixingu, a dokładna asercja kończy się `ERR_ASSERTION`. Nie zapisano fikcyjnej publikacji w repozytorium. To ten sam rodzaj ograniczenia wzrostu danych, który usunięto w fazie 1 commitem `8619f08`; `scripts/reference-data.test.mjs:115` wyznacza brakujący okres z danych, a test od linii 140 sprawdza poprawne rozszerzenie. Plan wymaga rosnącego zakresu CPI. Bieżące wyceny pozostają poprawne, problem dotyczy przyszłej aktualizacji pakietu i wiarygodności bramki testowej.
- **Fix**: Sprawdzaj brak fixingu na kontrolowanym, wstrzykniętym datasecie, a test rzeczywistego manifestu pozostaw dla potwierdzonych historycznych publikacji; usuń zależność od stałej przyszłej daty i dodaj regresję wzrostu danych.
- **Decision**: FIXED, 2026-11-20. Usunięto asercję ze stałą datą z testu manifestu. Nowy test wyznacza następny okres z ostatniego fixingu i na kontrolowanej kopii w pamięci sprawdza brak przed rozszerzeniem, dostępność po rozszerzeniu, kolejny brak oraz zachowanie historycznej publikacji i oryginalnego datasetu. Nie zmieniono danych produkcyjnych ani silnika.

### F2 — Runner workerd może zawisnąć podczas nieudanego startu

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: scripts/test-bonds-workerd.mjs:11
- **Detail**: `await unstable_dev(...)` nie ma limitu czasu ani nadzoru nad nieudanym uruchomieniem. Timeout 30 sekund w linii 31 zaczyna działać dopiero po otrzymaniu uchwytu Workera, a `finally` w linii 50 nie może posprzątać środowiska, gdy `worker` nadal jest undefined. Zainstalowany Wrangler tworzy readiness promise bez ścieżki odrzucenia, a po starcie czeka na zdarzenie gotowości przed udostępnieniem `stop()`; potwierdzono w `node_modules/wrangler/wrangler-dist/cli.js`, implementacja `unstable_dev` około linii 377100–377246. W tej sesji implementacyjnej zaobserwowano taki przypadek: nieobsługiwana data zgodności spowodowała komunikat błędu, lecz polecenie wymagało Ctrl-C. Zmiana daty fixture na zgodną z aplikacją naprawiła poprawny przebieg, lecz nie ścieżkę awarii. Awaria startu lokalnego runtime może więc pozostawić bramkę bez końcowego statusu i procesu sprzątającego.
- **Fix**: Uruchamiaj właściwy runner w nadzorowanym procesie potomnym z limitem całego przebiegu; po przekroczeniu limitu zakończ jego procesy potomne i zwróć czytelny niezerowy status. Sam `Promise.race()` nie wystarcza, ponieważ nie zatrzymuje oczekującego środowiska Wrangler.
  - Strength: Obejmuje start, żądanie oraz zamknięcie, również gdy Wrangler nie zwróci uchwytu do sprzątania.
  - Tradeoff: Dodaje niewielką warstwę nadzoru procesu i wymaga sprawdzenia sprzątania po kontrolowanym błędzie startu.
  - Confidence: HIGH — brak deadline'u jest widoczny w runnerze, a zawieszenie wystąpiło w tej samej sesji przy nieobsługiwanej dacie.
  - Blind spot: Nie sprawdzono proponowanego nadzoru ani przenośności sprzątania procesów poza macOS.
- **Decision**: ACCEPTED-AS-RULE: Ograniczaj czas całego przebiegu lokalnego runtime. Na polecenie użytkownika z 2026-11-20 zapisano regułę w `context/foundation/lessons.md`. Lesson only; nie naprawiono runnera i nie oznaczono F2 jako FIXED.

## Verification

- `npm run test:bonds`: PASS po poprawce F1, 57/57. Obejmuje 36 wycen F-01, 12 przypadków daty i 9 dodatkowych testów walidacji/providera, w tym regresję wzrostu historii CPI.
- `npm run test:bonds:workerd`: PASS, 36 wycen F-01 i 12 przypadków daty w lokalnym workerd; proces zakończony kodem 0. Wykonano poza sandboxem ze względu na lokalny port loopback; bez publikacji lub sekretów.
- `ASTRO_TELEMETRY_DISABLED=1 WRANGLER_WRITE_LOGS=false npm run verify:cloudflare`: PASS. Lint czysty, Astro: 0 błędów, 0 ostrzeżeń, 0 hints w 58 plikach; 8 testów konfiguracji wdrożeń i 4 testy auth przeszły. Zmienne wyłączają zapisy telemetrii/logów poza sandboxem, nie zmieniają zakresu sprawdzeń.
- `npm run validate:inflation-history`: PASS po poprawce F1, 16/16 testów danych odniesienia; 134 publikacje i 134 jawne fixingi od 2015-09 do 2026-10.
- Manual 2.4: PASS. Użytkownik wprost odebrał wyniki fazy 2 i punkt 2.4 w tej rozmowie przed zatwierdzeniem commita. Przypadki F-01 i testy pokazują wszystkie trzy grupy, brak CPI jako null, zaokrąglenie na sztukę i zatrzymanie po końcu. Nie domniemywano nowego porównania PKO ani odbioru preview.

## Scope and evidence

- Zakres ustalono z commita `abea28f`, którego SHA przypisano wszystkim czterem punktom fazy 2 w Progress. Przejrzano 16 zmienionych plików; oczekiwania fixture F-01 pozostały bez zmian.
- Dwa niezależne przeglądy objęły zgodność z planem oraz bezpieczeństwo, niezawodność i wzorce repozytorium. Nie znaleziono błędu w arytmetyce, kalendarzu, doborze publikacji CPI, walidacji obsługiwanych zakupów ani granicach modułów.
- Zgodne elementy: PurchaseInput i ValuationResult; nieujemne dokładne ułamki BigInt; nominał 100 PLN; roczna kapitalizacja bez pośrednich zaokrągleń; ACT365/366; HALF_UP jednej sztuki przed quantity; brak zbędnego CPI przy a=0; koniec naliczania po terminie; wstrzykiwany instant Warszawy; jawne fixing → publication ID.
- Dodatkowy `scripts/fixtures/bond-reference-runner.ts` jest zaakceptowanym adapterem testowym, współdzielonym przez Node i workerd. Aktualizacje roadmapy i kontraktów wynikają z przyjętej lekcji o przekazaniu po odbiorze. Nie stanowią rozszerzenia produktu.
- Nie zmieniono bazy, API, UI, produkcji, cronów ani archiwum. Nie dodano zależności lub lodash.
- Postęp całego planu na wejściu: 8/21. Przejrzano wyłącznie fazę 2; fazy 3–5 pozostają poza zakresem tego raportu. Raport nie zmienia checkboxów Progress.
- Jedyna zastana zmiana robocza to wpisanie SHA `abea28f` do punktów 2.1–2.4 w plan.md po commicie. Pozostawiono ją bez zmian. Raport i status `impl_reviewed` są zmianami tego przeglądu. Po triage zmieniono wyłącznie test F1, dopisano regułę F2 do lessons.md i uaktualniono liczbę testów w rejestrze kontraktów. Silnik i runner pozostają bez zmian. Wszystkie te pliki wraz z zastanym wpisem SHA w plan.md są przygotowywane do jednego commita naprawczego; commit wymaga osobnego zatwierdzenia.
