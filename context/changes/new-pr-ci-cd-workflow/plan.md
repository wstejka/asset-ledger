# AssetLedger — plan walidacji pull requestów

## Overview

Autor gotowego PR do `master` zobaczy wynik czterech kontroli preview przed scaleniem. GitHub Actions odpowiada wyłącznie za informację zwrotną. Wdrożenia pozostają w obecnym procesie Cloudflare.

## Current State Analysis

W lokalnym drzewie na bazie `3257f4e` brak aktywnego workflow. Starter w `.github/disabled-workflows/ci.yml:3–55` obejmuje także push, build z sekretami i smoke test z Supabase. Pozostaje wyłączony. Wcześniejsza decyzja o wyłączeniu Actions wymaga udokumentowania wyjątku dla PR.

## Desired End State

Dla gotowego PR do `master` GitHub pokazuje wynik joba `PR checks` powiązany z aktualną wersją zmian. Błąd widać przy konkretnej komendzie. Kolejny push uruchamia ponowną ocenę. Wynik pozostaje informacyjny.

### Key Discoveries:

- `scripts/preview-release.mjs:187–207` oddziela cztery kontrole od budowania i dalszych operacji wydania. Wywołanie całego skryptu rozszerzyłoby zakres.
- `package.json:13–41` definiuje gotowe polecenia. `context/foundation/test-plan.md:72–76` rozdziela kontrole preview i późniejsze integracje.
- `context/deployment/deploy-plan.md:17,243,376,394` opisuje własność wdrożeń, ochronę danych dostępowych oraz historię wyłączenia startera.

## What We're NOT Doing

- Bez wdrożeń, migracji, kompilacji aplikacji, osobnego `test:bonds`, smoke testów, lokalnego Supabase i nowych testów.
- Bez triggera push, obsługi innych gałęzi docelowych, zmian ochrony gałęzi, wymaganych statusów i modyfikacji konfiguracji Cloudflare.
- Bez zmian strategii testów, skryptów wydania i cudzych zmian roboczych. Publikacja gałęzi lub PR wymaga odrębnego upoważnienia.

## Implementation Approach

Zaadaptować część walidacyjną wyłączonego startera. Jeden job na runnerze Linux instaluje zależności raz i uruchamia oddzielne kroki w kolejności preview. Przy pierwszym błędzie kończy się niepowodzeniem. To pozwala wskazać przyczynę bez utrzymywania kilku środowisk.

## Critical Implementation Details

GitHub domyślnie pomija zdarzenie `ready_for_review`. Trzeba je dodać wprost i oceniać stan draftu na poziomie joba. Dla draftu może istnieć wpis o pominięciu joba. Taki wpis nie dowodzi wykonania kontroli.

## Phase 1: Walidacja gotowych PR do master

### Overview

Przygotować lokalnie konfigurację i potwierdzić, że kontrolom wystarcza czysty checkout.

### Changes Required:

#### 1. Zdarzenia i uprawnienia

**File**: `.github/workflows/pr-checks.yml`

**Intent**: Uruchamiać kontrole wyłącznie na gotowych PR do gałęzi wydaniowej, również po opuszczeniu draftu bez zmiany kodu.

**Contract**: Tylko `pull_request` z bazą `master`, typy `opened`, `reopened`, `synchronize`, `ready_for_review`. Job działa, gdy `github.event.pull_request.draft == false`. Bez filtrów ścieżek i `pull_request_target`. Tylko `contents: read`, checkout bez utrwalania poświadczeń, bez sekretów aplikacji, środowisk wdrożeniowych i operacji zapisu na GitHubie.

#### 2. Kontrole

**File**: `.github/workflows/pr-checks.yml`

**Intent**: Zachować zgodność z etapem weryfikacji preview i ułatwić odtworzenie błędu lokalnie.

**Contract**: Jeden job `PR checks` na `ubuntu-latest` z limitem 15 minut. Użyć wspieranych wydań checkout i setup-node zweryfikowanych przy implementacji. Node według `.nvmrc` (26.13.0), npm według `packageManager` (11.20.0), instalacja przez `npm ci`. Ustawić `CI=1` i `ASTRO_TELEMETRY_DISABLED=1`. W osobnych krokach wykonać poniższe polecenia. Nie maskować kodów błędów.

1. `npm run verify:cloudflare` — Astro sync, lint, diagnostyka Astro, konfiguracja i auth.
2. `npm run test:purchases:unit` — zakupy i nadzór procesów.
3. `npm run test:portfolio-jobs:unit` — CPI i monitoring zadań.
4. `npm run test:preview-release` — logika wydania preview.

