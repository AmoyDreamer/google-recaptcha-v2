const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');

const entry = require.resolve(process.env.RECAPTCHA_ENTRY || '..');

function element(tag) {
    return {
        tag, children: [], attributes: {},
        appendChild(child) {
            child.parentNode = this;
            this.children.push(child);
        },
        removeChild(child) {
            assert.equal(child.parentNode, this);
            child.parentNode = null;
            this.children.splice(this.children.indexOf(child), 1);
        },
        setAttribute(key, value) { this.attributes[key] = String(value); },
        getAttribute(key) { return this.attributes[key] ?? null; }
    };
}

// Run the built file. The test double only records scripts and widget calls.
function setup() {
    const targets = { a: element('div'), b: element('div') };
    const body = element('body');
    const document = {
        body,
        createElement: element,
        getElementById: id => targets[id] || null,
        querySelector: selector => selector === '.g-recaptcha' ? targets.a : null
    };
    const widgets = [];
    const calls = [];
    const api = {
        render(node, config) {
            const id = widgets.length;
            widgets.push({ node, config });
            return id; // zero is a valid widget ID
        },
        reset(id) { calls.push(['reset', id]); },
        execute(id) { calls.push(['execute', id]); }
    };
    const win = { document, console, setTimeout, clearTimeout };
    win.window = win;
    runInNewContext(readFileSync(entry, 'utf8'), win);
    const scripts = body.children;
    function onload(script = scripts[0]) {
        const name = new URL(script.src).searchParams.get('onload');
        return name ? win[name] : script.onload;
    }
    function ready() {
        win.grecaptcha = api;
        onload()();
    }
    return { sdk: win.GoogleReCaptcha, scripts, widgets, calls, api, win, targets, onload, ready };
}

function options(id, events = []) {
    return {
        id, siteKey: 'site-' + id,
        callback: token => events.push([id, 'token', token]),
        expiredCallback: () => events.push([id, 'expired']),
        errorCallback: err => events.push([id, 'error', err.code])
    };
}

function preventsSubmit(handle) {
    const event = new Event('submit', { cancelable: true });
    handle.validate(event);
    return event.defaultPrevented;
}

test('CommonJS import works without a DOM and retains the alias and wrapper', () => {
    const sdk = require(entry);
    assert.equal(sdk.GoogleReCaptcha, sdk);
    assert.equal(sdk('example').GoogleReCaptchaWrapped, 'example');
    assert.equal(typeof sdk.init, 'function');
    assert.equal(typeof sdk.validate, 'function');
});

test('the legacy browser example uses the first .g-recaptcha and static onclick', () => {
    const { sdk, ready, widgets, calls } = setup();
    const events = [];
    sdk.init(options(undefined, events));
    let prevented = false;
    const button = { onclick: sdk.validate };
    button.onclick({ preventDefault() { prevented = true; } });
    assert.equal(prevented, true);
    assert.deepEqual(events.pop(), [undefined, 'error', -1]);
    ready();
    assert.equal(sdk.loaded, true);
    button.onclick({ preventDefault() {} });
    assert.deepEqual(calls, [['reset', 0], ['execute', 0]]);
    assert.equal(widgets[0].config.size, 'invisible');
    widgets[0].config.callback('dummy');
    assert.deepEqual(events, [[undefined, 'token', 'dummy']]);
});

test('an earlier callback cannot deliver its token to a later form', () => {
    const { sdk, ready, widgets } = setup();
    const events = [];
    sdk.init(options('a', events));
    ready();
    sdk.init(options('b', events));
    widgets[0].config.callback('first');
    assert.deepEqual(events, [['a', 'token', 'first']]);
});

test('two simultaneous inits share one script and route every event by widget', () => {
    const { sdk, ready, widgets, calls, scripts } = setup();
    const events = [];
    const a = sdk.init(options('a', events));
    const b = sdk.init(options('b', events));
    assert.equal(scripts.length, 1);
    ready();
    assert.deepEqual(widgets.map(w => w.config.sitekey), ['site-a', 'site-b']);
    b.validate();
    a.validate();
    assert.deepEqual(calls, [['reset', 1], ['execute', 1], ['reset', 0], ['execute', 0]]);
    for (const type of ['callback', 'expired-callback', 'error-callback']) {
        widgets[1].config[type]('second');
        widgets[0].config[type]('first');
    }
    assert.deepEqual(events, [
        ['b', 'token', 'second'], ['a', 'token', 'first'],
        ['b', 'expired'], ['a', 'expired'],
        ['b', 'error', 10001], ['a', 'error', 10001]
    ]);
});

