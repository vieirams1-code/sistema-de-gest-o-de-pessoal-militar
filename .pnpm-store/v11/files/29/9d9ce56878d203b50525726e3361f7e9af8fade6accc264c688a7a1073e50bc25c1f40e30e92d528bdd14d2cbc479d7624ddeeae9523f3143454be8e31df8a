// The backend picks each script URL, but the script runs on the buyer's page, so only these hosts may load.
const ALLOWED_SCRIPT_HOSTS = {
    paypal: ["www.paypal.com", "www.sandbox.paypal.com"],
    stripe: ["js.stripe.com"],
    wix: ["tpa.wixapps.net"],
};
async function scriptUrlFor(provider, deps) {
    var _a, _b;
    const value = (_b = (_a = (await deps.getConfig())) === null || _a === void 0 ? void 0 : _a[provider]) === null || _b === void 0 ? void 0 : _b.script_url;
    let url;
    try {
        url = value ? new URL(value) : undefined;
    }
    catch (_c) {
        url = undefined;
    }
    if (!url ||
        url.protocol !== "https:" ||
        url.port !== "" ||
        url.username !== "" ||
        url.password !== "" ||
        !ALLOWED_SCRIPT_HOSTS[provider].includes(url.hostname)) {
        const name = { paypal: "PayPal", stripe: "Stripe", wix: "Wix" }[provider];
        throw new Error(`The payments config has no valid ${name} script URL`);
    }
    return url.href;
}
function browserGlobals() {
    return window;
}
const scriptLoads = new Map();
/**
 * Appends a script tag once per URL and resolves when it loads.
 * @internal
 */
