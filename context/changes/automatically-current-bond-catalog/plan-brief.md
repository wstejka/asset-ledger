# S-07. Automatycznie aktualny katalog emisji

> [Pełny plan](plan.md) · [Research](research.md)

## What & Why

Po publikacji nowej serii ROS, EDO lub ROD użytkownik może wybrać ją w formularzu bez wydawania nowej wersji aplikacji. Katalog z Supabase jest źródłem dla formularza, walidacji i wycen.

## Starting Point

Aplikacja i Worker wycen korzystają z JSON z 389 emisjami. Seed zawiera okna sprzedaży i reguły, a obecne zakupy przechowują własne stawki. [Research](research.md#dane-startowe-i-dotychczasowe-zakupy)

## Desired End State

Osobny Worker codziennie wykrywa publikacje i dodaje zweryfikowane pozycje. W formularzu dodawania znane stawki pojawiają się jako edytowalne wartości początkowe. Użytkownik nadal zapisuje zakupy historyczne i otrzymuje zgodne wyceny dla nowej emisji w aplikacji i S-05.

## Key Decisions Made

| Decyzja | Wybór | Powód | Źródło |
| --- | --- | --- | --- |
| Źródła i termin | Bieżąca oferta MF oraz wczesne zapowiedzi Obligacji Skarbowych. Codzienna próba o 06:00 UTC dla miesiąca bieżącego i następnego. | Zapowiedź może wyprzedzać aktualizację oficjalnej strony z załącznikami. | Użytkownik, plan |
| Pominięte miesiące | Widoczna luka i odzyskanie wskazanego miesiąca z oficjalnego listu. | Operator może uzupełnić pozycję po zmianie bieżącej oferty. | Użytkownik |
| Publikacja | Każda zweryfikowana emisja osobno. Nieczytelna, brakująca lub zmieniona reguła pozostaje do wyjaśnienia. | Brak jednego listu nie opóźnia pozostałych pozycji. | Użytkownik, F-01 |
| Korekty | Zachować zatwierdzone warunki. Utrwalić sprzeczne dowody do przeglądu. | Stabilne warunki chronią dotychczasowe zakupy i wyceny. | Użytkownik |
| Historia | Przenieść cały seed z pochodzeniem. Niezweryfikowane stawki pozostają puste. | Można nadal dodać historyczny zakup bez zgadywania stawek. | Użytkownik, research |
| Formularz | W dodawaniu uzupełnić zweryfikowane wartości z możliwością edycji. W edycji zachować stawki zakupu. | Stawki katalogowe ułatwiają wpisanie danych bez zmiany istniejących zakupów. | Użytkownik |
| Zapisy | Członkostwo w zatwierdzonym katalogu także w SQL, przy wstawieniu i zmianie tożsamości emisji. | Walidacja obowiązuje przy bezpośrednim zapisie i zachowuje replay oraz pozostałe edycje starszego wiersza. | Użytkownik |
| Worker | Oddzielne wdrożenie, harmonogram, uprawnienia i rejestr katalogu. | Import PDF nie obciąża przebiegu wycen S-05. | Użytkownik |

## Scope

- W zakresie są przeniesienie seedu, importer z porównaniem listów z F-01, obsługa luk, przełączenie formularza, API i S-05 oraz odbiór w preview.
- Poza zakresem są pełne uzupełnianie stawek historycznych, automatyczne korekty opublikowanych warunków, nowe grupy wyceny i uruchomienie produkcyjnego crona, które należy do S-06.

## Architecture / Approach

Oddzielny Worker wykrywa kody i ocenia oficjalne listy, po czym zapisuje potwierdzone pozycje i dowody w Supabase. Aplikacja i S-05 mają odczyt tego samego katalogu. Przy wycenie katalog jest odczytywany po pobraniu wejść zakupów. Dane historyczne i CPI zachowują dotychczasowy kontrakt, a SQL kontroluje nowe wpisy i zmiany kodu emisji.

## Phases at a Glance

| Faza | Co dostarcza | Główne ryzyko |
| --- | --- | --- |
| 1. Katalog i wzorzec weryfikacji | Schemat, seed, ograniczony odczyt i dowód rozróżniania wzorów. | Utrata operatora lub kolejności symboli podczas ekstrakcji PDF. |
| 2. Cykliczny import i odzyskiwanie | Harmonogram, niezależna publikacja emisji, rejestr i import operatorski. | Opóźniony lub niepełny list i konflikt tego samego kodu. |
| 3. Integracja aplikacji i S-05 | Spójny lookup, formularz, wyceny i kontrola zapisu w SQL. | Zakup z nowym kodem widoczny dla starszego katalogu. |
| 4. Próba preview i przełączenie | Dowód uruchomienia, zakup, wycena i zgodny rollback. | Wspólne preview lub przedwczesne dopuszczenie nowej emisji. |

**Prerequisites** S-01 i zweryfikowany seed. Fazy 1–2 mogą ruszyć w worktree S-07 podczas odbioru S-05. Faza 3 wymaga aktualnego kodu S-05 i ponownego sprawdzenia integracji przed wdrożeniem. Wspólne preview jest dostępne po zakończeniu jego próby.

**Estimated effort** Cztery fazy i osobne okno odbioru preview. Czas zależy przede wszystkim od weryfikacji wzorów i dostępności środowiska próbnego.

## Open Risks & Assumptions

- Wstępna ekstrakcja trzech oficjalnych listów działa lokalnie w workerd. Nie potwierdza jeszcze rozpoznawania wszystkich wzorów. Faza 1 wymaga dodatnich i ujemnych prób przed uruchomieniem importera.
- Włączyć publikację dopiero po potwierdzeniu odczytu katalogu z bazy przez wdrożoną aplikację i S-05. Od pierwszej dostępnej emisji spoza seedu powrót wymaga zgodnej pary wersji i zachowania danych katalogu, ponieważ zakup może już trafić do bazy.

## Success Criteria (Summary)

- Po ponownym uruchomieniu importer nie tworzy duplikatu. Publikuje każdą poprawną emisję i daje operatorowi informację o brakujących lub sprzecznych dokumentach.
- Można zapisać zakup historyczny i zakup nowej emisji. Zapis, odczyt i S-05 pokazują zgodne wyceny, a ponowienie POST zachowuje pierwszy wynik.
- Przebieg na preview potwierdza rzeczywisty cron i odzyskanie oraz przywrócenie zgodnego wdrożenia i pustego harmonogramu próbnego.

## References

- [Roadmapa S-07](../../foundation/roadmap.md#L185) · [FR-008](../../foundation/prd.md#L66) · [Issue #10](https://github.com/wstejka/asset-ledger/issues/10)
- [Reguły F-01](../../../docs/reference/bond-calculation-rules.md#L405) · [Bieżąca oferta MF](https://www.gov.pl/web/finanse/biezaca-oferta2) · [Plan S-05](../automatically-current-portfolio/plan.md)