test('destroy while loading, repeated init and re-render do not revive old handles', () => {
    const { sdk, ready, widgets, targets, calls, scripts } = setup();
    const events = [];
    const stale = sdk.init(options('a', events));
    sdk.init(options('a', events));
    const b = sdk.init(options('b', events));
    b.destroy();
    ready();
    assert.equal(widgets.length, 1);
    assert.equal(targets.a.children.length, 1);
    const next = sdk.init(options('a', events));
    assert.equal(scripts.length, 1);
    assert.equal(widgets.length, 2);
    assert.equal(targets.a.children.length, 1);
    const count = calls.length;
    assert.equal(preventsSubmit(stale), false);
    stale.destroy();
    assert.equal(calls.length, count);
    const old = widgets[0].config;
    old.callback('stale');
    old['expired-callback']();
    old['error-callback']();
    widgets[1].config.callback('ok');
    next.destroy();
    next.destroy();
    widgets[1].config.callback('late');
    assert.deepEqual(events, [['a', 'token', 'ok']]);
    assert.equal(targets.a.children.length, 0);
    assert.equal(sdk.loaded, false);
});

test('the same id on a replacement element retires the old widget', () => {
    const { sdk, ready, targets, widgets } = setup();
    const events = [];
    sdk.init(options('a', events));
    ready();
    targets.a = element('div');
    sdk.init(options('a', events));
    widgets[0].config.callback('old');
    widgets[1].config.callback('new');
    assert.deepEqual(events, [['a', 'token', 'new']]);
});

test('absent targets report the error without adding scripts or invalidating other forms', () => {
    const { sdk, scripts, targets, calls, ready } = setup();
    const events = [];
    delete targets.a;
    sdk.init(options(undefined, events));
    assert.equal(scripts.length, 0);
    sdk.init(options('b'));
    ready();
    sdk.init(options('missing', events));
    sdk.validate();
    assert.deepEqual(events, [[undefined, 'error', -1], ['missing', 'error', -1]]);
    assert.deepEqual(calls, [['reset', 0], ['execute', 0]]);
});

test('script failure releases waiting forms and supports retry with a fresh callback', () => {
    const { sdk, scripts, ready, onload, widgets, calls } = setup();
    const events = [];
    const a = sdk.init(options('a', events));
    const b = sdk.init(options('b', events));
    const lateLoad = onload();
    scripts[0].onerror();
    assert.equal(preventsSubmit(a), true);
    assert.equal(preventsSubmit(b), true);
    a.destroy();
    assert.equal(preventsSubmit(a), false);
    assert.equal(preventsSubmit(b), true);
    assert.deepEqual(calls, []);
    assert.deepEqual(events, [['a', 'error', -1], ['b', 'error', -1]]);
    assert.equal(scripts.length, 0);
    sdk.init(options('b', events));
    lateLoad();
    assert.equal(widgets.length, 0);
    ready();
    assert.deepEqual(widgets.map(w => w.config.sitekey), ['site-b']);
    assert.equal(preventsSubmit(b), true);
    assert.deepEqual(calls, []);
    b.destroy();
    assert.equal(preventsSubmit(b), false);
    assert.equal(sdk.loaded, true);
});

test('a host conflict blocks only the failed form and leaves static validation usable', () => {
    const { sdk, ready, calls } = setup();
    const events = [];
    sdk.init(options('a'));
    const b = sdk.init({ ...options('b', events), host: 'www.recaptcha.net' });
    ready();
    assert.equal(preventsSubmit(b), true);
    assert.deepEqual(events, [['b', 'error', -1]]);
    assert.equal(sdk.loaded, true);
    sdk.validate();
    assert.deepEqual(calls, [['reset', 0], ['execute', 0]]);
});

test('a preloaded provider is reused and validation failures reach only the caller', async () => {
    const { sdk, win, api, scripts, calls } = setup();
    const events = [];
    win.grecaptcha = api;
    const a = sdk.init(options('a', events));
    sdk.init(options('b', events));
    assert.equal(scripts.length, 0);
    api.execute = () => Promise.reject(new Error('offline'));
    a.validate();
    await Promise.resolve();
    api.execute = () => { throw new Error('offline'); };
    a.validate();
    assert.deepEqual(events, [['a', 'error', 10001], ['a', 'error', 10001]]);
    assert.deepEqual(calls, [['reset', 0], ['reset', 0]]);
});

