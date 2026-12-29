# Weryfikacja monitoringu wycen

## 1.1 Testy lokalne — 49 z 49 przeszło

29 grudnia 2026, 10:15:17–10:15:18 UTC, Node.js 26.13.0. Polecenie `npm run test:portfolio-jobs:unit` uruchomiono w kopii z zainstalowanymi zależnościami. Przed uruchomieniem porównano kod, testy, konfigurację Vitest i pliki zależności z rewizją `19a80b84c82523fa6f21e7ef11a6b8a91b0eca4b`. Nie było różnic w tym zakresie.

- **CPI — 31 testów Vitest.** [Obie nazwy CSV](../../../scripts/portfolio-jobs-gus.test.mjs#L31-L51) dały indeks 103,5 za październik 2026 dla okresu od grudnia. W [symulacji](../../../scripts/portfolio-jobs-freshness.test.mjs#L174-L203) 24 h mieściły się w limicie, 24 h 1 s i 48 h po pominięciu przekraczały go. Odrzucony zapis nie potwierdził zastosowania CPI.
- **Sygnał Workera — 18 testów z podtestami.** [Atrapy bazy i monitora](../../../scripts/portfolio-jobs-monitor.test.mjs#L109-L204) potwierdziły brak sygnału przy błędzie przed zapisem, wysłanie samej daty po skutecznym ponowieniu oraz brak powtórnego sygnału po duplikacie.

## 1.2 Supabase preview — zapis w terminie

Odczyt z 29 grudnia 2026 o 10:15:47 UTC zwrócił jeden wiersz. Oczekiwana i zapisana data warszawska to `2026-12-29`. Przebieg zaplanowany na 02:00:08 UTC miał status `completed` i czas zakończenia 02:00:11.091789 UTC. Obie godziny mieszczą się w oknie 02:00–04:30 UTC. [Funkcja publikacji](../../../supabase/migrations/20261121153000_guard_valuation_freshness.sql#L61-L90) zapisuje wyceny i ukończenie w tej samej transakcji.

### Jak powtórzyć odczyt

W projekcie [preview](../../../workers/jobs/wrangler.jsonc#L17-L28) wykonaj poniższe zapytanie. Odjęcie 4 h 30 min od zegara UTC wskazuje datę ostatniego terminu, który już upłynął. O 04:30 UTC dzień kalendarzowy w Warszawie jest taki sam jak w UTC. Złączenie zachowuje oczekiwaną datę także przy braku wpisu.

```sql
with target as (
  select now() at time zone 'UTC' as observed_utc,
         ((now() at time zone 'UTC') - interval '4 hours 30 minutes')::date as expected_day
)
select t.observed_utc, t.expected_day, r.valuation_date, r.status,
       r.scheduled_at at time zone 'UTC' as scheduled_utc,
       r.finished_at at time zone 'UTC' as finished_utc
from target t
left join portfolio_jobs.portfolio_job_runs r on r.valuation_date = t.expected_day
order by r.scheduled_at;
```

Dla oczekiwanej daty szukaj `completed` z wywołaniem od 02:00 UTC i zakończeniem do 04:30 UTC włącznie. Wcześniejsze wywołanie jest poza oknem, późniejsze zakończenie oznacza spóźnienie. Brak wiersza przebiegu, `running` lub `failed` nie potwierdzają zapisu.

## 1.3 S-08 — odbiór otwarty

Wykonano [krótką weryfikację](plan.md#progress). Symulacja potwierdza zachowanie Workera, a odczyt bazy potwierdza terminowy zapis dla badanego dnia. W [zgłoszeniu S-08](https://github.com/wstejka/asset-ledger/issues/11) i [raporcie S-05](../../archive/2026-11-21-automatically-current-portfolio/verification.md#L13-L20) brakuje dowodów niezależnego wykrycia pominięcia, odbioru e-maila bez logowania oraz potwierdzenia odzyskania przez monitor po zapisie. W S-05 sprawdzono awarię i ponowienie bez monitora.

Nie wywoływano awarii ani nie wysyłano wiadomości. Weryfikacja nie rozstrzyga [gwarancji aktualności CPI w S-06](../../foundation/roadmap.md#L262-L264).