### Success Criteria:

#### Automated Verification:

- `actionlint .github/workflows/pr-checks.yml` kończy się bez błędów.
- W czystej kopii bez plików środowiskowych i sekretów `npm ci` oraz cztery polecenia z fazy 1 kończą się kodem 0.

#### Manual Verification:

- Przegląd konfiguracji potwierdza cztery zdarzenia, filtr master, pomijanie draftów, minimalne uprawnienia i brak wdrożeń.

**Implementation Note**: Po weryfikacji lokalnej uzyskać potwierdzenie przeglądu przed odbiorem na GitHubie.

## Phase 2: Odbiór i dokumentacja

### Overview

Potwierdzić zachowanie na GitHubie i opisać nowy wyjątek od wcześniejszej decyzji o wyłączeniu Actions.

### Changes Required:

#### 1. Zasady pracy

**File**: `docs/github-workflow.md`, `docs/reference/contract-surfaces.md`, `context/deployment/deploy-plan.md`, `context/foundation/tech-stack.md`, `context/foundation/infrastructure.md`

**Intent**: Ułatwić odtworzenie wyniku i wyjaśnić, które narzędzie odpowiada za wydanie.

**Contract**: W zasadach GitHub podać zdarzenia, komendy i znaczenie statusów. W pozostałych dokumentach doprecyzować aktualny wyjątek dla kontroli PR, zachowując historyczne zapisy. Po zmianie master za preview odpowiada Cloudflare, wydanie produkcyjne pozostaje ręczne.

#### 2. Dowody odbioru

**File**: `context/changes/new-pr-ci-cd-workflow/plan.md`

**Intent**: Powiązać ocenę z konkretną wersją PR i odróżnić pominięcie od sukcesu.

**Contract**: Przy odbiorze dopisać przed References odnośniki do przebiegów, zdarzenia, SHA i wyniki. Jeśli Actions są niedostępne, zapisać blokadę i pozostawić odbiór otwarty.

### Success Criteria:

#### Automated Verification:

- `git diff --check` i `git diff --cached --check` dla zmienionych dokumentów nie zgłaszają błędów.
- `gh pr checks <numer> --repo wstejka/asset-ledger` pokazuje sukces PR checks po poprawce dla najnowszej wersji PR.

#### Manual Verification:

- Draft i jego aktualizacja pomijają job, a przejście do review bez commita uruchamia cztery kontrole.
- Otwarcie i ponowne otwarcie gotowego PR uruchamiają job, a aktualizacja pokazuje błąd i po poprawce sukces.
- PR do innej gałęzi pomija workflow. Wynik na master pozostaje informacyjny, a dokumentacja zachowuje podział odpowiedzialności za wydania.

## Testing Strategy

### Unit Tests:

Uruchomić istniejące zestawy z fazy 1. Sprawdzić zgodność listy z etapem preview bez wywoływania procesu wydania.

### Integration Tests:

Odbiór obejmuje zdarzenia GitHuba i wyniki joba. Użyć osobnej gałęzi z samą zmianą, bez roboczych plików CPI. Przed próbą potwierdzić dostępność Actions i możliwość tworzenia draftów na koncie `wstejka`. Nie zmieniać ustawień repozytorium.

### Manual Testing Steps:

1. Na autoryzowanym PR do master otworzyć draft i dodać commit. Sprawdzić, że kroki nie wystartowały.
2. Zmienić stan na gotowy bez commita. Potwierdzić cztery zielone kroki. Zamknąć i ponownie otworzyć gotowy PR.
3. Na gałęzi testowej wprowadzić odwracalny błąd lint w śledzonym pliku objętym ESLint. Sprawdzić czerwony krok, brak wymogu tego statusu i brak wdrożenia. Usunąć błąd kolejnym commitem i porównać SHA.
4. Sprawdzić otwarcie gotowego PR do master oraz próbę z inną bazą na osobnych PR-ach lub dostępnych przebiegach. Wykluczyć konflikt merge jako przyczynę braku uruchomienia. Nie scalać prób.

## Performance Considerations

Jedna instalacja ogranicza koszt. Limit 15 minut jest początkowym założeniem. Przy odbiorze zanotować czas poprawnego przebiegu. Przekroczenie limitu wymaga diagnozy przed jego zwiększeniem.

## Migration Notes

