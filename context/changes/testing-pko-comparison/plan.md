# Zgodność z PKO — plan testów rocznicy

## Overview

Faza 3 [planu testów](../../foundation/test-plan.md) obejmuje ryzyko #3. Jedna faza implementacji uzupełni testy Vitest o dni sąsiadujące z pierwszą rocznicą i sprawdzi, czy kapitalizacja zmienia wynik o oczekiwany grosz.

## Current State Analysis

Na rewizji `bcbd473` polecenie `npm run test:bonds` uruchamia 57 testów. W kopii z identycznym kodem i zależnościami zainstalowanymi wcześniej przebieg trwał ok. 0,7 s. F-01 pokrywa dzień rocznicy trzech emisji. Dwie historyczne kontrole PKO są spoza badanego okna.

## Desired End State

Jedna komenda sprawdza dziewięć par kwot dla trzech emisji i trzech terminów. Wynik obliczeń i stan odbioru PKO są raportowane osobno.

### Key Discoveries

- [F-01](../../../docs/reference/bond-calculation-cases.json#L101-L114) zawiera zakupy jednej sztuki z 01.02.2024. Wiersze 221–234 i 365–378 opisują analogiczne przypadki ROS i ROD.
- [Istniejąca pętla](../../../scripts/bond-calculation.test.mjs#L25-L39) porównuje pola oczekiwane. Zachowujemy wszystkie 36 przypadków wyceny w pliku F-01.
- [Historia CPI](../../../src/data/inflation-publications.json#L2851-L2854) przypisuje okresowi 2025-02 publikację z 15.01.2025 za grudzień 2024 z indeksem 104,7.

## What We're NOT Doing

Bez zmian silnika, CI i danych F-01. Bez Dockera, sieci, logowania do banku, oczekiwania na rocznicę i nowego importera. Dane prywatne pozostają poza repozytorium i logami.

## Implementation Approach

Użyj istniejących danych wejściowych F-01 i stałych oczekiwań wyprowadzonych z [reguł obliczeń](../../../docs/reference/contract-surfaces.md#L85-L88). Tabela podaje odsetki brutto w zł dla dat warszawskich w 2025 r. Każdy punkt wymaga statusu `available` i kapitału 100,00 zł.

| Emisja | 31.01 | 01.02 (istnieje) | 02.02 |
| --- | ---: | ---: | ---: |
| EDO0234 | 6,78 | 6,80 | 6,82 |
| ROS0230 | 6,73 | 6,75 | 6,77 |
| ROD0236 | 7,03 | 7,05 | 7,07 |

Przed rocznicą upłynęło 365/366 roku. Po rocznicy do pełnych odsetek dodajemy za jeden dzień 1/365 rocznej stopy (4,7% plus marża) od nominału powiększonego o odsetki. Zaokrąglenie HALF_UP dotyczy końcowej wartości sztuki. Nie generuj oczekiwań przez `calculatePurchase`.

## Phase 1: Rocznica i porównanie z PKO

### Overview

Rozszerz istniejący zestaw o sześć sąsiednich dat i jeden przypadek syntetyczny. Oddzielnie udokumentuj pokrycie danymi banku.

### Changes Required

#### 1. Testy wyceny

**File** — `scripts/bond-calculation.test.mjs`

**Intent** — Wykryć przesunięcie daty, błędny miesiąc CPI i brak kapitalizacji. Nazwa testu wskazuje emisję i dzień.

**Contract** — Dla sześciu nowych punktów sprawdź osobno status, `capitalPln` i `interestPln` z tabeli. Obserwuj wywołania rzeczywistego `resolveInflation`. Przed rocznicą brak wywołań, po niej jedno dla `2025-02-01` z właściwą publikacją. Zachowaj istniejący test braku CPI w samą rocznicę.

**Contract** — Dodatkowo dla EDO0234 dzień po rocznicy podstaw syntetyczny indeks 104,0. Przy marży 1,25 p.p. odsetki od 106,80 zł dają łącznie 6,82 zł. Błędne naliczanie od 100 zł dałoby 6,81 zł. Oznacz przykład jako syntetyczny.

#### 2. Wynik porównania

**File** — `context/foundation/test-plan.md`, §3 i §6.3

**Intent** — Umożliwić szybkie powtórzenie testów i ocenę zakresu dowodów.

**Contract** — Wpisz komendę, wynik i czas przebiegu, ścieżkę zmiany oraz osobno pokrycie obserwacjami PKO. Podczas implementacji ustaw status fazy 3 na `implementing`. Przy braku obserwacji opisz otwarty odbiór. Zachowaj progi §5.

### Success Criteria

#### Automated Verification

- `npm run test:bonds` przechodzi dla dziewięciu punktów z tabeli, poprawnych wywołań CPI i syntetycznej próby kapitalizacji.
- Wszystkie 57 wcześniejszych testów nadal przechodzi w tym samym przebiegu.

#### Manual Verification

- §6.3 zawiera komendę, wynik, czas i osobny stan odbioru PKO bez danych prywatnych.

## Testing Strategy

### Unit Tests

Zastosuj nazwane przypadki Vitest i dokładne kwoty do grosza. Tolerancja bankowa nie dotyczy tabeli F-01.

### Integration Tests

Poza zakresem. Po instalacji zależności testy działają lokalnie bez usług zewnętrznych.

### Manual Testing Steps

1. Z katalogu projektu wykonaj `npm run test:bonds`. Z katalogu nadrzędnego użyj `npm --prefix testing-pko-comparison run test:bonds`. Przy braku zależności wykonaj raz `npm ci` w projekcie.
2. Dla każdej serii sprawdź dostępność obserwacji tego samego zakupu w trzy dni wokół jego rocznicy w Europe/Warsaw. Obecnie 0/9 punktów. Zapisz „odbiór otwarty” i zakończ bez czekania na dane.
3. Jeśli pojawią się potwierdzone odczyty, porównaj lokalnie wycenę dla ich rzeczywistych parametrów i dnia z nominałem i różnicą wartości aktualnej i nominalnej. Dla każdej kwoty osobno wymagaj błędu bezwzględnego ≤0,1% wartości odniesienia, a dla zera dokładnie 0,00 zł. Brak wyniku nie jest zerem. Raportuj tylko anonimowe wyniki i liczbę pokrytych punktów. Pełny odbiór wymaga zgodności obu pól we wszystkich dziewięciu punktach.

## Performance Considerations

Cel poniżej 5 s dla całej komendy po instalacji. Zapisz czas bez wprowadzania zawodnego limitu w asercjach.

## Migration Notes

Bez migracji i nowych zależności.

## References

- [Zakres zmiany](change.md)
- [Porównania historyczne F-01](../../archive/2026-11-19-verified-bond-calculation-rules/verification.md#L66-L79)
- [Silnik wycen](../../../src/lib/bonds/calculate.ts)

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles.

### Phase 1: Rocznica i porównanie z PKO

#### Automated

- [x] 1.1 `npm run test:bonds` przechodzi dla dziewięciu punktów z tabeli, poprawnych wywołań CPI i syntetycznej próby kapitalizacji. — a29c260
- [x] 1.2 Wszystkie 57 wcześniejszych testów nadal przechodzi w tym samym przebiegu. — a29c260

#### Manual

- [x] 1.3 §6.3 zawiera komendę, wynik, czas i osobny stan odbioru PKO bez danych prywatnych. — a29c260
