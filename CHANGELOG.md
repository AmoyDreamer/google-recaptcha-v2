## 1.1.0

[Changes through 2026-12-20](https://github.com/AmoyDreamer/google-recaptcha-v2/pull/1)

### Added

- `init` returns a handle with `validate(event)` and `destroy()` for each form.
  The static click handler and automatic selection of the first `.g-recaptcha` still work.
- Forms share a single script load. A failed load or a 30-second timeout allows a fresh initialization.

### Fixed

- Route reset, execution, tokens, expiry and errors to the correct widget, including widget ID zero.
- Keep blocking default submission after a script error, timeout, host conflict or render failure.
  Remove the failed handle's listener and call `destroy()` before retrying.
- Retire active handles when a container is replaced, even when switching between
  automatic selection and an explicit ID. Destroyed handles leave events untouched.
- Ignore callbacks after teardown and late execution failures from earlier attempts.
  Report a failure only once when both the provider and its promise signal it.
- Preserve `data-badge`, `data-tabindex` and the callback receiver used by explicit rendering.

### Changed

- Render each widget explicitly so validation can use its own widget ID.
- Limit the npm package to the entry point, source, documentation, license and package metadata.
  The build uses UglifyJS directly. The `npm run build` and `npm run watch` commands remain available.

## 1.0.4 (2022.01.24)
### Feature
 - Update `README.md`.

## 1.0.3 (2022.01.24)
### Feature
 - Update the default method of output message on console.

## 1.0.2 (2022.01.24)
### Feature
 - Update `README.md`.

## 1.0.1 (2022.01.21)
### Feature
 - Add [Explicit Render](https://developers.google.com/recaptcha/docs/invisible#examples) mode, support [Auto Render](https://developers.google.com/recaptcha/docs/invisible#auto_render) and **Explicit Render**.
 - Update `GoogleReCaptcha.init`, add extended parameter `options`, remove parameter `host`.
 - Update `README.md`.

## 1.0.0 (2021.04.29)
### Feature
 - Add the basic features of [Google reCAPTCHA v2](https://developers.google.com/recaptcha/docs/invisible).
