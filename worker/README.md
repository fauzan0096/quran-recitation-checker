# Bayyin push Worker (roz ki notification, app band ho to bhi)

Ye ek chhota Cloudflare Worker hai jo:

1. App se **push subscription** leta hai (`POST /subscribe`),
2. **KV** me usay + desired hour + timezone save karta hai,
3. har ghante chal kar us waqt bhejta hai jab user ke mulk me us ka chuna hua ghanta ho.

Isi liye notification **app band hone par bhi** aati hai (browser khud page ko jagaa
nahi sakta — push server se aata hai).

## 1. Keys banayein

Repo ki `push-setup.html` file kholein (Run/preview me), **Generate keys** dabayein.
Do cheezein milengi:

- **Public key** — `push.js` ke `PUBLIC_KEY` me.
- **Private JWK** — sirf Worker me (`VAPID_PRIVATE`). Kisi ke sath share na karein, git me na daalein.

## 2. Worker deploy karein (phone se bhi ho jata hai)

**A. Account**
1. <https://dash.cloudflare.com/sign-up> par free account banayein (card nahi chahiye).
2. Login ke baad left menu → **Workers & Pages**.

**B. Worker banayein**
3. **Create** → **Workers** → **Start with Hello World!** (ya "Create Worker").
4. Naam: `bayyin-push` → **Deploy**.
5. **Edit code** kholein → andar ka saara code mita dein → `worker/push-worker.js` ka
   poora code paste karein → **Deploy**.

**C. KV (subscriptions yahan rehti hain)**
6. Left menu → **Storage & Databases → KV** → **Create a namespace** → naam `bayyin_subs`.
7. Wapas **Workers & Pages → bayyin-push → Settings → Bindings** → **Add binding** →
   **KV Namespace** → Variable name **`SUBS`** → namespace `bayyin_subs` → **Save**.

**D. VAPID keys — KV me daalna sab se aasan (recommended)**

> Kyun KV? GitHub se deploy hone par Cloudflare dashboard ke "runtime variables"
> `wrangler` overwrite kar deta hai (is liye `vapidPublic:false` aata hai). **KV
> deploy se nahi mit-ti**, aur Worker khud wahan se keys padh leta hai.

KV → `bayyin_subs` → **Add entry** (ya "Create entry") — teen dafa:

| Key | Value |
| --- | --- |
| `VAPID_PUBLIC` | public key (ek line) |
| `VAPID_PRIVATE` | poora private JSON `{"kty":"EC",…,"d":"…"}` |
| `VAPID_SUBJECT` | `mailto:aapka@email.com` |

- Entries **turant** live hoti hain, koi deploy nahi chahiye.
- Chahein to wahi teen **Settings → Runtime variables** me bhi daal dein — Worker
  pehle environment dekhta hai, phir KV. (Dono jagah ek hi set rakhein.)

**Check (GET par health JSON)**:

```json
{"ok":true,"service":"bayyin-push","kv":true,
 "vapidPublic":true,"vapidPrivate":"ok","vapidSubject":true}
```

`vapidPrivate` me `"ok"` aana chahiye. `"invalid-json"` = JSON toota hua,
`"invalid"` = `d` field nahi mila, `"missing"` = KV/variable me mila hi nahi.

**Check (GET par health JSON)**:

```json
{"ok":true,"service":"bayyin-push","kv":true,
 "vapidPublic":true,"vapidPrivate":"ok","vapidSubject":true}
```

`vapidPrivate` me `"ok"` aana chahiye. `"invalid-json"` = JSON toota hua,
`"invalid"` = `d` field nahi mila, `"missing"` = variable hi nahi laga.

**E. Cron (roz bhejne ke liye)**
10. **Settings → Triggers → Cron Triggers → Add Cron Trigger** → `* * * * *` → **Save**.
    (Har minute chalta hai — is liye azaan/namaz ki notification usi minute aati hai.
    pehle `*/10 * * * *` tha, jis se notification 7-8 minute late pahunchti thi.)

**F. Check**
11. Worker ka URL kholein (`https://bayyin-push.<aapka-subdomain>.workers.dev`) —
    browser me `{"ok":true,"service":"bayyin-push"}` dikhna chahiye.
12. Wahi URL `push.js` ke `ENDPOINT` me aur public key `PUBLIC_KEY` me daalein.

## 3. App me jodein

`push.js` ke top par:

```js
const ENDPOINT = 'https://bayyin-push.<aapka>.workers.dev';
const PUBLIC_KEY = '<public key>';
```

Phir app kholein → Settings → **Azaan** (ya **Roz yaad dehani**) on karein — push ki
ijazat aur subscription khud ho jati hai, aur azaan ka waqt bhi wahin se jata hai.

## 4. Test

- Button dabane ke baad Worker → KV me `sub:...` key dikhni chahiye.
- Agle ghante (aap ke chune hue waqt par) notification aani chahiye.
- Test karna ho to Worker ke Cron ko `* * * * *` kar dein aur hour match hone par
  turant aayegi; baad me wapas `0 * * * *`.

## Limits / sach

- **iOS**: web push sirf **iOS 16.4+** aur jab app **Home Screen par install** ho.
- Android/Chrome: theek chalta hai.
- Play (TWA) me bhi ye wahi Web Push hai.
- Subscription expire ho jaye to Worker `404/410` par usay khud delete kar deta hai;
  app dobara on karne par naya ban jata hai.


## Gift codes — `/gift` and `/gift/make`

A gift code is `BAYYIN-ddd-NNNN-CCCCCCCC`. The last eight characters are an
HMAC-SHA256 signature over `BAYYIN|ddd|NNNN`, made here with a secret the app
does **not** have. That is what stops anyone who reads the app's files from
minting a code: a code can only be made and judged by this Worker.

Two values are needed (environment first, then KV, like the VAPID ones):

| Name | What it is | Where to get it |
| --- | --- | --- |
| `GIFT_KEY` | a long random secret (32+ characters) | make one: `openssl rand -hex 32` |
| `GIFT_OWNER` | the owner passphrase, typed in the app's gift tool | yours — never written in the repo |

Set them in **Cloudflare dashboard → the `bayyin-push` Worker → Settings →
Variables and Secrets** (add both as **Secret**, not plain text), or in KV:

```sh
npx wrangler secret put GIFT_KEY
npx wrangler secret put GIFT_OWNER
```

`GIFT_KEY` badalne se **purane codes band ho jate hain** (signature phir match
nahi karti) — is liye badalne ke baad naye codes bana kar baant dein.

### Endpoints

- `POST /gift` `{ code }` → `{ ok: true, days, lifetime }`, or
  `{ ok: false, error: 'format' | 'bad' | 'gift not configured' }`.
  `days: 0` means Premium for good.
- `POST /gift/make` `{ owner, days }` → `{ ok: true, code, days, lifetime }`, or
  `{ ok: false, error: 'owner' | 'gift not configured' }`.

Opening the Worker's root URL shows `giftKey` and `giftOwner` as `true`/`false`,
so a missing secret is visible without reading any logs.