test('a render failure leaves the other pending widget usable', () => {
    const { sdk, api, ready, targets, widgets, calls } = setup();
    const events = [];
    const render = api.render;
    api.render = (node, config) => {
        if (config.sitekey === 'site-a') throw new Error('test failure');
        return render(node, config);
    };
    const a = sdk.init(options('a', events));
    const b = sdk.init(options('b', events));
    ready();
    assert.equal(preventsSubmit(a), true);
    assert.deepEqual(events, [['a', 'error', -1]]);
    assert.equal(targets.a.children.length, 0);
    assert.equal(widgets.length, 1);
    b.validate();
    assert.deepEqual(calls, [['reset', 0], ['execute', 0]]);
});

test('a preloaded provider that throws during render blocks submission until destroy', () => {
    const { sdk, win, api, targets, calls } = setup();
    const events = [];
    win.grecaptcha = api;
    let callbacks;
    api.render = (node, config) => {
        callbacks = config;
        throw new Error('test failure');
    };
    const form = sdk.init(options('a', events));
    assert.equal(preventsSubmit(form), true);
    callbacks.callback('late');
    callbacks['expired-callback']();
    callbacks['error-callback']();
    form.destroy();
    assert.equal(preventsSubmit(form), false);
    assert.deepEqual(events, [['a', 'error', -1]]);
    assert.deepEqual(calls, []);
    assert.equal(targets.a.children.length, 0);
});

test('a failing application callback cannot interrupt notifications to other forms', () => {
    const { sdk, scripts, widgets, ready } = setup();
    const events = [];
    sdk.init({ ...options('a'), errorCallback() { throw new Error('application failure'); } });
    sdk.init(options('b', events));
    assert.throws(() => scripts[0].onerror(), /application failure/);
    assert.deepEqual(events, [['b', 'error', -1]]);
    sdk.init(options('a'));
    ready();
    assert.deepEqual(widgets.map(w => w.config.sitekey), ['site-a']);
});

test('the provider timeout is bounded and retry leaves existing globals intact', () => {
    const { sdk, scripts, win, onload, ready } = setup();
    const events = [];
    const existing = () => {};
    win.GoogleReCaptchaOnloadCallback1 = existing;
    let fire;
    win.setTimeout = (fn, ms) => {
        assert.equal(ms, 30000);
        fire = fn;
        return 123;
    };
    win.clearTimeout = timer => assert.equal(timer, 123);
    const a = sdk.init({ ...options('a', events), host: 'www.recaptcha.net' });
    assert.equal(new URL(scripts[0].src).host, 'www.recaptcha.net');
    assert.notEqual(onload(), existing);
    fire();
    assert.equal(preventsSubmit(a), true);
    assert.equal(scripts.length, 0);
    assert.deepEqual(events, [['a', 'error', -1]]);
    sdk.init(options('a'));
    ready();
    assert.equal(win.GoogleReCaptchaOnloadCallback1, existing);
    assert.equal(sdk.loaded, true);
});

test('a CommonJS consumer can attach the static onclick and destroy the last widget', t => {
    const { win, ready, calls, widgets } = setup();
    global.window = win;
    global.document = win.document;
    t.after(() => {
        delete global.window;
        delete global.document;
    });
    const sdk = require(entry);
    const events = [];
    sdk.init(options(undefined, events));
    ready();
    const button = { onclick: sdk.validate };
    button.onclick({ preventDefault() {} });
    widgets[0].config.callback('example');
    assert.deepEqual(events, [[undefined, 'token', 'example']]);
    assert.deepEqual(calls, [['reset', 0], ['execute', 0]]);
    sdk.destroy();
    assert.equal(sdk.loaded, false);
});

test('failed script insertion does not block a later retry', () => {
    const { sdk, win, ready } = setup();
    const events = [];
    const body = win.document.body;
    const append = body.appendChild;
    body.appendChild = () => { throw new Error('blocked'); };
    const a = sdk.init(options('a', events));
    assert.equal(preventsSubmit(a), true);
    assert.deepEqual(events, [['a', 'error', -1]]);
    body.appendChild = append;
    sdk.init(options('b'));
    ready();
    assert.equal(sdk.loaded, true);
});

