## Unreleased

- Return per-form validation and cleanup handles from init, with automatic container selection when id is omitted.
- Route reset, execute, success, expiry and errors to the correct widget.
- Share script loading, allow retries on failure and ignore stale callbacks after teardown.
- Retire old handles across container selection modes and leave events untouched after destroy.
- Forward data-badge and data-tabindex to the renderer and preserve the explicit callback receiver.
- Ignore late execute rejections and deduplicate errors from the same attempt.
- Package only runtime files, source and documentation. Keep the existing npm build and watch commands.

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
