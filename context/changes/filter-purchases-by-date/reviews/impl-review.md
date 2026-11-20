<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: S-04. Filtrowanie zakupów według daty

- **Plan** [plan.md](../plan.md)
- **Scope** Full plan
- **Reviewed phases**: 1
- **Date**: 2026-11-20
- **Verdict**: APPROVED
- **Findings**: 0 critical, 1 warning, 1 observation
- **Revision**: `b2e890c`, implementacja `038819b`, epilog `1e554f8`

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | WARNING |
| Scope Discipline    | PASS    |
| Safety & Quality    | WARNING |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | PASS    |

## Implementacja

Selektor używa walidatora dat kalendarzowych. Obie granice są opcjonalne i włączne. Wynik zachowuje kolejność odczytu, duplikaty dat i dane wycen. Widok ogłasza wynik, rozróżnia pusty portfel od braku dopasowań i umożliwia wyczyszczenie zakresu. [Selektor](../../../../src/lib/purchase-date-filter.ts#L7-L21) · [Lista](../../../../src/components/portfolio/PurchaseList.tsx#L39-L111)

Filtr działa na wierszach najnowszego zaakceptowanego odczytu. Podsumowanie, odświeżanie i edycja korzystają z pełnego odczytu właściciela. Diff aplikacji obejmuje wyłącznie widok listy, przekazanie wierszy i selektor. [Dashboard portfela](../../../../src/components/portfolio/Portfolio.tsx#L88-L129) · [Testy selektora i odświeżania](../../../../scripts/portfolio-ui.test.mjs#L176-L222)

## Verification

- `npm run test:portfolio-ui` przeszło 27/27 testów.
- `npm run test:purchases:unit` przeszło 19/19 testów.
- `npm run verify:cloudflare` przeszło z wyłączoną telemetrią i logami Wranglera. Lint i Astro check zwróciły zero błędów, ostrzeżeń i podpowiedzi. Testy konfiguracji i logowania przeszły 12/12.
- Kryteria 1.3–1.5 mają potwierdzenie użytkownika i zapis pod `038819b`. Lokalny odbiór w Chrome obejmował klawiaturę, wąski widok, brak dodatkowego GET, pełne podsumowanie, rzeczywiste POST i PATCH oraz powrót fokusu po zniknięciu wiersza. Brak CPI uzyskano przez kontrolowany resolver, a utratę sesji przez kontrolowaną odpowiedź GET 401. [Progress](../plan.md#progress)
- W tym przeglądzie Chrome ponownie potwierdził zakresy, reset, pełne podsumowanie i brak GET przy zmianie filtra. Dodatkowy przebieg z opóźnionym PATCH ujawnił F1.

## Findings

### F1 — Zapis edycji odbiera fokus polu filtra

- **Severity**: WARNING
- **Impact**: LOW — lokalna korekta przywracania fokusu.
- **Dimension**: Plan Adherence, Safety & Quality
- **Location**: [Portfolio.tsx:34](../../../../src/components/portfolio/Portfolio.tsx#L34)
- **Detail**: W lokalnym Chrome wstrzymałem PATCH zmieniający datę zakupu z 15 na 16 czerwca przy górnej granicy 15 czerwca. W trakcie zapisu przeniosłem fokus do pola „Do”. Po wznowieniu PATCH rzeczywisty zapis i odświeżenie usunęły zakup z widoku, a fokus trafił na nagłówek listy. `closeForm()` po potwierdzeniu zapisu bezwarunkowo próbuje przywrócić fokus. Strażnik po GET widzi stan już po tej operacji. Plan wymaga zachowania fokusu, jeśli użytkownik przeszedł do innej kontrolki.
- **Fix**: Przywracaj fokus po zamknięciu formularza tylko wtedy, gdy aktywny element został usunięty z DOM i fokus wrócił do dokumentu. Sprawdź oba przypadki w Chrome z opóźnionym PATCH.
- **Decision**: FIXED. `closeForm()` przywraca fokus, gdy po zamknięciu formularza aktywnym elementem jest dokument. W Chrome po opóźnionym PATCH fokus pozostał w polu „Do”. W zwykłym przebiegu wrócił do nagłówka, gdy edytowany wiersz wypadł z zakresu. `npm run test:portfolio-ui` i `npm run verify:cloudflare` przeszły.

### F2 — Roadmapa wciąż przedstawia wybór filtra jako otwartą decyzję

- **Severity**: OBSERVATION
- **Impact**: LOW — korekta opisu przekazania.
- **Dimension**: Pattern Consistency
- **Location**: [roadmap.md:159](../../../foundation/roadmap.md#L159)
- **Detail**: Sekcja S-04 nadal pyta o formę wyboru dat. Backlog Handoff nadal zapowiada planowanie, mimo że zakres „Od”–„Do” jest zapisany w planie i działa w kodzie.
- **Fix**: Zapisz rozstrzygnięty zakres w sekcji S-04 i zaktualizuj opis w Backlog Handoff. Status roadmapy podlega cyklowi archiwizacji.
- **Decision**: SKIPPED na prośbę użytkownika.
