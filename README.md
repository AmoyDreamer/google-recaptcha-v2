# google-recaptcha-v2

A browser wrapper for [invisible reCAPTCHA v2](https://developers.google.com/recaptcha/docs/invisible).
Use the public site key in your page. Keep the secret on your server and
[verify the response token](https://developers.google.com/recaptcha/docs/verify)
before accepting the form submission.

The per-form handles and lifecycle behavior below are in the development version.
When testing this checkout, load its built `index.js` or install its local tarball.

## Installation

```sh
npm install google-recaptcha-v2
```

In a CommonJS browser bundle, use `var GoogleReCaptcha = require('google-recaptcha-v2');`.
A classic script tag exposes the same API as `window.GoogleReCaptcha`.
For CDN installations, pin the exact version you tested before updating a live page.

## One form

The original click handler still works. Place the container in the DOM before
calling `init`. Without an `id`, the wrapper picks the first `.g-recaptcha`.

```html
<div class="g-recaptcha"></div>
<button id="validate" type="button">Verify</button>
<script src="./index.js"></script>
<script>
    GoogleReCaptcha.init({
        siteKey: 'YOUR_PUBLIC_SITE_KEY',
        callback: function(token) {
            // Send the token to your server with this form's data.
        },
        errorCallback: function(error) {
            // Display a retry message. See error codes below.
        }
    });
    document.getElementById('validate').onclick = GoogleReCaptcha.validate;
</script>
```

## Multiple forms

Give each container its own ID and use the returned handle for each button.
In this example, `submitOrder` and `submitSignup` are application callbacks
that send the token and the corresponding form data to your server.

```js
var order = GoogleReCaptcha.init({
    id: 'order-captcha', siteKey: 'YOUR_PUBLIC_SITE_KEY', callback: submitOrder
});
var signup = GoogleReCaptcha.init({
    id: 'signup-captcha', siteKey: 'YOUR_PUBLIC_SITE_KEY', callback: submitSignup
});
document.getElementById('order-button').onclick = order.validate;
document.getElementById('signup-button').onclick = signup.validate;
```

On unmount, detach your click handler and call `order.destroy()` or
`signup.destroy()`. Destroy releases the wrapper's handlers and removes its
child node. Calls and late provider callbacks for that handle are ignored.
The page-wide provider script stays loaded. Reinitializing a container or its
ID replaces the previous active handle, even when a replacement node is selected
using the other mode. Repeated calls without an ID share one default slot.

## API

`GoogleReCaptcha.init(options)` returns a handle with `validate(event)` and
`destroy()`. Invalid options or a missing container return `undefined`.

| Option | Description |
| --- | --- |
| `siteKey` | Required public key from the [admin console](https://www.google.com/recaptcha/admin/). |
| `callback(token)` | Required function receiving a token for server verification. |
| `id` | Optional container ID. Omit for automatic container selection. |
| `host` | Script host, normally `www.google.com` or `www.recaptcha.net`. Use a trusted configuration shared by all forms. |
| `expiredCallback()` | Called when the token expires. Ask the user to verify again. |
| `errorCallback(error)` | Receives a numeric `code` and a `message`. |
| `debug` | Set to `true` to log widget readiness. |

Both container modes render explicitly to retain each widget's ID. The wrapper
passes the container's `data-badge` and integer `data-tabindex` to the provider.
Supply the site key and callbacks through `init`. Ordinary callback functions
receive `GoogleReCaptcha` as `this`, as in the original explicit mode.

Allow the wrapper to load the script once per page, or provide an already initialized
`window.grecaptcha` API. An incompatible host requested during loading fails
with code `-1`. An already loaded API takes precedence over the host option.

- `validate(event)` prevents the default action when given a DOM event, then
  resets and executes this widget. It can also be called without an event.
- `GoogleReCaptcha.validate`, `GoogleReCaptcha.destroy` and
  `GoogleReCaptcha.loaded` refer to the most recently initialized active widget.
  Use individual handles on pages with more than one form.
- Code `-1` indicates a missing container, initialization failure or early
  validation. If validation was early, wait until ready and try it again.
  After a script error, 30-second timeout, host conflict or render failure,
  the failed handle still prevents default submission until you call
  `handle.destroy()`. To retry, detach the old listener, destroy the failed
  handle, fix the cause and bind the new handle returned by `init`.
- Code `10001` indicates a provider validation failure. Offer another attempt.
  The wrapper reports the same failure only once if both a rejected promise
  and an error callback signal it. It ignores promise rejections from earlier
  attempts. Provider callbacks identify only the widget, so avoid overlapping
  challenges for the same form.

## Development

Use Node.js 24 to run the project checks. Edit `src/index.js`, then rebuild the
browser and CommonJS entry. Tests use a simulated DOM and provider without
sending requests to Google.

```sh
npm ci --ignore-scripts
npm run build
npm test
npm pack --dry-run
```

Use `npm run watch` to rebuild on source changes.

## License

[MIT](./LICENSE)
