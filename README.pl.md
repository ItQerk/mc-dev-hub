# MC Dev Hub

Aplikacja desktopowa (Electron + TypeScript) ułatwiająca pisanie pluginów do Minecrafta: uruchamiasz wiele instancji
serwerów (Paper, Purpur, Folia) i proxy (Velocity, BungeeCord), każda z własną konsolą.

> Nieoficjalne narzędzie. Nie jest zatwierdzone przez Mojang Studios ani Microsoft i nie jest z nimi powiązane.

## Uruchomienie

Wymagane: Node.js 22+ i Java.

```
npm install
npm start
```

## Budowanie i wydawanie wersji

```
npm run pack      # szybki test (dist/win-unpacked)
npm run dist      # instalator w dist/
npm version patch
git push --follow-tags   # GitHub Actions zbuduje i opublikuje wydanie z SHA256SUMS.txt
# wcześniej opisz zmiany w CHANGELOG.md pod nagłówkiem [Unreleased] - przy wydaniu trafią do nowej wersji
# albo bez terminala: Actions -> Release -> Run workflow (patch/minor/major)
```

## Bezpieczeństwo (skrót)

- Pobieranie tylko przez HTTPS z zaufanych hostów, weryfikacja sum kontrolnych (SHA-256, dla Purpura MD5);
  niezgodny plik jest usuwany. „Tryb ścisły” w Ustawieniach odrzuca pliki bez opublikowanej sumy.
- Aktualizacje: sprawdzenie SHA-512 z `latest.yml` oraz SHA-256 opublikowanego przez GitHub; bez weryfikacji instalacja jest blokowana.
- Okno aplikacji jest w sandboxie, DevTools wyłączone w wersji instalacyjnej, linki zewnętrzne ograniczone do listy hostów.
- **Serwery nie są izolowane** – pluginy to kod Javy z twoimi uprawnieniami. Uruchamiaj tylko zaufane pluginy.

Więcej: [README.md](README.md). Licencja: GNU GPL v3 lub nowsza (GPL-3.0-or-later) – kod jest otwarty, a każda dystrybuowana kopia lub modyfikacja musi mieć udostępniony pełny kod źródłowy na tej samej licencji. Informacje o źródłach: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
