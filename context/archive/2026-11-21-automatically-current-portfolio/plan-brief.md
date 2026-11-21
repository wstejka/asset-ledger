# S-05. Automatycznie aktualny stan portfela

> [Pełny plan](plan.md) · [Research](research.md)

## What & Why

Raz dziennie Worker sprawdzi publikacje CPI GUS i przeliczy odsetki na dziś. Użytkownik ma widzieć zarówno datę wyceny, jak i problemy ze źródłem, ukończeniem przebiegu lub kompletnością odsetek.

## Starting Point

Dashboard przy odczycie przelicza zakupy na dzień warszawski z CPI dołączonego do aplikacji. Silnik jest współdzielony z dodaniem i edycją. Worker zadań ma wyłączony harmonogram. [Research](research.md#summary)

## Desired End State

Lista i podsumowanie pokazują spójne wyceny z ostatniego zatwierdzonego zbioru CPI. Działają również przed dziennym cronem. Jeśli sprawdzenie się nie uda albo brakuje danych do części wycen, widok to sygnalizuje, a niezależny monitor wykrywa pominięte uruchomienie.

## Key Decisions Made

| Decyzja        | Wybór                                                                                       | Powód                                                             | Źródło              |
| -------------- | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ------------------- |
| Historia CPI   | Osobna tabela publikacji w Supabase, zachowane źródło i wersja użyta do ustalenia stopy.    | Korekta GUS nie może zmienić oprocentowania ustalonego wcześniej. | Użytkownik, D8      |
| Bez nowego CPI | Udane sprawdzenie w rejestrze i dzisiejsza wycena z ostatniego CPI. Bez nowego rekordu CPI. | Zmiana daty wpływa na odsetki, także przy tej samej wersji CPI.   | Użytkownik          |
| Odczyt         | Wspólny zbiór CPI dla Workera i aplikacji. Aplikacja liczy na bieżąco na odczycie.          | Wyceny działają przed cronem i od razu po edycji.                 | Plan, research      |
| Spójność       | Publikacja chroniona rewizją, kolejnością i aktualną próbą.                                 | Starszy przebieg nie nadpisze nowszych danych ani edycji.         | Plan, kontrakt S-03 |
| Podział prac   | Trzy fazy. Faza 1 w osobnym PR.                                                             | Schemat, historia i uprawnienia mają oddzielny odbiór.            | Użytkownik          |

## Scope

- S-05 obejmuje migrację i historię CPI, rejestr, cykliczne wyceny, stan w aplikacji oraz próbę crona i niezależnego monitoringu w preview.
- Stały cron i pomiar aktualności na produkcji należą do S-06. Rozstrzygnięcie gwarancji 24 godzin od publikacji pozostaje warunkiem odbioru S-06. [Roadmapa](../../foundation/roadmap.md#L222-L224)

## Architecture / Approach

Worker weryfikuje datowane publikacje, wycenia z przypiętej wersji CPI i zapisuje rezultat w Supabase. Transakcja łączy publikację nowych danych i ukończenie dziennych wycen. Dashboard używa zatwierdzonego zbioru, bieżących parametrów i tej samej logiki wyceny. Heartbeat wychodzi po trwałym ukończeniu przebiegu.

## Phases at a Glance

| Faza                            | Co dostarcza                                                   | Główne ryzyko                                |
| ------------------------------- | -------------------------------------------------------------- | -------------------------------------------- |
| 1. CPI i rejestr przebiegów     | Migracja, import historii i uprawnienia. Osobny PR.            | Zmiana wcześniejszego ustalenia stopy.       |
| 2. Worker i widok portfela      | Dzienne przeliczenie, bezpieczna publikacja i komunikaty w UI. | Równoległa edycja albo opóźnione ponowienie. |
| 3. Cron na preview i monitoring | Przebieg, awaria, odzyskanie i potwierdzony alert w izolacji.  | Pomylenie próby uruchomienia z ukończeniem.  |

**Prerequisites** Lokalny schemat po S-03 i zweryfikowany manifest. Do fazy 3 potrzebne są odizolowane preview oraz dopuszczenie monitora przez właściciela.

**Estimated effort** Wysoka złożoność. Szacunek to trzy sesje implementacyjne, z osobnym odbiorem preview i alertu. Czas zależy od konfiguracji monitoringu i odczekania na próbę crona.

## Open Risks & Assumptions

- Pobranie rzeczywistej publikacji i tabeli GUS wymaga potwierdzenia w workerd.
- Uprawnienie zadania musi być sprawdzone w runtime przed wdrożeniem preview. Aplikacja korzysta z obecnego modelu sesji i RLS.
- Proponowana pora docelowa to 02:00 UTC. Codzienne sprawdzenie oraz alert same nie gwarantują limitu 24 godzin przy awarii lub pominięciu.

## Success Criteria (Summary)

- Dzień bez nowej publikacji zapisuje sprawdzenie i nową dzienną wycenę, zachowując tę samą historię CPI.
- Po awarii widok pokazuje stan danych. Równoległe edycje i ponowienia nie niszczą nowszych wycen ani historii publikacji.
- Preview potwierdza ukończenie cyklicznego zadania, odzyskanie działania oraz odbiór alertu o pominięciu.

## References

- [Pełny plan](plan.md)
- [Research S-05](research.md)
- [Kryteria odbioru S-05](https://github.com/wstejka/asset-ledger/issues/6)
- [Plan wdrożenia zadań](../../deployment/deploy-plan.md#phase-4-daily-jobs-gus-and-calculation-safeguards)
