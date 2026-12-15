# CITY HUNT — Sępólno Krajeńskie · 0.2.0

**Zacznij od tej wersji, nie od 0.1.0.** Zawiera aktualizator Android i automatyczne budowanie podpisanego APK w GitHub Actions. Jest to kod źródłowy, nie APK. Nie wykonano kompilacji Androida, wdrożenia GitHub/Cloudflare ani testów na telefonach. Pięć testów logiki serwera przeszło lokalnie.

## 1. Jednorazowe przygotowanie na Windows

Potrzebujesz kont GitHub (https://github.com/) i Cloudflare (https://dash.cloudflare.com/). Repozytorium i pliki APK będą **publiczne**, aby cztery telefony mogły je pobierać bez logowania. Nie wrzucaj tam danych graczy, tokenów ani klucza. GPS trafia do osobnego serwera gry, nie do GitHub. Jeśli nie akceptujesz publicznego kodu, nie uruchamiaj skryptu; potrzebny będzie inny hosting aktualizacji.

Zainstaluj Git, GitHub CLI, Node.js (22 LTS lub nowsze zgodne wydanie) i JDK 17. Możesz użyć winget (w PowerShell):

```powershell
winget install --id Git.Git -e
winget install --id GitHub.cli -e
winget install --id OpenJS.NodeJS.LTS -e
winget install --id EclipseAdoptium.Temurin.17.JDK -e
```

Jeżeli masz już Android Studio, skrypt może użyć jego keytool. Nie potrzebujesz Android SDK ani Gradle na komputerze. Po instalacji programów zamknij i ponownie otwórz PowerShell.

1. Rozpakuj ZIP, wejdź do katalogu `CityHunt` i otwórz tam PowerShell (np. wpisz `powershell` w pasku adresu Eksploratora).
2. Uruchom:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\setup-once.ps1
   ```
3. Potwierdź publiczne repozytorium. Zaloguj się do GitHub i nadaj CLI dostęp do workflow. Wybierz nazwę nowego repozytorium (np. city-hunt).
4. Jeśli nie masz już serwera City Hunt, skrypt uruchomi wdrożenie Cloudflare. Zaloguj się w przeglądarce, skonfiguruj workers.dev, jeśli wymagane, i wklej adres HTTPS z wyniku wdrożenia. Jeśli masz istniejący serwer z wersji 0.1, możesz podać jego adres bez ponownego wdrażania.
5. Skrypt wygeneruje **stały klucz podpisu** poza katalogiem projektu i prześle go jako sekret GitHub Actions. Zabezpiecz kopię pliku `cityhunt.p12` oraz hasło w menedżerze haseł. Plik `password.dpapi` działa tylko na tym koncie Windows; nie jest samodzielną przenośną kopią hasła. Nie publikuj ani nie przesyłaj klucza na czat. Utrata klucza uniemożliwia aktualizowanie istniejącej instalacji. W GitHub przechowuj go wyłącznie w Actions secrets; ogranicz dostęp do repozytorium i nie uruchamiaj niezaufanych workflow.
6. Skrypt utworzy repo, ustawi sekrety i adres serwera, wypchnie kod i otworzy stronę Actions. Po udanym przebiegu otwórz na telefonie `https://github.com/TWOJ_LOGIN/NAZWA_REPO/releases/latest/download/CityHunt.apk` (podstaw adres wyświetlony przez skrypt). Wyślij ten sam link trzem znajomym. Nie instaluj wcześniej wersji debug 0.1.0 podpisanej innym kluczem.

Android może poprosić o zgodę na instalację z przeglądarki. Nie wyłączaj Play Protect. Android 8+. Jeżeli wersja 0.1.0 została już zainstalowana z innym podpisem, pierwsze przejście na podpisaną wersję 0.2.0 może wymagać jednorazowego odinstalowania starej (lokalne dane zostaną utracone). Późniejsze wersje z tym samym podpisem nie wymagają odinstalowania.

### Gdy konfiguracja się przerwie

Nie generuj nowego klucza i nie usuwaj istniejącego repozytorium. Jeżeli nie ma jeszcze repo na GitHub i nie ma lokalnego `.git`, możesz uruchomić skrypt ponownie z tą samą nazwą; użyje zapisanego klucza. Jeżeli repo już istnieje, dokończ ręcznie brakujący krok (sekrety/zmienna/commit/push), z tym samym kluczem. W Settings > Secrets and variables > Actions muszą być `CITYHUNT_KEYSTORE_B64` (base64 całego pliku p12), `CITYHUNT_KEY_PASSWORD` i zmienna `CITYHUNT_SERVER` (adres HTTPS). Jeśli kod już znajduje się na main, uruchom Actions > Publish Android update > Run workflow. Nie wysyłaj sekretów przy zgłaszaniu błędów.

## 2. Kolejne aktualizacje — bez PC

- Po opublikowaniu wydania aplikacja sprawdza aktualizację po uruchomieniu, poza pokojem gry. Możesz też nacisnąć „Sprawdź aktualizacje”. Przed instalacją opuść pokój i wyłącz GPS.
- Pobiera `update.json` i `CityHunt.apk` przez HTTPS z przypisanego repozytorium GitHub, sprawdza SHA-256, kod wersji, identyfikator pakietu i zgodność podpisu z zainstalowaną aplikacją. Android dodatkowo weryfikuje instalację. Pobieranie odbywa się w aplikacji, z paskiem postępu, jeśli serwer poda rozmiar.
- Przy pierwszym samodzielnym update Android może wymagać zezwolenia aplikacji City Hunt na instalowanie z tego źródła. Wróć do aplikacji i potwierdź instalację. Nie jest to cicha instalacja. Gdy obrót ekranu lub zamknięcie aplikacji przerwie procedurę, ponownie sprawdź aktualizacje.
- Ustawienia są zachowane przez instalację na istniejącą aplikację. Każdy z czterech telefonów aktualizuje się osobno.

### Publikacja następnych wersji (dla osoby rozwijającej kod)

Wgraj zmiany do tego samego repozytorium (main) i zwiększ `versionCode` oraz `versionName` w `android/app/build.gradle` (np. 3 i 0.3.0). Workflow automatycznie kompiluje, podpisuje i publikuje APK + manifest. Nie zmieniaj `applicationId`, aliasu ani klucza. Nigdy nie publikuj dwóch różnych APK pod tym samym numerem. Zmiany tylko w backendzie wymagają osobnego wdrożenia Cloudflare; ta wersja automatyzuje APK, nie wdrożenia serwera. W kolejnych wersjach zachowuj zgodność API lub zaplanuj migrację wszystkich telefonów.

Do publikowania kodu potrzebny jest dostęp do repozytorium. Bez podłączonego narzędzia z prawem zapisu asystent może przygotować pliki, ale nie może sam ich opublikować. Zmiany można wprowadzić przez GitHub w przeglądarce telefonu (edytor plików lub środowisko Codespaces, jeśli dostępne), bez lokalnej kompilacji. Po wdrożeniu nowego wydania zwykli gracze używają wyłącznie aktualizatora.

## 3. Pierwsza gra

- Adres serwera jest ustawiony w kompilacji; każdy wpisuje swój pseudonim. Gospodarz tworzy pokój, pozostali wpisują 8-znakowy kod.
- Każdy włącza GPS/synchronizację w poczekalni i zezwala na dokładną lokalizację. Warto zezwolić na powiadomienia i sprawdzić, czy system nie ubija usługi przy zablokowanym ekranie. Po zamknięciu procesu może być konieczne ręczne wznowienie usługi.
- Gospodarz uruchamia rozgrywkę (4 osoby). Na próbę ustaw 1 minutę ukrywania, 5 minut poszukiwań i 150 m strefy. Standardowo 25/120/150.
- Chowający zatwierdza punkt GPS w fazie ukrycia. Jeśli nie zrobi tego do końca odliczania, runda czeka na punkt. Po zatwierdzeniu czas szukania rusza. Pytania odnoszą się do stałego środka strefy, nie bieżącej pozycji chowającego.
- Szukający zadają pytania; chowający wybiera jedną kartę z wylosowanych, zanim zadane zostanie następne pytanie. Limit 5 kart. Pytania co 4 minuty. Bonusy z ręki naliczają się do wyniku; zagranie klątwy zużywa kartę. W grze trzy osoby szukają razem na podstawie umowy, nie jest to wymuszane.
- Termometr: rozpocznij, przejdź co najmniej 200 m z marginesem błędu i zakończ. Kierunki/radary wykreślają obszar z zapasem na niepewność GPS. Termometr na mapie pokazuje orientacyjną linię podziału, bez automatycznego wykreślenia.
- Po znalezieniu szukający zgłasza to, a chowający potwierdza. Gospodarz uruchamia następną rundę. Cztery rundy, każdy chowa się raz.
- Na koniec zatrzymajcie GPS. Pokoje automatycznie wygasają po 24 h. Nie loguj danych GPS do usług zewnętrznych. Tylko osoby, które zgodziły się na udział, mogą grać.

## 4. Co jest zaimplementowane, a co wymaga dalszych prac

- GPS: natywny `LocationManager`, żądanie próbek co 2 s (GPS) i 5 s (sieć); faktyczna częstotliwość zależy od telefonu. Synchronizacja HTTPS w pętli co około 5 s + czas żądania. Dane starsze niż 20 s lub z dokładnością powyżej 25 m nie są używane do odpowiedzi. Android podaje szacowaną dokładność, nie gwarantowany błąd. Odrzucenie oznaczonych lokalizacji testowych nie jest pełnym anti-cheatem.
- Serwer: osobne tokeny sesji, prywatny widok każdej roli, cztery osoby, rotacja, limit czasu, radar/kierunek/termometr, dobór kart. Nie wysyła lokalizacji ani środka strefy chowającego szukającym. Pytania zawierają pozycje szukających. Administrator serwera ma dostęp do danych. Kod pokoju udostępniaj tylko znajomym. Nie ma jeszcze silnego limitowania prób dołączenia ani kont użytkowników. Kod i APK mogą być publiczne; serwer i gra są przeznaczone dla grupy znajomych, bez publicznych zaproszeń.
- Mapa: rzeczywiste kafelki OpenStreetMap przez internet, podstawowe przesuwanie/zoom, własna pozycja, overlay pytań. Obszar to **proponowane koło 2 km** od współrzędnych 53.45198,17.53169, a nie zweryfikowane granice miasta. Nie wymusza ograniczeń ruchu szukających. Nie obejmuje weryfikacji dostępności posesji. Użycie OSM standard tiles wymaga zgodności z https://operations.osmfoundation.org/policies/tiles/ — przed regularnym używaniem skonfiguruj identyfikowalny kontakt w User-Agent w MainActivity.java lub własnego dostawcę kafelków; brak prefetchu. Atrybucja widoczna na mapie. Nie ma gwarancji dostępności kafelków.
- Karty: talia 100 egzemplarzy, 5 rodzajów efektów (3 bonusy, 2 czasy ciszy radiowej). Nie jest to docelowe 100 unikalnych kart. Brakuje zdjęć, lokalnych wyzwań, veto, historii między sesjami, powiadomień o klątwach w tle. Endgame jest wykrywany na serwerze, ale pozostanie w miejscu jest umową i aplikacja wyświetla ostrzeżenie o wyjściu ze strefy; brak zaawansowanej walidacji ruchu.
- Koszty: serwer używa SQLite Durable Objects, dostępnego także w Workers Free. Kontroluj limity Cloudflare; brak gwarancji darmowości przy każdej intensywności użycia. Nie ma płatnego API mapowego w kodzie.

## 5. Testy przed właściwą grą

1. Cztery telefony, cztery sieci lub różne połączenia, dołączenie i odnowienie połączenia.
2. Sprawdź sygnał GPS na otwartej przestrzeni i między budynkami, zablokuj ekran na 5 min i ponownie otwórz aplikację. Jeśli GPS zostaje zatrzymany, sprawdź ustawienia baterii konkretnego urządzenia.
3. Przetestuj radar przy znanej odległości, w tym w pobliżu granicy. Potwierdź, że pozycja chowającego nie jest widoczna na telefonach szukających. Sprawdź termometr, karty, endgame, wyniki i rotację.
4. Ustal bezpieczne granice pieszej gry. Nie wchodź na prywatne posesje, tory, zamknięte obiekty, lód ani ruchliwe drogi poza przejściami.

Źródła techniczne: Android https://developer.android.com/develop/sensors-and-location/location/permissions oraz https://developer.android.com/about/versions/14/changes/fgs-types-required ; Cloudflare https://developers.cloudflare.com/durable-objects/get-started/ ; współrzędne https://mapapogodowa.pl/pogoda/polska/sepolno-krajenskie/mapa/ .

Źródła aktualizatora: https://developer.android.com/studio/publish ; https://developer.android.com/reference/android/content/pm/PackageManager ; https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets ; https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository .
