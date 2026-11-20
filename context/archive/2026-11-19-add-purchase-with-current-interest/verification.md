# Weryfikacja S-01

Stan na 2026-11-20. Odebrana wersja preview pochodzi z commita `e01702562f9771e59bb069c3f8c3306b00a7dc63`. Przygotowano go z czystej kopii tego commita na Node 26.13.0 i npm 11.20.0 z zależnościami z repozytorium. Zbudowana paczka wskazuje `asset-ledger-preview` oraz Supabase `uuzarnpwhugwbqymxxoz`. Weryfikacja wygenerowanego celu i dry-run Workera przeszły. SHA-256 uporządkowanego manifestu sum plików `dist/` to `6a47ca01dd360e2925b08f911d6ac5a7fea15d43747e1722f5d63df43ffcf3fb`.

## Dowody lokalne

- **Dane odniesienia i reguły.** `npm run validate:inflation-history` zaliczył 16 testów i zweryfikował 134 publikacje CPI od 2015-09 do 2026-10 oraz przypisania okresów. `npm run validate:bond-references` zweryfikował kontrakt danych F-01. `npm run test:bonds` zaliczył 57 testów. `npm run test:bonds:workerd` wykonał wszystkie 36 wycen i 12 przypadków dat Warszawy na tym samym silniku w lokalnym workerd.
- **FR-001, prywatność.** `npm run test:purchases:unit` zaliczył 15 testów. W fazie 3 na commicie `e8bdb9b` odebrano lokalne kontrole RLS i API dla dwóch właścicieli, anonimowego klienta i listy ponad 1000 wierszy.
- **FR-002, dodanie i pierwsza wycena.** W Chrome na lokalnym runtime potwierdzono zapis ROS, EDO i ROD, odrzucenie niepoprawnego wejścia, retry z tym samym kluczem po utracie odpowiedzi, odrębny komunikat po udanym zapisie i nieudanym odświeżeniu oraz zero odsetek dla zakupu w dniu wyceny. W fazie 5 nowy test RPC zaliczył lokalną próbę na dwóch syntetycznych kontach, w tym konkurencyjne ponowienie z jednym zapisem i zachowanie pierwszej wyceny przy zmianie danych CPI. Kontrolowana podmiana klucza drugiego żądania spowodowała oczekiwane niepowodzenie testu. Próby lokalne usunęły użyte konta syntetyczne.
- **FR-003 i US-01, lista.** `npm run test:portfolio-ui` zaliczył 9 testów, w tym dokładny format kwot, zegar Warszawy i kolejność odczytów. W lokalnym Chrome sprawdzono klawiaturę, ekran 375 px, zachowanie formularza oraz dostępność zakończonej emisji. Niedostępność CPI i zmianę daty sprawdzono za pomocą symulacji w przeglądarce. Odbiór fazy 4 udokumentowano w [Progress](plan.md#progress).
- **Środowiska i autoryzacja.** `npm run verify:cloudflare` zaliczył ESLint, Astro check, 8 testów wdrożenia i 4 testy uwierzytelniania. `npm run check:worker-build -- preview` potwierdził tożsamość i bindingi zbudowanego celu.

## Stan preview przed wydaniem

- **Supabase** `uuzarnpwhugwbqymxxoz`. Historia zawiera `20261117190000`. `public.purchases` ma włączone RLS z czterema politykami. Kolumna `submission_id` i oba RPC są oczekiwanym dodatkiem. Dry-run wskazał wyłącznie migrację `20261120120000_purchase_valuation.sql`.
- **Worker** `asset-ledger-preview`. Przed wydaniem wersja `afa6067a-598e-431c-a939-d819e7bbf189` obsługiwała 100% ruchu. Jest celem rollbacku. Poprzedni kod pochodzi z commita `edbb228`. Kandydat dodaje ekran portfela, endpoint, silnik oraz wersjonowane dane CPI i katalog emisji. Anonimowe żądania do `/dashboard` i `/api/purchases` zwracają 302 do Cloudflare Access.

## Wydanie preview, 2026-11-20

- Właściciel zatwierdził migrację, testy z syntetycznymi kontami i publikację commita `e017025` na stałym Workerze preview. Kolejność i rollback opisuje [plan wdrożenia](../../deployment/deploy-plan.md#s-01-preview-release-2026-11-20).
- Zastosowano migrację `20261120120000` wyłącznie na Supabase preview. Niezależny odczyt wykazał dwie wersje migracji, cztery polityki RLS, dwa nowe ograniczenia i aktywny trigger unieważniający snapshot. RPC są typu SECURITY INVOKER, mają pusty `search_path` i pozwalają na EXECUTE roli `authenticated`. Weryfikacja potwierdziła odmowę dla `anon`.
- Po przejściu testów RLS i RPC opublikowano zweryfikowaną paczkę. Wdrożenie `e1f21621-ce37-4652-9a25-42df569fbaaa` z 13:47 czasu Warszawy kieruje 100% ruchu na wersję `91c61514-14f5-40d0-8a5b-6c3cb548fed2`. Metadane wersji potwierdziły commit `e017025`, środowisko preview, oczekiwany projekt Supabase oraz nazwy obu istniejących sekretów.
- Anonimowe żądania do `/dashboard`, `/api/purchases` i `/auth/signin` zwróciły po wdrożeniu HTTP 302 do Cloudflare Access, zarówno na stałym adresie, jak i na adresie wersji `91c61514`.

## Odbiór po wdrożeniu

- **5.2, Supabase preview.** PASS. `npm run test:rls:preview` zaliczył 25 kontroli, a `npm run test:purchases:preview` zaliczył 14. Oba przebiegi potwierdziły usunięcie swoich syntetycznych kont i zakupów.
- **5.3, hosted preview.** PASS. Właściciel potwierdził odbiór w przeglądarce na obu urządzeniach, w tym logowanie Google, dodanie zakupu syntetycznego i trwałość listy po ponownym zalogowaniu. Zautomatyzowane kontrole powyżej potwierdziły wejście anonimowe zatrzymane przez Access i izolację dwóch kont na poziomie Supabase. [Dashboard preview](https://asset-ledger-preview.wstejka-936.workers.dev/dashboard)
- **5.4, porównanie PKO.** Dla wyceny na 2026-11-20 właściciel potwierdził osobno **kapitał PASS** i **odsetki PASS** według kryterium odbioru. Limit dla każdej kwoty to 0,1% błędu względnego, a odniesienie 0,00 PLN wymaga dokładnego zera.
