<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: S-05. Automatycznie aktualny stan portfela

- **Plan**: [plan.md](../plan.md)
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3
- **Date**: 2026-11-21
- **Revision**: `ede9feb..75458e3` oraz bieżąca decyzja o odbiorze 3.4. Dokumentację S-07 pominięto.
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 2 warnings, 2 observations

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | WARNING |
| Scope Discipline    | PASS    |
| Safety & Quality    | WARNING |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | PASS    |

## Dowody według faz

- **Faza 1.** Migracja zachowuje historię CPI, deterministyczną wersję zestawu, pierwszą odpowiedź przy replay i izolację uprawnień roli zadania. Odbiór ręczny 1.4 odnotowano przed dalszą implementacją w commicie `cca9672`. [Raport fazy 1](impl-review-phase-1.md)
- **Faza 2.** Worker i aplikacja używają zatwierdzonego zestawu CPI i wspólnego silnika. Testy na lokalnym Supabase potwierdziły ochronę rewizji, daty i aktywnej wersji zbioru oraz zgodność ścieżek SSR, GET, POST i PATCH. Wyjątki opisują F1 i F2. Ręczny odbiór 2.4 odnotowano w `dc9cb0b`. [Raport fazy 2](impl-review-phase-2.md)
- **Faza 3.** Dziennik dokumentuje rzeczywistą awarię i skuteczne ponowienie na preview, zgodność dwóch wycen i wersji CPI, pomiar dla 1001 zakupów oraz przywrócenie pustego harmonogramu i usunięcie JWT. Punkt 3.4 ma odbiór zgodności wycen w zakresie zatwierdzonym przez właściciela. Ręczny test komunikatu podczas awarii został jawnie wyłączony z kryterium. Dostarczenie alertu należy do S-08. Ten przegląd korzystał z zapisanych dowodów preview i nie uruchamiał hostowanego crona. [Dziennik weryfikacji](../verification.md)

## Findings

