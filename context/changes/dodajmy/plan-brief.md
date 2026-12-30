# Usuwanie zakupu obligacji — Plan Brief

> [Pełny plan i kryteria odbioru](plan.md)

## What & Why

Użytkownik może usunąć omyłkowo dodany zakup, w tym duplikat.
To domyka CRUD w AssetLedger na potrzeby certyfikacji 10xBuilder.

## Starting Point

Portfel pozwala dodawać, wyświetlać, filtrować i edytować zakupy.
Baza pozwala właścicielowi usuwać swoje wpisy. Brakuje trasy DELETE i akcji na liście.

## Desired End State

„Usuń” obok „Edytuj” otwiera okno z emisją, datą, liczbą sztuk, kapitałem
i ostrzeżeniem o nieodwracalności. Po potwierdzeniu lista i sumy odzwierciedlają
pozostałe zakupy. Filtr dat pozostaje ustawiony.

## Key Decisions Made

| Decyzja | Wybór | Uzasadnienie |
| --- | --- | --- |
| Zakres | Jeden wybrany wpis | Nawet przy tej samej emisji i dacie drugi zakup zostaje. |
| Trwałość | Trwałe usunięcie | Baza obsługuje operację bez migracji. |
| Potwierdzenie | Okno z danymi i domyślną akcją „Anuluj” | Użytkownik może sprawdzić, co usuwa. |
| Równoległa edycja | Zatrzymanie i odświeżenie | Po zmianie z 2 na 20 sztuk trzeba wybrać i potwierdzić wpis ponownie. |

## Scope

W zakresie są API, kontrola właściciela i wersji, komunikaty, obsługa klawiatury,
odświeżenie danych, PRD i testy lokalne.

Poza zakresem pozostają kosz, cofanie, operacje grupowe, sprzedaż obligacji,
trwały rejestr identyfikatorów zgłoszeń i wdrożenia.

## Architecture / Approach

DELETE sprawdza ID i zapamiętaną rewizję w jednej operacji z sesją użytkownika.
RLS chroni cudze dane. Brak dopasowania daje jednolite 404.
Aplikacja sprawdza aktualny stan na pełnej liście zakupów.
Przy utracie odpowiedzi ponawia odczyt, bez automatycznego ponowienia DELETE.

## Phases at a Glance

| Faza | Wynik | Główne ryzyko |
| --- | --- | --- |
| 1. API i ochrona danych | PRD, testy i warunkowe usunięcie | Usunięcie cudzego lub zmienionego wpisu |
| 2. Interfejs i test E2E | Potwierdzenie, lista, sumy i Playwright | Nieaktualny widok po operacji |

**Warunki rozpoczęcia** obejmują zależności projektu, lokalne Supabase i konto testowe E2E.

**Szacunek** to dwie sesje implementacyjne, po jednej na fazę, z osobnymi commitami i jednym PR.

## Open Risks & Assumptions

- Usunięcia nie można cofnąć. Spóźnione ponowienie pierwotnego POST może utworzyć nowy wpis.
- Po błędzie odświeżenia stary widok wymaga oznaczenia i ponownego odczytu przed dalszymi zmianami.

## Success Criteria (Summary)

- Anulowanie pozostawia wpis bez zmian. Cudzy lub zmieniony zakup jest chroniony.
- Po usunięciu pierwszego z dwóch wpisów EDO1124 w teście pozostaje 200,00 PLN kapitału i 151,10 PLN odsetek również po przeładowaniu.
- Po usunięciu ostatniego zakupu obie sumy wynoszą 0,00 PLN.

## References

[Opis zmiany](change.md) · [Plan testów](../../foundation/test-plan.md) · [Pełny plan](plan.md)