export const loadScript = (src) => {
    let load = scriptLoads.get(src);
    if (!load) {
        load = new Promise((resolve, reject) => {
            const script = document.createElement("script");
            script.src = src;
            script.async = true;
            script.onload = () => resolve();
            script.onerror = () => {
                // Forget the failure so a later mount can retry.
                scriptLoads.delete(src);
                script.remove();
                reject(new Error(`Failed to load ${src}`));
            };
            document.head.appendChild(script);
        });
        scriptLoads.set(src, load);
    }
    return load;
};
async function loadGlobal(src, read, load) {
    if (!read()) {
        await load(src);
    }
    const value = read();
    if (!value) {
        throw new Error(`${src} loaded but didn't define its global`);
    }
    return value;
}
// Stripe asks for a single Stripe instance per key.
const stripeInstances = new Map();
// Stripe allows one Embedded Checkout at a time, so mounts run in order and replace the last.
let stripeQueue = Promise.resolve();
let activeStripeCheckout = null;
function mountStripe(element, scriptUrl, embedded, deps) {
    const mount = stripeQueue.then(async () => {
        var _a;
        const Stripe = await loadGlobal(scriptUrl, () => browserGlobals().Stripe, deps.loadScript);
        let stripe = stripeInstances.get(embedded.publishable_key);
        if (!stripe) {
            stripe = Stripe(embedded.publishable_key);
            stripeInstances.set(embedded.publishable_key, stripe);
        }
        // Try the pre-dahlia name first, since dahlia and later reject the ui_mode Base44 sessions use.
        // A newer Stripe.js that the app loaded itself is still tried rather than refused.
        const create = (_a = stripe.initEmbeddedCheckout) !== null && _a !== void 0 ? _a : stripe.createEmbeddedCheckoutPage;
        if (typeof create !== "function") {
            throw new Error("Stripe.js doesn't support Embedded Checkout");
        }
        activeStripeCheckout === null || activeStripeCheckout === void 0 ? void 0 : activeStripeCheckout.destroy();
        const checkout = await create.call(stripe, {
            fetchClientSecret: () => Promise.resolve(embedded.client_secret),
        });
        try {
            checkout.mount(element);
        }
        catch (error) {
            checkout.destroy();
            throw error;
        }
        let destroyed = false;
        const handle = {
            destroy() {
                if (destroyed)
                    return;
                destroyed = true;
                if (activeStripeCheckout === handle)
                    activeStripeCheckout = null;
                checkout.destroy();
            },
            // Stripe's own form has no single button to disable.
            setDisabled: () => undefined,
        };
        activeStripeCheckout = handle;
        return handle;
    });
    stripeQueue = mount.catch(() => undefined);
    return mount;
}
async function mountPayPal(element, scriptUrl, currency, embedded, 
// A created checkout's id, or what an on-click checkout calls inside the click to create one.
checkout, options, deps) {
    var _a;
    const paypal = await loadGlobal(scriptUrl, () => browserGlobals().paypal, deps.loadScript);
    if (typeof paypal.createInstance !== "function") {
        throw new Error("Another PayPal JS SDK version is already loaded on this page. Remove it to use mountCheckout().");
    }
    const subscription = embedded.intent === "subscription";
    const sdk = await paypal.createInstance({
        clientId: embedded.client_id,
        merchantId: embedded.merchant_id,
        // Sent only when set, since the backend returns null when no attribution ID is configured.
        ...(embedded.partner_attribution_id
            ? { partnerAttributionId: embedded.partner_attribution_id }
            : {}),
        components: [subscription ? "paypal-subscriptions" : "paypal-payments"],
        pageType: "checkout",
    });
    const methods = await sdk.findEligibleMethods({
        currencyCode: currency.toUpperCase(),
        ...(subscription ? { paymentFlow: "RECURRING_PAYMENT" } : {}),
    });
    if (!methods.isEligible("paypal")) {
        throw new Error("PayPal isn't available for this checkout");
    }
    const createSession = subscription
        ? (_a = sdk.createPayPalSubscriptionPaymentSession) !== null && _a !== void 0 ? _a : sdk.createPayPalSubscriptionSession
        : sdk.createPayPalOneTimePaymentSession;
    if (typeof createSession !== "function") {
        throw new Error("The loaded PayPal JS SDK can't create this checkout");
    }
    let destroyed = false;
    let completing = false;
    // Set once a payment goes through: another click would create and charge a second order.
    let paid = false;
    let starting = false;
    let checkoutId = typeof checkout === "string" ? checkout : undefined;
    // App callbacks run only while mounted, and their own errors never reach PayPal or onError.
    const notify = (callback) => {
        if (destroyed)
            return;
        try {
            callback();
        }
        catch (error) {
            console.error("[Base44 SDK] A mountCheckout() callback threw", error);
        }
    };
    const button = document.createElement("paypal-button");
    const session = createSession.call(sdk, {
        // Errors are reported here, not rethrown, so PayPal doesn't report them a second time.
        async onApprove() {
            completing = true;
            button.disabled = true;
            let result;
            try {
                if (!checkoutId)
                    throw new Error("PayPal approved a checkout that wasn't created");
                // Runs even after destroy(), so an approved payment is still captured.
                result = await deps.completeCheckout(checkoutId);
            }
            catch (error) {
                // Re-enabled only on failure, since a paid order can't be approved again.
                completing = false;
                button.disabled = false;
                notify(() => { var _a; return (_a = options.onError) === null || _a === void 0 ? void 0 : _a.call(options, error); });
                return;
            }
            completing = false;
            paid = true;
            notify(() => { var _a; return (_a = options.onComplete) === null || _a === void 0 ? void 0 : _a.call(options, result); });
        },
        onCancel() {
            notify(() => { var _a; return (_a = options.onCancel) === null || _a === void 0 ? void 0 : _a.call(options); });
        },
        onError(error) {
            notify(() => { var _a; return (_a = options.onError) === null || _a === void 0 ? void 0 : _a.call(options, error); });
        },
    });
    button.setAttribute("type", subscription ? "subscribe" : "pay");
    const onClick = () => {
        if (paid || completing || starting || button.disabled)
            return;
        starting = true;
        // Not awaited before start(), which must run inside the click to open PayPal's popup.
        const id = Promise.resolve()
            .then(typeof checkout === "string" ? () => checkout : checkout)
            .then((resolved) => {
            checkoutId = resolved;
            return subscription ? { subscriptionId: resolved } : { orderId: resolved };
        });
        const report = (error) => notify(() => { var _a; return (_a = options.onError) === null || _a === void 0 ? void 0 : _a.call(options, error); });
        try {
            Promise.resolve(session.start({ presentationMode: "auto" }, id))
                .catch(report)
                .finally(() => {
                starting = false;
            });
        }
        catch (error) {
            starting = false;
            report(error);
        }
    };
    button.addEventListener("click", onClick);
    element.appendChild(button);
    return {
        destroy() {
            var _a;
            if (destroyed)
                return;
            destroyed = true;
            button.removeEventListener("click", onClick);
            button.remove();
            (_a = session.destroy) === null || _a === void 0 ? void 0 : _a.call(session);
        },
        setDisabled(disabled) {
            // A payment being completed, or already made, keeps the button off whatever the app asks.
            if (!completing && !paid)
                button.disabled = disabled;
        },
    };
}
const WIX_TOKEN_URL = "https://www.wixapis.com/oauth2/token";
// Renewed this long before it expires, as the Payment Element does.
const WIX_TOKEN_MARGIN_MS = 60000;
// One visitor per client ID for the page, so remounts and other checkouts reuse its token.
const wixVisitors = new Map();
async function requestWixTokens(body) {
    const response = await fetch(WIX_TOKEN_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });
    if (!response.ok) {
        throw new Error(`The Wix ${body.grantType} token request failed with status ${response.status}`);
    }
    const data = (await response.json());
    return {
        accessToken: data.access_token,
        refreshToken: data.refresh_token,
        expiresAt: Date.now() + data.expires_in * 1000,
    };
}
async function renewWixTokens(clientId, tokens) {
    if (tokens) {
        try {
            return await requestWixTokens({ refresh_token: tokens.refreshToken, grantType: "refresh_token" });
        }
        catch (_a) {
            // The refresh token expired or was revoked, so a new visitor is minted.
        }
    }
    return requestWixTokens({ clientId, grantType: "anonymous" });
}
/** Gives the Payment Element an anonymous visitor's access token for the client. */
function wixVisitorAccessToken(clientId) {
    return async ({ renew = false } = {}) => {
        var _a, _b;
        const visitor = (_a = wixVisitors.get(clientId)) !== null && _a !== void 0 ? _a : {};
        wixVisitors.set(clientId, visitor);
        // Expired now, so other callers wait for the renewed token instead of getting this one.
        if (renew && visitor.tokens)
            visitor.tokens = { ...visitor.tokens, expiresAt: 0 };
        const { tokens } = visitor;
        if (tokens && tokens.expiresAt - WIX_TOKEN_MARGIN_MS > Date.now()) {
            return tokens.accessToken;
        }
        (_b = visitor.pending) !== null && _b !== void 0 ? _b : (visitor.pending = renewWixTokens(clientId, tokens)
            .then((renewed) => (visitor.tokens = renewed))
            .finally(() => (visitor.pending = undefined)));
        return (await visitor.pending).accessToken;
    };
}
// completeCheckout only reads the payment's status, since the element already charged, so asking again is safe.
const COMPLETE_RETRY_DELAYS_MS = [1000, 2000];
async function completePaidCheckout(complete) {
    for (const delay of COMPLETE_RETRY_DELAYS_MS) {
        try {
            return await complete();
        }
        catch (error) {
            const status = error === null || error === void 0 ? void 0 : error.status;
            // A 4xx is the backend's answer about this checkout, which asking again won't change.
            if (typeof status === "number" && status >= 400 && status < 500)
                throw error;
            await new Promise((resolve) => setTimeout(resolve, delay));
        }
    }
    return complete();
}
async function mountWix(element, scriptUrl, checkoutId, clientId, options, deps) {
    var _a;
    const wpe = await loadGlobal(scriptUrl, () => browserGlobals().wpe, deps.loadScript);
    const locale = (((_a = document.documentElement) === null || _a === void 0 ? void 0 : _a.lang) || navigator.language || "en").split("-")[0];
    const getAccessToken = wixVisitorAccessToken(clientId);
    const paymentElement = wpe({ getAccessToken, locale }).create("checkout", {
        intentId: checkoutId,
    });
    let destroyed = false;
    let ready = false;
    let paying = false;
    // Set once a payment succeeds or the element rejects one: either way it refuses another.
    let finished = false;
    const notify = (callback) => {
        if (destroyed)
            return;
        try {
            callback();
        }
        catch (error) {
            console.error("[Base44 SDK] A mountCheckout() callback threw", error);
        }
    };
    // Readiness is reported only once the app holds the mount, so a Pay button it enables can call pay().
    let held = false;
    let reported = false;
    const reportReady = () => {
        if (!held || ready === reported)
            return;
        reported = ready;
        notify(() => { var _a; return (_a = options.onReadyChange) === null || _a === void 0 ? void 0 : _a.call(options, ready); });
    };
    paymentElement.on("ready", () => {
        ready = true;
        reportReady();
    });
    // The element fires ready again once it recovers.
    paymentElement.on("loaderror", () => {
        ready = false;
        reportReady();
    });
    const box = document.createElement("div");
    element.appendChild(box);
    try {
        await paymentElement.mount(box);
    }
    catch (error) {
        box.remove();
        paymentElement.destroy();
        throw error;
    }
    // A task, not a microtask, so the app's await of mountCheckout() has resumed by then.
    setTimeout(() => {
        held = true;
        reportReady();
    });
    return {
        pay() {
            if (destroyed || !ready || paying || finished)
                return Promise.resolve();
            paying = true;
            // The executor runs now, so confirmPayment() is called inside the app's click, before any await.
            return new Promise((resolve) => resolve(paymentElement.confirmPayment()))
                .then(async ({ status }) => {
                if (status !== "succeeded") {
                    notify(() => { var _a; return (_a = options.onCancel) === null || _a === void 0 ? void 0 : _a.call(options); });
                    return;
                }
                finished = true;
                // Runs even after destroy(), so a paid order is still completed.
                const result = await completePaidCheckout(() => deps.completeCheckout(checkoutId));
                notify(() => { var _a; return (_a = options.onComplete) === null || _a === void 0 ? void 0 : _a.call(options, result); });
            })
                .catch((error) => {
                finished = true;
                notify(() => { var _a; return (_a = options.onError) === null || _a === void 0 ? void 0 : _a.call(options, error); });
            })
                .finally(() => {
                paying = false;
            });
        },
        destroy() {
            if (destroyed)
                return;
            destroyed = true;
            box.remove();
            paymentElement.destroy();
        },
        // The app owns the Pay button, so it disables its own.
        setDisabled: () => undefined,
    };
}
/** The new checkout's id, refused unless it is the checkout the button was drawn for. */
function onClickCheckoutId(spec, button) {
    return async () => {
        var _a;
        const checkout = await spec.createCheckout();
        const embedded = checkout === null || checkout === void 0 ? void 0 : checkout.embedded;
        if ((embedded === null || embedded === void 0 ? void 0 : embedded.provider) !== "paypal" ||
            embedded.intent !== spec.intent ||
            embedded.merchant_id !== button.merchant_id ||
            ((_a = checkout.currency) === null || _a === void 0 ? void 0 : _a.toLowerCase()) !== spec.currency.toLowerCase()) {
            throw new Error("createCheckout() returned a checkout that doesn't match the PayPal button. Check its provider, intent and currency.");
        }
        return checkout.checkout_id;
    };
}
/**
 * Fetches the payments config and loads the provider's script ahead of mountCheckout().
 * @internal
 */