Brak migracji danych. Wycofanie zmiany polega na cofnięciu aktywnego workflow i aktualizacji dokumentacji. Wyłączony starter pozostaje na miejscu.

## Odbiór na GitHubie — 2026-12-28

Próby w `wstejka/asset-ledger` na bazie `5e8d8eb` używały kopii workflow z `664a688`. W tabeli podano SHA gałęzi źródłowej. Linki prowadzą do przebiegów GitHub Actions.

| PR | Zdarzenie | SHA | Wynik |
| --- | --- | --- | --- |
| [#18](https://github.com/wstejka/asset-ledger/pull/18) | Otwarcie draftu | `294dacd` | [skipped](https://github.com/wstejka/asset-ledger/actions/runs/52327217953) |
| #18 | Aktualizacja draftu | `065a0e4` | [skipped](https://github.com/wstejka/asset-ledger/actions/runs/52327252766) |
| #18 | Gotowy do review bez nowego commita | `065a0e4` | [success](https://github.com/wstejka/asset-ledger/actions/runs/52327286783), cztery kontrole w jobie trwającym 2 min 27 s |
| #18 | Ponowne otwarcie | `065a0e4` | [success](https://github.com/wstejka/asset-ledger/actions/runs/52327391187) |
| #18 | Aktualizacja z nieużywaną zmienną | `2108575` | [failure](https://github.com/wstejka/asset-ledger/actions/runs/52327446758), ESLint w `verify:cloudflare`, kod 1 |
| #18 | Cofnięcie błędu | `2b93238` | [success](https://github.com/wstejka/asset-ledger/actions/runs/52327863648), `gh pr checks 18 --repo wstejka/asset-ledger` potwierdził `pass` w 58 s |
| [#19](https://github.com/wstejka/asset-ledger/pull/19) | Otwarcie do `test/pr-checks-664a688-base` | `065a0e4` | Brak konfliktu i 0 przebiegów dla gałęzi `test/pr-checks-664a688-other` |
| [#20](https://github.com/wstejka/asset-ledger/pull/20) | Otwarcie gotowego PR do `master` | `9d93ec8` | [success](https://github.com/wstejka/asset-ledger/actions/runs/52327302078), 1 min 42 s |

Przy czerwonym wyniku #18 polecenie `gh pr checks 18 --required` nie wykazało wymaganych kontroli. GitHub zwrócił `protected: false` dla `master`. Nie zmieniano zasad ochrony. Wszystkie trzy PR-y zamknięto bez scalenia i usunięto cztery tymczasowe gałęzie. Zdalny `master` pozostał na `5e8d8eb`. Próby potwierdzają działanie pliku z gałęzi PR. Workflow nie został jeszcze włączony na zdalnym `master`.

## References

- [Opis zmiany](change.md)
- [Kontrole preview](../../../scripts/preview-release.mjs#L193)
- [Plan testów](../../foundation/test-plan.md)
- [GitHub — zdarzenia pull_request](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#pull_request)
- [GitHub — warunki uruchamiania jobów](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-jobs-with-conditions)

## Progress

### Phase 1: Walidacja gotowych PR do master

#### Automated

- [x] 1.1 `actionlint .github/workflows/pr-checks.yml` kończy się bez błędów. — 664a688
- [x] 1.2 W czystej kopii bez plików środowiskowych i sekretów `npm ci` oraz cztery polecenia z fazy 1 kończą się kodem 0. — 664a688

#### Manual

- [x] 1.3 Przegląd konfiguracji potwierdza cztery zdarzenia, filtr master, pomijanie draftów, minimalne uprawnienia i brak wdrożeń. — 664a688

### Phase 2: Odbiór i dokumentacja

#### Automated

- [x] 2.1 `git diff --check` i `git diff --cached --check` dla zmienionych dokumentów nie zgłaszają błędów. — 5ef7593
- [x] 2.2 `gh pr checks <numer> --repo wstejka/asset-ledger` pokazuje sukces PR checks po poprawce dla najnowszej wersji PR. — 5ef7593

#### Manual

- [x] 2.3 Draft i jego aktualizacja pomijają job, a przejście do review bez commita uruchamia cztery kontrole. — 5ef7593
- [x] 2.4 Otwarcie i ponowne otwarcie gotowego PR uruchamiają job, a aktualizacja pokazuje błąd i po poprawce sukces. — 5ef7593
- [x] 2.5 PR do innej gałęzi pomija workflow. Wynik na master pozostaje informacyjny, a dokumentacja zachowuje podział odpowiedzialności za wydania. — 5ef7593
