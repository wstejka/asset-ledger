<!-- PLAN-REVIEW-REPORT -->

# Plan Review: F-01. Potwierdzone reguły wyceny i przypadki odniesienia

- **Plan**: [plan.md](../plan.md)
- **Brief**: [plan-brief.md](../plan-brief.md)
- **Mode**: Deep
- **Date**: 2026-11-19
- **Verdict**: SOUND po poprawkach, początkowo REVISE
- **Findings**: 0 critical, 2 warnings, 0 observations; obie uwagi poprawione

## Verdicts

| Dimension             | Verdict    |
| --------------------- | ---------- |
| End-State Alignment   | PASS       |
| Lean Execution        | PASS       |
| Architectural Fitness | PASS       |
| Blind Spots           | PASS po F2 |
| Plan Completeness     | PASS po F1 |

## Grounding

Sprawdzono 8/8 ścieżek faz: cztery istniejące pliki i cztery jawnie zaplanowane nowe. Istniejące `package.json`, PRD, roadmapa i rejestr kontraktów odpowiadają opisowi planu. Brak nowych plików przed realizacją nie jest błędem. Schemat zakupów potwierdza zakres dat od 2014-11-15, ROS/EDO/ROD, dodatnią liczbę sztuk i stopy w punktach procentowych. Skrypty `.mjs`, natywne narzędzia Node oraz obecna konfiguracja ESLint pasują do planowanego walidatora bez dodatkowych zależności. Bazowy commit: `942d3bf5ab54e60e0566be54a9d3f7c470929754`.

Plan i skrót są zgodne. Sekcja `Progress` ma trzy fazy i 10 oczekujących kryteriów, odwzorowanych jeden do jednego z kryteriami faz. Poprawki nie zmieniły tytułów, numeracji ani stanu wykonania. Format dokumentów sprawdzono Prettierem. Nie uruchamiano testów produktu; to przegląd planu. Nie badano zewnętrznych źródeł reguł obligacji i nie potwierdzono jeszcze wyników finansowych.

## Findings

### F1 — Niepełny kontrakt danych walidatora

- **Severity**: WARNING
- **Impact**: LOW, mała i jednoznaczna poprawka
- **Dimension**: Plan Completeness
- **Location**: Phase 1, rejestr zasad i źródeł; Phase 2, kontrakt JSON i walidatora
- **Detail**: Pierwotny plan wymagał odczytu powiązań źródeł, grup i emisji z Markdowna bez określenia stabilnego formatu rejestru. Nie wskazywał też jednoznacznie miejsca pola `status` w JSON.
- **Fix**: Zdefiniować stałe kolumny trzech tabel rejestru oraz odczyt po nazwach kolumn. Ustalić `expected.status` i zależność wartości `expected.interestPln` od dostępności wyniku.
- **Decision**: FIXED. Użytkownik wybrał „Popraw w planie”. Plan określa tabele w `Sources`, `Rule groups` i `Scope and coverage`, ich kolumny, ID, odwołania, zasady odczytu i błędy. `expected.status: available` wymaga kwoty odsetek, a `unavailable` wymaga `null`; kapitał jest dostępny w obu wariantach. Skrót zaktualizowano.

### F2 — Same daty nie sprawdzą wyboru dnia w Warszawie

- **Severity**: WARNING
- **Impact**: MEDIUM, wybór zakresu sprawdzania
- **Dimension**: Blind Spots
- **Location**: Phase 2, przypadki odniesienia i walidacja; Testing Strategy
- **Detail**: Pierwotny kontrakt zawierał wyłącznie daty kalendarzowe, choć deklarował pokrycie zmiany czasu. Takie wejścia nie sprawdzają wyboru daty Europe/Warsaw na podstawie chwili UTC ani przejścia lokalnej północy.
- **Fix A, Recommended**: Dodać osobną tablicę przypadków chwila UTC → oczekiwana data w Warszawie.
  - Strength: S-01 otrzymuje gotowe dane do testów rzeczywistej konwersji.
  - Tradeoff: Zestaw odniesienia ma dodatkowy rodzaj przypadków.
  - Confidence: HIGH, wejście obejmuje brakującą informację o chwili.
  - Blind spot: Implementacja funkcji konwersji powstanie i zostanie sprawdzona dopiero w S-01.
- **Fix B**: Ograniczyć deklarację F-01 do arytmetyki dat i przekazać przygotowanie testów konwersji do S-01.
  - Strength: Prostszy zestaw F-01.
  - Tradeoff: Przypadki konwersji trzeba przygotować później.
  - Confidence: HIGH, rozdział odpowiedzialności zamyka niespójną deklarację zakresu.
  - Blind spot: Przyszły plan S-01 musi zachować to zobowiązanie.
- **Decision**: FIXED via Fix A. Użytkownik wybrał „Dodaj przypadki UTC → data”. Plan zawiera `dateSelectionCases` z `id`, `instantUtc`, `timeZone`, `expectedValuationDate` i `tags`, pokrycie północy zimą i latem, obu zmian czasu oraz przejścia roku. F-01 przygotowuje i niezależnie weryfikuje dane; S-01 wykorzystuje je do sprawdzenia rzeczywistej funkcji, także w workerd. Walidator F-01 nie jest dowodem poprawności przyszłej implementacji. Skrót zaktualizowano.

## Triage summary

F1 i F2 poprawiono zgodnie z decyzjami właściciela. Brak uwag pominiętych, zaakceptowanych jako ryzyko lub odrzuconych. Werdykt zmieniono z REVISE na SOUND. Przy okazji poprawiono nieaktualny odnośnik do konfiguracji skryptów w `eslint.config.js` z linii 91 na 73.

Kolejny krok: `/10x-implement verified-bond-calculation-rules phase 1`. Ten przegląd nie rozpoczyna realizacji ani nie potwierdza reguł i kwot, które pozostają wynikiem przyszłych faz F-01.
