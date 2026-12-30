# AssetLedger

AssetLedger to prywatny rejestr zakupów polskich obligacji skarbowych **EDO, ROS i ROD**. Dla każdego zakupu pokazuje kapitał nominalny i odsetki brutto naliczone do dnia wyceny. Filtr dat zawęża listę zakupów, a podsumowanie zawsze obejmuje cały portfel.

[Uruchomienie lokalne](#uruchomienie-lokalne) · [Przykładowy zakup](#przykładowy-zakup) · [Testy](#testy) · [Dokumentacja](#dokumentacja)

## Jak działa portfel

- **Dostęp do danych.** Po zalogowaniu widzisz własne zakupy. Aplikacja sprawdza sesję, a polityki Row Level Security (RLS) w PostgreSQL ograniczają dostęp do wierszy właściciela.
- **Zakupy.** Wybierasz emisję z katalogu, podajesz datę i liczbę obligacji oraz sprawdzasz oprocentowanie i marżę. Każdy zakup możesz edytować lub trwale usunąć po potwierdzeniu. Jeżeli w drugiej karcie zmieniono wpis, trzeba ponownie sprawdzić jego dane przed usunięciem.
- **Wycena.** W pierwszym roku obowiązuje oprocentowanie z zakupu. W kolejnych latach silnik uwzględnia marżę, inflację (CPI) i roczną kapitalizację. Naliczanie kończy się najpóźniej w dniu wykupu. Gdy brakuje wymaganego odczytu CPI, aplikacja pokazuje kapitał i oznacza odsetki jako niedostępne.

## Uruchomienie lokalne

Potrzebujesz Gita, Node.js z [`.nvmrc`](.nvmrc), npm zgodnego z polem `packageManager` w [package.json](package.json) i działającego Dockera. Poniższe polecenia zakładają dostęp do GitHuba przez SSH oraz zainstalowany nvm.

```bash
git clone git@github.com:wstejka/asset-ledger.git
cd asset-ledger
nvm install
npm ci
npx supabase start
npx supabase migration up --local
cp .dev.vars.example .dev.vars
```

W pliku `.dev.vars` ustaw `SUPABASE_KEY` na lokalny klucz **publishable** lub **anon** z wyniku `npx supabase status`. Zachowaj pozostałe wartości z [szablonu](.dev.vars.example). Klucze uprzywilejowane, w tym `service_role`, są odrzucane przez aplikację. Plików z kluczami i hasłami nie dodawaj do repozytorium.

```bash
npm run dev
```

[Utwórz konto lokalne](http://localhost:4321/auth/signup), [zaloguj się](http://localhost:4321/auth/signin) i otwórz [portfel](http://localhost:4321/dashboard). Lokalnie wystarczy e-mail i hasło. W chmurze logowanie odbywa się przez Google. Lokalna konsola [Supabase Studio](http://localhost:54323) pozwala sprawdzić dane. Po pracy zatrzymaj serwer przez Ctrl+C i uruchom `npx supabase stop`.

## Przykładowy zakup

W pustym portfelu wybierz **Dodaj nowe** i wpisz dane z [testu wyceny EDO1124](tests/e2e/portfolio-edo1124.spec.ts).

| Emisja  | Data zakupu | Liczba obligacji | Oprocentowanie w pierwszym roku | Marża |
| ------- | ----------- | ---------------: | ------------------------------: | ----: |
| EDO1124 | 15.11.2014  |                2 |                            6,5% | 1,25% |

Kliknij **Zapisz zakup** i odśwież stronę. Na liście powinien pozostać jeden zakup. Zarówno przy zakupie, jak i w podsumowaniu zobaczysz **200,00 zł kapitału** i **151,10 zł odsetek brutto**. Termin wykupu tej emisji już minął, więc wynik nie zależy od dzisiejszej daty.

Zmień liczbę obligacji na jedną i sprawdź, czy podsumowanie pokazuje 100,00 zł kapitału i 75,55 zł odsetek. Usuń przykładowy zakup, potwierdź operację i sprawdź, czy portfel jest pusty.

## Architektura

| Warstwa                                     | Odpowiedzialność                                                                                                                     |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| [Astro i React](src/components/portfolio)   | Strony renderowane na serwerze oraz interaktywne formularze, filtry i lista zakupów. Interfejs korzysta z TypeScript i Tailwind CSS. |
| [API zakupów](src/lib/purchase-api.ts)      | `GET` i `POST /api/purchases` oraz `PATCH` i `DELETE /api/purchases/:id`. Obsługa sesji, walidacji i konfliktów wersji.              |
| [Silnik wyceny](src/lib/bonds/calculate.ts) | Obliczenia na ułamkach, kapitalizacja i zaokrąglenie wartości jednej obligacji do groszy przed przemnożeniem przez liczbę sztuk.     |
| [Supabase](supabase/migrations)             | Uwierzytelnianie, PostgreSQL, polityki RLS, katalog emisji i historia CPI.                                                           |
| [Cloudflare Workers](workers)               | Aplikacja działa w środowisku Workers. Oddzielne procesy obsługują zadania okresowe i aktualizacje katalogu.                         |

## Testy

Po `npm ci` możesz uruchomić poniższe zestawy bez lokalnej bazy.

| Polecenie                    | Zakres                                                                                                                      |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `npm run test:vitest`        | Testy Vitest, w tym obliczenia oraz obsługa błędów usuwania i odczytu.                                                      |
| `npm run test:release:quick` | Sześć zestawów obejmujących wycenę, zakupy, zadania okresowe, wydanie preview, interfejs portfela i konfigurację wdrożenia. |
| `npm run verify:cloudflare`  | ESLint, diagnostyka Astro, konfiguracja środowisk i walidacja uwierzytelniania.                                             |

### Testy przeglądarkowe

[Plan testów, §5](context/foundation/test-plan.md#5-quality-gates) wskazuje ryzyko utraty zakupu lub rozbieżności kwot po odświeżeniu. [Test EDO1124](tests/e2e/portfolio-edo1124.spec.ts) sprawdza liczbę wpisów, kapitał i odsetki przed przeładowaniem i po nim. [Testy usuwania](tests/e2e/portfolio-delete.spec.ts) obejmują m.in. edycję w drugiej karcie i utratę odpowiedzi serwera.

1. Uruchom lokalne Supabase i skonfiguruj `.dev.vars` według instrukcji powyżej.
2. Przez lokalny formularz rejestracji utwórz osobne konto z pustym portfelem. W katalogu głównym projektu utwórz ignorowany przez Git plik `.env.e2e`. Wpisz w nim `E2E_USERNAME` (adres e-mail konta) i `E2E_PASSWORD` w formacie `NAZWA=wartość`, każdą zmienną w osobnym wierszu.
3. Zainstaluj Chromium i uruchom Playwright.

```bash
npx playwright install chromium
npm run test:e2e
```

[Skrypt E2E](scripts/test-e2e.mjs) buduje tymczasową kopię aplikacji na porcie 4323. Serwer deweloperski może nadal działać na 4321. Raport otworzysz poleceniem `npx playwright show-report`.

### Integracja i izolacja danych

Na lokalnej bazie testowej z zastosowanymi migracjami uruchom kolejno oba zestawy.

```bash
npm run test:purchases:local
npm run test:rls:local
```

Pierwszy zestaw wymaga wolnego portu 4322 i sprawdza operacje zakupów przez HTTP oraz funkcje bazy. Drugi sprawdza uprawnienia dwóch użytkowników i klienta anonimowego. Skrypty zakładają i usuwają konta testowe.

- `npm run smoke` sprawdza lokalny przepływ rejestracji, logowania i wylogowania na działającym serwerze z testową bazą.
- `npm run test:session:local` wymaga wolnego portu 4321. Tymczasowo restartuje Supabase z czasem życia tokenu skróconym do 60 sekund. Po przerwaniu procesu sprawdź, czy `jwt_expiry` w [config.toml](supabase/config.toml) wynosi 3600. W razie potrzeby przywróć tę wartość i wykonaj `npx supabase stop`, a następnie `npx supabase start`.
- `npm run test:rls:preview` wymaga dostępu do wydzielonego projektu preview przez Supabase CLI. Operacje na zakupach korzystają z sesji użytkowników testowych.

## Deployment

[GitHub Actions](.github/workflows/pr-checks.yml) sprawdza pull requesty. Po scaleniu do `master` Cloudflare Workers Builds wdraża wersję preview za Cloudflare Access. Publikacja produkcyjna wymaga osobnego zatwierdzenia sprawdzonego commitu.

Pakiet preview możesz sprawdzić lokalnie bez publikacji.

```bash
CLOUDFLARE_ENV=preview npm run build
npm run check:worker-build -- preview
```

Konfigurację docelowego środowiska określa się podczas budowania. Przed wydaniem sprawdź [kontrakty konfiguracji](docs/reference/contract-surfaces.md), [procedurę preview](context/deployment/deploy-plan.md#preview-cutover-checklist) i [procedurę produkcyjną](context/deployment/deploy-plan.md#phase-7-first-production-deployment). Zadania okresowe mają [osobną konfigurację](workers/jobs/wrangler.jsonc).

## Dokumentacja

- [Wymagania produktu](context/foundation/prd.md) i [roadmapa](context/foundation/roadmap.md)
- [Stos technologiczny](context/foundation/tech-stack.md) i [infrastruktura](context/foundation/infrastructure.md)
- [Plan testów](context/foundation/test-plan.md) i [narzędzia testowe](context/foundation/test-stack.md)
- [Praca z GitHub Issues i pull requestami](docs/github-workflow.md)
- [Archiwum zmian](context/archive) i przykład pracy z 10xWorkflow nad usuwaniem zakupów — [plan](context/archive/2026-12-30-delete-bond-purchase/plan.md) oraz [przegląd implementacji](context/archive/2026-12-30-delete-bond-purchase/reviews/impl-review.md)

## Licencja

MIT
