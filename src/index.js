/**
 * @author Allen Liu
 * @desc Invisible Google reCAPTCHA v2 for one or more forms.
 * @document https://developers.google.com/recaptcha/docs/invisible
 */
(function() {
    var GoogleReCaptcha = function(obj) {
        if (obj instanceof GoogleReCaptcha) return obj;
        if (!(this instanceof GoogleReCaptcha)) return new GoogleReCaptcha(obj);
        this.GoogleReCaptchaWrapped = obj;
    };
    if (typeof exports !== 'undefined') {
        if (typeof module !== 'undefined' && module.exports) {
            exports = module.exports = GoogleReCaptcha;
        }
        exports.GoogleReCaptcha = GoogleReCaptcha;
    } else {
        this.GoogleReCaptcha = GoogleReCaptcha;
    }

    var widgets = [];
    var loading = null;
    var sequence = 0;
    GoogleReCaptcha.size = 'invisible';
    GoogleReCaptcha.loaded = false;

    function latest() {
        return widgets[widgets.length - 1];
    }

    function updateLoaded() {
        GoogleReCaptcha.loaded = !!latest() && latest().widgetId !== null;
    }

    function report(callback, code, message) {
        if (typeof callback === 'function') callback.call(GoogleReCaptcha, { code: code, message: message });
    }

    function release(widget) {
        if (!widget.active) return;
        widget.active = false;
        widgets.splice(widgets.indexOf(widget), 1);
        updateLoaded();
        if (widget.widgetId !== null) {
            // Reset is best-effort if the application already detached the DOM.
            try { widget.api.reset(widget.widgetId); } catch (error) {}
        }
        if (widget.node && widget.node.parentNode) {
            widget.node.parentNode.removeChild(widget.node);
        }
        // The provider may retain old callbacks. Release the form and its handlers.
        widget.root = widget.node = widget.api = null;
        widget.callback = widget.expiredCallback = widget.errorCallback = null;
    }

    function destroy(widget) {
        if (!widget) return;
        widget.destroyed = true;
        release(widget);
    }

    function fail(widget, message) {
        var notify = widget.errorCallback;
        release(widget);
        report(notify, -1, message);
    }

    function validationError(widget, attempt) {
        if (!widget.active || widget.attempt !== attempt || widget.failed) return;
        widget.failed = true;
        report(widget.errorCallback, 10001, 'Google reCAPTCHA validation failed. Please retry.');
    }

    function validate(widget, event) {
        // A failed init releases resources but must still block an unverified submit.
        if (widget && widget.destroyed) return;
        if (event && typeof event.preventDefault === 'function') event.preventDefault();
        if (!widget || !widget.active) return;
        if (widget.widgetId === null) {
            report(widget.errorCallback, -1, 'Google reCAPTCHA is not ready. Please retry.');
            return;
        }
        // An execute Promise can reject after a retry or a token callback.
        var attempt = ++widget.attempt;
        widget.failed = false;
        try {
            widget.api.reset(widget.widgetId);
            var result = widget.api.execute(widget.widgetId);
            if (result && typeof result.catch === 'function') {
                result.catch(function() { validationError(widget, attempt); });
            }
        } catch (error) {
            validationError(widget, attempt);
        }
    }

    function render(widget) {
        if (!widget.active) return;
        // Google provides reset but no remove. Own only this child on remount.
        try {
            widget.node = document.createElement('div');
            widget.root.appendChild(widget.node);
            widget.api = window.grecaptcha;
            var config = {
                sitekey: widget.siteKey,
                size: GoogleReCaptcha.size,
                callback: function(token) {
                    if (!widget.active) return;
                    widget.attempt++;
                    widget.callback.call(GoogleReCaptcha, token);
                },
                'expired-callback': function() {
                    if (widget.active && widget.expiredCallback) widget.expiredCallback.call(GoogleReCaptcha);
                },
                'error-callback': function() { validationError(widget, widget.attempt); }
            };
            // The render target is a child. Keep layout and focus settings from its parent.
            var badge = widget.root.getAttribute('data-badge');
            var tabindex = widget.root.getAttribute('data-tabindex');
            if (badge) config.badge = badge;
            if (/^-?[0-9]+$/.test(tabindex)) config.tabindex = Number(tabindex);
            widget.widgetId = widget.api.render(widget.node, config);
        } catch (error) {
            fail(widget, 'Google reCAPTCHA could not render in this container.');
            return;
        }
        updateLoaded();
        if (widget.debug) console.log('Google reCAPTCHA widget ready.');
    }

    function load(widget, host) {
        // The SDK exposes one page-wide API. Reuse the in-flight script and
        // wait for its named callback, not the earlier script load event.
        if (loading) {
            if (loading.host !== host) fail(widget, 'A different reCAPTCHA host is already loading.');
            return;
        }
        if (window.grecaptcha && typeof window.grecaptcha.render === 'function') {
            render(widget);
            return;
        }

        var script = document.createElement('script');
        var name;
        do {
            name = 'GoogleReCaptchaOnloadCallback' + (++sequence);
        } while (name in window);
        loading = { script: script, host: host };

        function finish(ok) {
            if (!loading || loading.script !== script) return;
            loading = null;
            window.clearTimeout(timeout);
            delete window[name];
            script.onerror = null;
            if (!ok && script.parentNode) script.parentNode.removeChild(script);
            // Detach all failed widgets before a handler can synchronously retry.
            var waiting = widgets.filter(function(item) { return item.widgetId === null; });
            var callbacks = [];
            if (!ok) {
                waiting.forEach(function(item) {
                    callbacks.push(item.errorCallback);
                    release(item);
                });
            }
            // A user callback may throw. Finish notifying every other form first.
            var errors = [];
            waiting.forEach(function(item, index) {
                try {
                    if (ok) render(item);
                    else report(callbacks[index], -1, 'Google reCAPTCHA could not load. Call init again to retry.');
                } catch (error) {
                    errors.push(error);
                }
            });
            if (errors.length) throw errors[0];
        }

        window[name] = function() {
            finish(!!window.grecaptcha && typeof window.grecaptcha.render === 'function');
        };
        script.onerror = function() { finish(false); };
        var timeout = window.setTimeout(script.onerror, 30000);
        try {
            script.src = 'https://' + host + '/recaptcha/api.js?onload=' + name + '&render=explicit';
            script.async = true;
            script.defer = true;
            (document.head || document.body).appendChild(script);
        } catch (error) {
            finish(false);
        }
    }

    GoogleReCaptcha.init = function(options) {
        if (!options || typeof options.siteKey !== 'string' || !options.siteKey ||
            typeof options.callback !== 'function') {
            console.error('GoogleReCaptcha.init requires a siteKey and a callback.');
            return;
        }
        var id = typeof options.id === 'string' ? options.id : '';
        var root = id ? document.getElementById(id) : document.querySelector('.g-recaptcha');
        if (!root) {
            report(options.errorCallback, -1, 'Google reCAPTCHA container not found.');
            return;
        }
        // Remember the actual ID even for automatic selection across DOM replacements.
        var rootId = id || root.id;
        widgets.slice().forEach(function(previous) {
            if (previous.root === root || (rootId && previous.id === rootId) || (!id && previous.automatic)) {
                destroy(previous);
            }
        });

        var widget = {
            active: true,
            destroyed: false,
            attempt: 0,
            failed: false,
            id: rootId,
            automatic: !id,
            root: root,
            siteKey: options.siteKey,
            debug: options.debug === true,
            callback: options.callback,
            expiredCallback: typeof options.expiredCallback === 'function' ? options.expiredCallback : null,
            errorCallback: options.errorCallback,
            widgetId: null
        };
        widgets.push(widget);
        updateLoaded();
        load(widget, typeof options.host === 'string' && options.host ? options.host : 'www.google.com');
        return {
            validate: function(event) { validate(widget, event); },
            destroy: function() { destroy(widget); }
        };
    };

    // Keep the original static click handler for single-form pages.
    GoogleReCaptcha.validate = function(event) { validate(latest(), event); };
    GoogleReCaptcha.destroy = function() { destroy(latest()); };
}.call(this));
