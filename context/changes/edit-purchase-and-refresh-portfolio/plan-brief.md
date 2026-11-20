# S-03. Edycja zakupu i odświeżenie portfela

> [Pełny plan](plan.md) · [Przegląd planu](reviews/plan-review.md)

## What & Why

Właściciel portfela może poprawić pomyłkę w zapisanym zakupie. Po zapisie widzi aktualne odsetki w pozycji i od razu otrzymuje podsumowanie uwzględniające korektę.

## Starting Point

S-01 dostarcza prywatną listę, formularz dodawania, walidację i silnik wyceny. S-02 pokazuje podsumowanie z danych tej samej listy i dostarcza odczyt po zapisie. Odczyt już zawiera pięć pól potrzebnych do edycji.

## Desired End State

Kliknięcie „Edytuj” otwiera wypełniony formularz na dashboardzie. W scenariuszu odbiorowym zmiana z 2 na 3 sztuki daje 300,00 PLN kapitału pozycji, podnosi jej odsetki z 2,00 do 3,00 PLN i zwiększa sumę odsetek z 4,00 do 5,00 PLN. Przy braku CPI kapitał pozostaje widoczny, a pozycja pokazuje niedostępność odsetek, a podsumowanie wskazuje częściową sumę lub brak wszystkich wycen.

## Key Decisions Made

| Decyzja            | Ustalenie                                                                   | Uzasadnienie                                                                                                      | Źródło                           |
| ------------------ | --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| Miejsce edycji     | Formularz na dashboardzie                                                   | Lista zawiera już dane potrzebne do edycji.                                                                       | Decyzja właściciela              |
| Równoczesna edycja | Odrzucenie starszego zapisu, przegląd aktualnego zakupu i zachowanie szkicu | Jeśli jedno urządzenie zmieniło 2 na 3, formularz z drugiego urządzenia zachowuje wpisane 4 do świadomej decyzji. | Decyzja właściciela              |
| Utrata odpowiedzi  | Porównanie wysłanego szkicu z polami z konkretnego zaakceptowanego GET      | Jeśli po próbie zapisu 3 kolejne urządzenie zapisało 4, widać 4 i osobno szkic z 3.                               | Decyzja właściciela              |
| Odświeżenie kwot   | Lista i podsumowanie z jednego zaakceptowanego GET                          | Wspólne dane zapewniają zgodną datę, wartości i kompletność.                                                      | S-02 i sprawdzenie kodu          |
| Zapis i ponowienia | Transakcja edycji i jeden chroniony wynik dodania na klucz                  | Nowe klucze zachowują pierwszą odpowiedź, a istniejące korzystają ze stanu dostępnego przy migracji.              | Kontrakt S-01 i sprawdzenie kodu |

## Scope

- Edycja pięciu pól własnego zakupu, także po zakończeniu emisji albo przy starszych nieprawidłowych danych. Typ obligacji wynika z emisji.
- Natychmiastowa wycena na dzień warszawski, aktualizacja całego portfela, izolacja właściciela i obsługa niepewnego zapisu.
- Zakres kończy się na korekcie bieżącego zakupu. Historia edycji, usuwanie i wybór historycznej daty wyceny są poza zakresem. Filtrowanie należy do S-04, a cykliczna aktualizacja CPI i wycen do S-05.

## Architecture / Approach

Uwierzytelniony endpoint edycji wykorzystuje wspólną walidację i silnik wyceny. Baza sprawdza właściciela oraz wersję wiersza i zapisuje parametry z wyceną atomowo. Wersja trafia do GET i SSR, a POST zachowuje swój format. Po zapisie dashboard od razu pobiera aktualną listę. Przy błędzie tego odczytu pokazuje poprzednie kwoty z datą, informacją o oczekiwaniu i opcją ponowienia odczytu.

## Phases at a Glance

| Faza                      | Wynik                                                                                          | Ryzyko do sprawdzenia                                                                            |
| ------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| 1. Zapis i ochrona danych | Aktualizacja bazy ze starszymi zakupami, zapis atomowy i dowody ponowienia przez RPC oraz HTTP | Trigger mógłby wyczyścić nową wycenę, a zmiana wiersza naruszyć kontrakt ponowienia dodania.     |
| 2. API i wycena           | Edycja z walidacją oraz test rzeczywistego zapisu w workerd                                    | GET wylicza odsetki niezależnie, więc test braku CPI kontroluje źródło w PATCH i GET.            |
| 3. Edycja na dashboardzie | Wypełniony formularz, obsługa konfliktu i wspólne odświeżenie kwot                             | Spóźniony odczyt albo ponowienie po utracie odpowiedzi mogłyby pokazać lub zapisać starsze dane. |

**Prerequisites** Ukończone S-01 i S-02 oraz lokalny setup Supabase i workerd.

**Estimated effort** Około 2–3 sesji, z lokalnym odbiorem przeglądarkowym w fazie 3.

## Open Risks & Assumptions

- Jeśli starszy zakup zmieniono przed migracją, ponowienie korzysta z pól dostępnych w chwili migracji. Snapshot usunięty przez wcześniejszą zmianę zachowuje `null`.
- Po utracie odpowiedzi zgodność pól potwierdza bieżący stan zakupu. Wykazanie, która próba zapisu nadała te wartości, wymagałoby danych o próbach.
- W bazie obowiązuje kolejność wydania: najpierw migracja, potem aplikacja. Weryfikacja planu kończy się na lokalnym środowisku. Publikacja ma odrębny proces.

## Success Criteria (Summary)

- Właściciel po korekcie widzi aktualny wiersz i podsumowanie albo jawną informację o braku odsetek. Drugie konto i niezalogowany użytkownik nie mogą zmienić jego zakupu.
- Starszy formularz zachowuje szkic po konflikcie. Po utracie odpowiedzi odczyt pokazuje faktyczny zapis bez automatycznego ponawiania korekty.
- Po edycji ponowienie POST zachowuje ID oraz wynik utrwalony dla danego klucza. Bieżący zakup zachowuje korektę.

## References

- [PRD](../../foundation/prd.md#functional-requirements), [roadmapa S-03](../../foundation/roadmap.md#s-03-poprawienie-zakupu-z-aktualnym-wynikiem) i [zgłoszenie #4](https://github.com/wstejka/asset-ledger/issues/4).
- [Kontrakt zakupów](../../../docs/reference/contract-surfaces.md#purchase-api-and-valuation-snapshots) i [plan S-02](../../archive/2026-11-20-current-portfolio-summary/plan.md).