export async function preloadCheckout(provider, deps) {
    if (typeof window === "undefined" || typeof document === "undefined")
        return;
    const read = () => ({ paypal: browserGlobals().paypal, stripe: browserGlobals().Stripe, wix: browserGlobals().wpe })[provider];
    try {
        if (!read()) {
            await deps.loadScript(await scriptUrlFor(provider, deps));
        }
    }
    catch (_a) {
        // A hint only: mountCheckout() fetches and loads again and reports the failure.
    }
}
/**
 * Mounts the embedded checkout that createCheckout() returned.
 * @internal
 */
export async function mountCheckout(element, checkout, options, deps) {
    if (typeof window === "undefined" || typeof document === "undefined") {
        throw new Error("mountCheckout() requires a browser environment");
    }
    if (!element) {
        throw new Error("mountCheckout() requires an element to render in");
    }
    if ("createCheckout" in checkout) {
        return mountPayPalOnClick(element, checkout, options, deps);
    }
    const embedded = checkout === null || checkout === void 0 ? void 0 : checkout.embedded;
    if (!embedded) {
        throw new Error("This checkout isn't embedded. Create it with presentation: 'embedded', or send the buyer to its redirect_url.");
    }
    switch (embedded.provider) {
        case "stripe":
            return mountStripe(element, await scriptUrlFor("stripe", deps), embedded, deps);
        case "paypal":
            return mountPayPal(element, await scriptUrlFor("paypal", deps), checkout.currency, embedded, checkout.checkout_id, options, deps);
        case "wix":
            if (!embedded.client_id) {
                throw new Error("This Base44 Payments checkout has no client ID to render with");
            }
            return mountWix(element, await scriptUrlFor("wix", deps), checkout.checkout_id, embedded.client_id, options, deps);
        default:
            throw new Error(`Embedded checkout isn't supported for provider ${embedded.provider}`);
    }
}
async function mountPayPalOnClick(element, spec, options, deps) {
    var _a, _b;
    if (spec.provider !== "paypal" || typeof spec.createCheckout !== "function") {
        throw new Error("Only PayPal can create its checkout on click");
    }
    const scriptUrl = await scriptUrlFor("paypal", deps);
    const button = (_b = (_a = (await deps.getConfig())) === null || _a === void 0 ? void 0 : _a.paypal) === null || _b === void 0 ? void 0 : _b.button;
    if (!(button === null || button === void 0 ? void 0 : button.client_id) || !button.merchant_id) {
        throw new Error("PayPal isn't ready to take payments in this app yet");
    }
    const embedded = { provider: "paypal", ...button, intent: spec.intent };
    return mountPayPal(element, scriptUrl, spec.currency, embedded, onClickCheckoutId(spec, button), options, deps);
}
