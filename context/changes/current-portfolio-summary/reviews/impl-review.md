<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: S-02 — Podsumowanie stanu portfela na dziś

- **Plan**: [plan.md](../plan.md)
- **Scope**: Full plan
- **Reviewed phases**: 1, 2
- **Date**: 2026-11-20
- **Verdict**: APPROVED
- **Findings**: 0 critical, 1 warning, 0 observations

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | PASS    |
| Scope Discipline    | PASS    |
| Safety & Quality    | WARNING |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | PASS    |

## Zakres i zgodność

- Faza 1, `9b2ac3e`. Agregacja przelicza wartości na całkowite grosze, sumuje je jako `BigInt` i zachowuje datę listy. Testy rozróżniają pustą listę, znane zero, częściowy brak i brak wszystkich wycen oraz sprawdzają odsetki zakończonej emisji i sumę powyżej bezpiecznego zakresu `Number`.
- Faza 2, `527e893`. SSR i odświeżanie przekazują ten sam zaakceptowany odczyt do listy i podsumowania. Czytnik zachowuje oczekiwanie po zapisie do zaakceptowania nowszej odpowiedzi na GET. Oznaczenie wieku wyceny wynika z daty warszawskiej. Obie sekcje mają wspólną granicę sesji.
- Dwa pliki poza listą w planie realizują istniejące kryteria fazy 2. Czytnik w `portfolio-client.ts` pilnuje oczekiwania obok anulowania żądań. `PurchaseList.tsx` zachowuje kotwicę listy i przenosi prezentację daty oraz nieaktualności do podsumowania. Diff nie obejmuje kształtu API, schematu, RLS, silnika ani danych CPI.

## Weryfikacja

- `npm run test:portfolio-ui` — PASS, 17 testów.
- `npm run test:bonds` — PASS, 57 testów.
- `npm run test:purchases:unit` — PASS, 15 testów.
- `npm run verify:cloudflare` — PASS. ESLint i Astro check, 8 testów konfiguracji i 4 testy uwierzytelniania. Astro podał zero błędów, ostrzeżeń i wskazówek.
- Punkty 2.4–2.6 właściciel odebrał na podstawie lokalnej próby Chrome. Odbiór zapisano w `527e893`, a próbę powtórzono podczas tego przeglądu na wersji `8634de6`.
- Rzeczywisty lokalny runtime i Supabase obsłużyły przekierowanie anonimowego użytkownika, SSR pustego portfela, zapisy, wycenę zakończonej emisji i ponowienie POST z identycznym kluczem bez duplikatu. Układ sprawdzono przy szerokości 375 px.
- W przeglądarce symulowano utratę odpowiedzi na rzeczywiście wykonany POST, opóźnienie i błąd GET, brak części lub wszystkich wycen, zmianę daty Warszawy oraz odpowiedzi 401 z obu metod. Potwierdzono zachowanie dotychczasowych kwot do skutecznego ponowienia GET i ukrycie obu sekcji po 401.

## Findings

### F1 — Wadliwa wycena w odpowiedzi 200 przerywa render

- **Severity**: ⚠️ WARNING
- **Impact**: LOW — poprawka dotyczy walidacji odpowiedzi w jednym miejscu.
- **Dimension**: Safety & Quality
- **Location**: [portfolio-client.ts:79](../../../../src/lib/portfolio-client.ts#L79), [portfolio-summary.ts:20](../../../../src/lib/portfolio-summary.ts#L20)
- **Detail**: Czytnik sprawdza metadane odpowiedzi i obecność tablicy zakupów. W kontrolowanej próbie Node odpowiedź HTTP 200 z wierszem o statusie `unavailable` pozbawionym pola `interestPln` została zaakceptowana i wyczyściła oczekiwanie po zapisie. Agregacja zgłosiła następnie `TypeError` w trakcie renderowania. Obecny serwer zwraca w tym przypadku jawne `null`. Usterka dotyczy odpowiedzi spoza kontraktu.
- **Fix**: Walidować pola wyceny każdego wiersza przed zaakceptowaniem GET. Dodać test, w którym wadliwa odpowiedź zachowuje poprzedni odczyt i oczekiwanie po zapisie.
- **Decision**: PENDING
