# Monitoring wycen — plan krótkiej weryfikacji

## Overview

W fazie 2 planu testów wykorzystamy istniejące testy i pojedynczy odczyt stanu preview. Właściciel odrzucił wielogodzinne przygotowanie i próbę awarii. Plan obejmuje jeden etap i trzy kontrole. Wynik tej weryfikacji może być pozytywny przy nadal otwartym odbiorze S-08.

## Current State Analysis

[Research](research.md#odczyty-preview) potwierdził na preview zapis za 29 grudnia 2026 o 02:00:11 UTC. W chwili odczytu Worker nie miał konfiguracji heartbeat. Brakuje dowodu niezależnego wykrycia pominięcia i doręczenia e-maila.

## Desired End State

Po zmianie można szybko sprawdzić, czy zapisano dzienną wycenę i czy znane warianty CSV nadal działają. Raport osobno pokazuje wynik testów, stan zapisu i stan odbioru alertu.

### Key Discoveries:

- `supabase/migrations/20261121153000_guard_valuation_freshness.sql:61-90` zapisuje wyceny i status ukończenia w jednej transakcji.
- `workers/jobs/index.ts:230-259` wysyła sygnał po odpowiedzi RPC. Utrata odpowiedzi może pozostawić poprawny zapis bez sygnału.
- `scripts/portfolio-jobs-monitor.test.mjs:109-204` symuluje monitor, błąd, ponowienie i duplikat. `scripts/portfolio-jobs-gus.test.mjs:31-51` obejmuje już oba pliki.

## What We're NOT Doing

Bez nowych usług, migracji, runnerów, zmian crona, celowego zatrzymywania wycen, nocnej próby i czekania na kolejny dzień. Bez zmiany wymagań S-08 lub limitu 24 h w S-06.

## Implementation Approach

Użyć jednego istniejącego polecenia i jednego zapytania tylko do odczytu. Wynik zapisać w katalogu zmiany. Przewidywany nakład przy gotowych zależnościach i dostępie do preview to kilka minut. Brak dostępu oznacza brak dowodu, bez uruchamiania dodatkowej infrastruktury.

## Phase 1: Krótka weryfikacja

### Overview

Sprawdzić zachowanie Workera, regresję CPI oraz ostatni zakończony termin wyceny.

### Changes Required:

#### 1. Dowody z istniejących testów i bazy

**File** `context/changes/testing-valuation-monitoring/verification.md` (nowy podczas realizacji)

**Intent** Pozostawić krótki, powtarzalny zapis wyników bez ujawniania danych portfela.

**Contract** Zapisać SHA, czas UTC, oczekiwaną datę warszawską, wynik testów, stan publikacji i ograniczenia dowodu. Dołączyć odtwarzalne zapytanie odczytowe bez identyfikatorów, sekretów i kwot.

### Success Criteria:

#### Automated Verification:

- `npm run test:portfolio-jobs:unit` potwierdza kolejność zapisu i sygnału w symulacji, obsługę błędu i duplikatu oraz zgodność CSV i granice 24 h.

#### Manual Verification:

- Odczyt preview potwierdza ukończenie dla wybranego dnia i pozwala ocenić terminowość albo dokumentuje brak lub opóźnienie zapisu.
- Raport rozdziela wynik symulacji, trwały zapis i brakujące dowody odbioru S-08.

## Testing Strategy

### Unit Tests:

Uruchomić polecenie raz. Dla zwykłego CSV i `_2.csv` oczekiwany jest październik 2026 i indeks 103,5. W symulacji dokładnie 24 h mieści się w limicie, 24 h 1 s i 48 h po pominięciu przekraczają go. Sprawdzić, że błąd przed zapisem nie wysyła sukcesu, a udane ponowienie wysyła sygnał z datą.

### Integration Tests:

Wykorzystać rzeczywisty zapis istniejącego przebiegu na preview. Ustalić dzień D według Europe/Warsaw. Przed 04:30 UTC sprawdzić poprzedni dzień warszawski, od 04:30 UTC bieżący. Oznaczyć wybraną datę w raporcie. Nie przypisywać wczorajszego sukcesu dzisiejszej wycenie.

Dla D odczytać z `portfolio_jobs.portfolio_job_runs` pola `valuation_date`, `scheduled_at`, `status`, `finished_at`. Za terminowy uznać widoczny `completed` z wywołaniem od 02:00 UTC i zakończeniem do 04:30 UTC włącznie. Późniejsze zakończenie oznaczyć jako spóźnione, wcześniejsze wywołanie jako poza oknem. Brak wpisu, `running` i `failed` nie potwierdzają zapisu. Brak możliwości odczytu oznacza stan niezweryfikowany.

### Manual Testing Steps:

1. Upewnić się, że celem jest preview. Porównać wynik odczytu z oczekiwanym dniem i terminem. Przy braku lub opóźnieniu zgłosić problem bez ponawiania zadania.
2. Jeśli istnieje już udokumentowany incydent, dołączyć dowód niezależnego wykrycia, odbioru e-maila bez logowania do aplikacji i odzyskania po udanym zapisie dla tego dnia. Nie wywoływać incydentu. Przy braku dowodów wpisać „S-08 — odbiór otwarty”. Wymagane w roadmapie celowe pominięcie pozostaje poza tą krótką kontrolą.

## Performance Considerations

Bez oczekiwania na cron i bez ponownego wykonywania testów CPI osobno. Odczyt dotyczy jednego dnia i nie pobiera zakupów.

## Migration Notes

Brak zmian schematu i konfiguracji. Nie modyfikować środowiska po odczycie.

## References

[Research](research.md) · [Plan testów](../../foundation/test-plan.md#L44) · [S-08](../../foundation/roadmap.md#L202-L215) · [S-06](../../foundation/roadmap.md#L262-L264) · [Polecenia](../../../package.json#L39-L43)

## Progress

### Phase 1: Krótka weryfikacja

#### Automated

- [x] 1.1 `npm run test:portfolio-jobs:unit` potwierdza kolejność zapisu i sygnału w symulacji, obsługę błędu i duplikatu oraz zgodność CSV i granice 24 h. — 06005a8

#### Manual

- [x] 1.2 Odczyt preview potwierdza ukończenie dla wybranego dnia i pozwala ocenić terminowość albo dokumentuje brak lub opóźnienie zapisu. — 9181f27
- [x] 1.3 Raport rozdziela wynik symulacji, trwały zapis i brakujące dowody odbioru S-08. — c0a0210
