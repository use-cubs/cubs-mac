# Cubs for Mac

The source of the Cubs app for Apple Silicon Macs, the one offered at [usecubs.com/getcubs](https://usecubs.com/getcubs/).

It is an Electron window around the Cubs web app (`https://usecubs.com/app/`). Nothing of the product runs on your Mac: your computers, files and agents live on your Cubs computer in the cloud. This repository is the whole app, so you can read exactly what it does before you install it.

## What it does differently from a browser tab

- Only `usecubs.com` and your dev-server preview addresses (`*.preview.usecubs.com`) load inside the app. Every other link opens in your default browser, and `vscode:`, `cursor:`, `claude:` and `mailto:` links open those apps.
- Sign-in links can be handed from your browser to the app through `cubs://signin?link=…`. The app accepts only `https://usecubs.com/api/auth/callback` links that way and ignores anything else.
- Windows are sandboxed, with no Node.js access for the page and no developer tools. The only permission a page can get is writing to the clipboard (for Copy buttons). Camera, microphone and location are refused.
- Downloads go to `~/Downloads` under a name that is not already taken. Closing the window keeps the app running, as Mac apps do.

All of this is in [`app/main.js`](app/main.js).

## Build it yourself

You don't need a Mac or Xcode. On Linux, with `curl`, `unzip`, `zip`, `python3` and `sha256sum`:

```sh
sh build.sh out
```

The script:

1. downloads Electron 45.7.0 for macOS (arm64) and rcodesign 0.29.0, and checks both against their published SHA-256 sums;
2. turns Electron's app into `Cubs.app` with `assemble.py` (name, bundle id `com.usecubs.mac`, icon, the `cubs://` address);
3. signs it ad hoc and zips it, then prints the zip's size and SHA-256.

The zip will not be byte-for-byte identical to the one on the website, because zip files record build times. Compare the contents instead: `Cubs.app/Contents/Resources/app/` in the download should hold the three files in `app/`, byte for byte.

## Limits

The app is signed ad hoc, not notarized, since that needs an Apple Developer ID. macOS stops the first open; System Settings > Privacy & Security > Open Anyway lets it through once.

## Contact

hi@usecubs.com · [@use_cubs](https://x.com/use_cubs) · [usecubs.com](https://usecubs.com)
