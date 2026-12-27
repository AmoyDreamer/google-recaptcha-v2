# google-recaptcha-v2

A browser wrapper for [invisible reCAPTCHA v2](https://developers.google.com/recaptcha/docs/invisible).
Use the public site key in your page. Keep the secret on your server and
[verify the response token](https://developers.google.com/recaptcha/docs/verify)
before accepting the form submission.

Version 1.1.0 adds a separate validation handle for each form. Existing
single-form pages can keep using `GoogleReCaptcha.validate`.

## Installation

Choose one way to load the wrapper. For a CommonJS browser bundle, install
the package and import it in your bundle.

```sh
npm install --save-exact google-recaptcha-v2@1.1.0
```

```js
var GoogleReCaptcha = require('google-recaptcha-v2');
```

For a classic script, load the pinned CDN file before your page code.
It exposes `window.GoogleReCaptcha`.

```html
<script src="https://unpkg.com/google-recaptcha-v2@1.1.0/index.js"></script>
```

## Upgrading from 1.0.4

- Keep your existing site key and callbacks. If you use a CDN, update the
  pinned URL when you upgrade.
- Give each form its own container ID and keep the handle returned by
  `init`. The static methods target the most recently initialized active widget.
- If `init` returns a handle but initialization fails, `validate(event)`
  still cancels the default action. Before retrying, remove the old listener
  and call `handle.destroy()`. Bind the replacement handle to the form.

See the [changelog](./CHANGELOG.md) for the full list of changes.

## One form

The original click handler still works. Place the container in the DOM before
calling `init`. Without an `id`, the wrapper picks the first `.g-recaptcha`.

```html
<div class="g-recaptcha"></div>
<button id="validate" type="button">Verify</button>
<p id="captcha-status" role="status"></p>
<script>
    GoogleReCaptcha.init({
        siteKey: 'YOUR_PUBLIC_SITE_KEY',
        callback: function(token) {
            document.getElementById('captcha-status').textContent = '';
            // Send the token to your server with this form's data.
        },
        errorCallback: function(error) {
            document.getElementById('captcha-status').textContent = error.message;
        }
    });
    document.getElementById('validate').onclick = GoogleReCaptcha.validate;
</script>
```

## Multiple forms

Bind each form's `submit` event so that keyboard submissions also trigger
validation. In this example, `submitOrder` and `submitSignup` are application
callbacks that send the token and the corresponding form data to your server.

```html
<form id="order">
    <div id="order-captcha"></div>
    <button type="submit">Place order</button>
    <p role="status"></p>
</form>
<form id="signup">
    <div id="signup-captcha"></div>
    <button type="submit">Sign up</button>
    <p role="status"></p>
</form>
```

```js
function bindCaptcha(formId, containerId, onToken) {
    var form = document.getElementById(formId);
    var status = form.querySelector('[role="status"]');
    var handle = GoogleReCaptcha.init({
        id: containerId,
        siteKey: 'YOUR_PUBLIC_SITE_KEY',
        callback: function(token) {
            status.textContent = '';
            onToken(token);
        },
        errorCallback: function(error) {
            status.textContent = error.message;
        }
    });
    function validate(event) {
        event.preventDefault();
        if (handle) handle.validate();
    }
    form.addEventListener('submit', validate);
    return function unmount() {
        form.removeEventListener('submit', validate);
        if (handle) handle.destroy();
    };
}

var unmountOrder = bindCaptcha('order', 'order-captcha', submitOrder);
var unmountSignup = bindCaptcha('signup', 'signup-captcha', submitSignup);
```

The listener prevents the browser's default submission even if `init`
returns no handle. To prevent repeat submissions, guard each form while
validation or its server request is pending.

Make server-side operations idempotent across retries, even when a new
token is issued. Do not use the reCAPTCHA token as an idempotency key.

Call `unmountOrder()` or `unmountSignup()` when removing the corresponding
form. `destroy()` releases the wrapper's handlers and removes its child
node. Calls and late provider callbacks for that handle are ignored.
Requests already sent to your server can still complete.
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
  If both an `execute` promise rejection and an error callback report the
  same failure before a retry, the wrapper reports it once. It ignores
  promise rejections from earlier attempts.

  Provider callbacks identify only the widget. Avoid overlapping challenges
  for the same form. A late error callback can arrive after a successful
  retry. If retries require strict isolation, detach the old listener,
  call `handle.destroy()`, and initialize and bind a new handle.

## Development

For contributors, use Node.js 24 and rebuild `index.js` after editing `src/index.js`.

```sh
npm ci --ignore-scripts
npm run build
npm test
npm pack --dry-run
```

Use `npm run watch` to rebuild on source changes.

## License

[MIT](./LICENSE)