for (const [from, to] of [[undefined, 'a'], ['a', undefined]]) {
    test('replacing the same ID retires the old handle from ' + (from ? 'explicit' : 'automatic') + ' selection', () => {
        const { sdk, ready, targets, widgets, calls } = setup();
        const events = [];
        targets.a.id = 'a';
        const old = sdk.init(options(from, events));
        const other = sdk.init(options('b', events));
        ready();
        targets.a = element('div');
        targets.a.id = 'a';
        const current = sdk.init(options(to, events));
        old.validate();
        other.validate();
        current.validate();
        widgets[0].config.callback('stale');
        widgets[1].config.callback('other');
        widgets[2].config.callback('current');
        assert.deepEqual(calls.filter(call => call[0] === 'execute'), [['execute', 1], ['execute', 2]]);
        assert.deepEqual(events, [['b', 'token', 'other'], [to, 'token', 'current']]);
    });
}

test('a replacement during loading takes over the ID before render', () => {
    const { sdk, targets, ready, widgets } = setup();
    targets.a.id = 'a';
    sdk.init(options(undefined));
    targets.a = element('div');
    targets.a.id = 'a';
    sdk.init(options('a'));
    ready();
    assert.deepEqual(widgets.map(w => w.config.sitekey), ['site-a']);
});

test('automatic selection still replaces the previous default even if its ID changes', () => {
    const { sdk, ready, targets, widgets } = setup();
    const events = [];
    targets.a.id = 'first';
    sdk.init(options(undefined, events));
    ready();
    targets.a = element('div');
    targets.a.id = 'next';
    sdk.init(options(undefined, events));
    widgets[0].config.callback('stale');
    widgets[1].config.callback('current');
    assert.deepEqual(events, [[undefined, 'token', 'current']]);
});

test('a destroyed handle leaves the event alone, a loading handle prevents submission', () => {
    const { sdk, ready } = setup();
    const form = sdk.init(options('a'));
    assert.equal(preventsSubmit(form), true);
    ready();
    form.destroy();
    assert.equal(preventsSubmit(form), false);
});

test('a stale execute rejection cannot fail the next attempt or a delivered token', async () => {
    const { sdk, ready, widgets, api } = setup();
    const events = [];
    const form = sdk.init(options('a', events));
    ready();
    const rejects = [];
    api.execute = () => new Promise((_, reject) => rejects.push(reject));
    form.validate();
    form.validate();
    rejects[0](new Error('first attempt'));
    await Promise.resolve();
    assert.deepEqual(events, []);
    widgets[0].config.callback('current');
    rejects[1](new Error('already delivered'));
    await Promise.resolve();
    assert.deepEqual(events, [['a', 'token', 'current']]);
});

for (const first of ['callback', 'rejection']) {
    test('reports a validation error once with ' + first + ' first and allows retry', async () => {
        const { sdk, ready, widgets, api } = setup();
        const events = [];
        const form = sdk.init(options('a', events));
        ready();
        api.execute = () => Promise.reject(new Error('offline'));
        form.validate();
        if (first === 'rejection') await Promise.resolve();
        widgets[0].config['error-callback']();
        await Promise.resolve();
        api.execute = () => {};
        form.validate();
        widgets[0].config.callback('retried');
        assert.deepEqual(events, [['a', 'error', 10001], ['a', 'token', 'retried']]);
    });
}

for (const id of [undefined, 'a']) {
    test('preserves layout without overriding options in ' + (id ? 'explicit' : 'automatic') + ' selection', () => {
        const { sdk, ready, targets, widgets } = setup();
        const root = targets.a;
        root.setAttribute('data-badge', 'inline');
        root.setAttribute('data-tabindex', '4');
        root.setAttribute('data-sitekey', 'ignored');
        root.setAttribute('data-callback', 'ignored');
        sdk.init(options(id));
        ready();
        const config = widgets[0].config;
        assert.equal(config.badge, 'inline');
        assert.equal(config.tabindex, 4);
        assert.equal(config.sitekey, 'site-' + id);
        assert.equal(typeof config.callback, 'function');
    });
}

test('the explicit form callbacks keep the public SDK as their receiver', () => {
    const { sdk, ready, widgets } = setup();
    const receivers = [];
    function record() { receivers.push(this); }
    sdk.init({ id: 'a', siteKey: 'key', callback: record, expiredCallback: record, errorCallback: record });
    ready();
    const config = widgets[0].config;
    config.callback('token');
    config['expired-callback']();
    config['error-callback']();
    assert.equal(receivers.length, 3);
    assert.ok(receivers.every(receiver => receiver === sdk));
});