### F1 — Otwarty dashboard może nadal pokazywać awarię po udanym ponowieniu

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — poprawka musi współpracować z odświeżeniem po edycji i z anulowaniem wcześniejszych odczytów.
- **Dimension**: Safety & Quality
- **Location**: [usePortfolio.ts:36](../../../../src/components/hooks/usePortfolio.ts#L36)
- **Detail**: Interwał wywołuje odczyt tylko przy zmianie daty albo przekroczeniu 04:30 UTC. Gdy otwarta karta po tej godzinie pokazuje awarię, pominięcie lub trwające przeliczenie, późniejsze ukończenie tego samego dnia nie wyzwala odczytu. Status i wyceny mogą pozostać nieaktualne do zmiany fokusu lub przejścia do kolejnego dnia. Nieudany odczyt na granicy okna również zużywa tę okazję, ponieważ znaczniki zmieniają się przed wywołaniem `refresh()`. To nadal otwarte F5 z przeglądu fazy 2.
- **Fix**: Odświeżaj widoczną kartę z ograniczoną częstotliwością, gdy dzienny stan jest nierozstrzygnięty lub ostatni odczyt się nie udał. Przestań odpytywać po zaakceptowaniu ukończonego przebiegu. Dodaj scenariusz, w którym karta pozostaje widoczna od awarii do ukończenia.
  - **Zaleta**: Stan aktualizuje się bez działania użytkownika.
  - **Koszt**: Dodatkowe odczyty podczas oczekiwania i konieczność zachowania obecnych zabezpieczeń przed nakładaniem się odświeżeń.
  - **Pewność**: HIGH. Warunek odczytu wynika bezpośrednio z kodu.
  - **Niezweryfikowane**: Odtworzenie scenariusza w otwartej karcie na hostowanym preview.
- **Decision**: SKIPPED. Właściciel zdecydował pominąć poprawkę w S-05.

### F2 — Rejestr łączy brak CPI z nieprawidłowymi danymi zakupu

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — poprawka dotyczy kontraktu i migracji rejestru.
- **Dimension**: Plan Adherence
- **Location**: [20261121153000_guard_valuation_freshness.sql:84](../../../../supabase/migrations/20261121153000_guard_valuation_freshness.sql#L84)
- **Detail**: Plan wymaga odnotowania przyczyny w liczniku po wyczyszczeniu snapshotu starszego zakupu o niepoprawnym wejściu. Worker rozpoznaje `invalid_purchase_data`, a SQL czyści snapshot, po czym oblicza jeden `unavailable_count` również dla `missing_cpi`. Z rejestru zakończonego przebiegu nie można ustalić, ile pozycji wymaga poprawienia danych, a ile czeka na CPI. Odczyt pojedynczej pozycji nadal pokazuje przyczynę.
- **Fix**: Dodaj w migracji osobny licznik nieprawidłowych zakupów i zachowaj istniejący `unavailable_count` jako sumę. Sprawdź w teście przebieg z obydwoma powodami.
  - **Zaleta**: Rejestr pokazuje przyczynę bez zmiany istniejącej semantyki sumy.
  - **Koszt**: Addytywna migracja i test kontraktu.
  - **Pewność**: HIGH. Obie przyczyny trafiają do tej samej sumy w końcowej funkcji publikacji.
  - **Niezweryfikowane**: Częstość występowania nieprawidłowych danych historycznych.
- **Decision**: SKIPPED. Właściciel zdecydował pominąć poprawkę w S-05.

### F3 — Procedura próby nadal wymaga dowodu, z którego właściciel zrezygnował

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — wystarczy uzgodnić dwa kroki w procedurze z zakresem odbioru.
- **Dimension**: Plan Adherence
- **Location**: [deploy-plan.md:736](../../../deployment/deploy-plan.md#L736)
- **Detail**: Kroki 3 i 4 nadal nakazują zatrzymanie próby bez odczytu komunikatu z dashboardu. Właściciel w punkcie 3.4 zrezygnował z tego ręcznego potwierdzenia dla S-05. Przy powtórzeniu operator może przerwać próbę mimo potwierdzonej awarii w rejestrze.
- **Fix**: W procedurze S-05 wymagaj `source_unavailable` w rejestrze, a odczyt dashboardu opisz jako opcjonalny. Zachowaj odrębne kryteria S-08.
- **Decision**: SKIPPED. Właściciel zdecydował pominąć tę rozbieżność w S-05.

### F4 — Przy utracie odpowiedzi po zapisie Cloudflare może zgłosić mylący błąd

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🔎 MEDIUM — uzgadnianie wyniku wymaga odczytu stanu konkretnej próby z bazy.
- **Dimension**: Safety & Quality
- **Location**: [index.ts:225](../../../../workers/jobs/index.ts#L225)
- **Detail**: Jeśli transakcja publikacji zatwierdziła wyceny, ale Worker utraci odpowiedź RPC, `published` pozostaje fałszem. Baza zachowa `completed` i odmówi oznaczenia próby jako nieudanej, a Worker zaloguje błąd i zakończy wywołanie wyjątkiem. Dane są zachowane, ale log Cloudflare może przeczyć rejestrowi Supabase. W przyszłym S-08 ten przypadek mógłby też pominąć heartbeat.
- **Fix**: Przy niejednoznacznym wyniku publikacji odczytaj stan tej próby z bazy przed zgłoszeniem błędu. Jeśli stanu nadal nie da się potwierdzić, zaloguj niepewny wynik jako taki.
  - **Zaleta**: Log i rejestr są spójne po potwierdzonym zapisie.
  - **Koszt**: Dodatkowy zawężony odczyt i test transportu po zatwierdzeniu transakcji.
  - **Pewność**: HIGH co do ścieżki obsługi błędu.
  - **Niezweryfikowane**: Utrata odpowiedzi w trakcie hostowanej próby.
- **Decision**: SKIPPED. Właściciel zdecydował pominąć tę obserwację w S-05.

## Verification

- `npm run test:reference-data` — PASS, 16 testów.
- `npm run test:portfolio-jobs:data` — PASS, migracja, pochodzenie CPI, replay, blokady i role. Tymczasowa baza usunięta.
- `npm run test:portfolio-jobs:local` — PASS, świeży lokalny Supabase i workerd. Sprawdzono wygasłą blokadę, równoległą zmianę zakupów, opóźniony przebieg, awarię GUS, ponowienie z niezmienionym CPI, odczyty SSR i GET, zapisy POST i PATCH, replay i izolację.
- `npm run test:portfolio-jobs:unit` — PASS, 27 testów.
- `npm run test:bonds:workerd` — PASS, 36 wycen F-01 i 12 dat warszawskich po uruchomieniu z dostępem do loopback.
- `npm run test:purchases:local` — PASS, scenariusze baseline, amounts i missing-cpi w lokalnym workerd.
- `npm run test:purchases:unit` — PASS, 20 testów.
- `npm run test:portfolio-ui` — PASS, 28 testów.
- `ASTRO_TELEMETRY_DISABLED=1 npm run verify:cloudflare` — PASS, lint, diagnostyka Astro (0 błędów), 8 testów wdrożenia i 4 testy autoryzacji.
- Odbiór 3.1–3.2 oraz ręczne potwierdzenia 1.4, 2.4 i 3.4 oceniono na podstawie zapisanych dowodów. Brak bieżącego odczytu produkcji jest zgodny z zakresem S-05.
