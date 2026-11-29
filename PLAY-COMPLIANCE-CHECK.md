# Bayyin — Play compliance check

Ye file **29 November 2026** ki poori jaanch ka nateeja hai: Play ki policies ke saamne app
kahan khari hai, kya ghalat tha, kya theek kar diya, aur aap ko Console me kya karna hai.
Yahan koi andaza nahi — jo file me mila wahi likha hai.

Har cheez `Quran Recitation Checker` repo ke code se dekhi gayi: `index.html` (CSP aur
permissions), `manifest.webmanifest`, `privacy.html`, `push.js`, `worker/push-worker.js`,
`wrangler.toml`, `gift.js`, `billing.js`, `premium.js`, `premium-strings.js`,
`STORE-LISTING.md`, `PLAYSTORE.md`, `PLAY-CONSOLE-STEPS.md`.

---

## 1. Sab se bada masla: Data safety galat thi (aur ab theek hai)

Purana jawab har jagah yahi tha: *"app koi data collect nahi karti"*. Ye `push.js` ke aane ke
baad **sach nahi raha**, kyunke `enable()` har baar Worker ko ye bhejta hai:

| Kya jata hai | Kahan se | Worker usay kya karta hai |
| --- | --- | --- |
| `subscription` (endpoint + `p256dh` + `auth`) | `push.js` | `sub:` key me mehfooz |
| `timezone` | `Intl` se | mehfooz |
| `prayers` (7 din ke auqaat) | `prayer.js` | mehfooz, azaan ke liye |
| `time` (reminder ka waqt) | user ki chahat | mehfooz |
| `body` (notification text) | app | mehfooz |

Yani ek server (Cloudflare Workers KV) par har push user ka record rehta hai. Play me is ka
naam **Data safety misrepresentation** hai — aur yahi wo cheez hai jis par app **suspend**
bhi ho sakti hai, sirf reject nahi. Is liye ye sab se pehle theek kiya.

**Ab theek:** `privacy.html`, `STORE-LISTING.md` (Data safety + privacy dono paragraphs) aur
`PLAYSTORE.md` — teeno me sach likha hai, aur `PLAY-CONSOLE-STEPS.md` §1.5 me Console ke
jawab line-by-line hain.

**Data safety me ye 4 jawab dein (Console me):**

1. Collect or share → **Yes**
2. **Location → Approximate location** · App functionality · optional · not shared · encrypted
3. **Device or other IDs** · App functionality · optional · not shared · encrypted
4. **App activity → Other actions** · App functionality · optional · not shared · encrypted
5. Encrypted in transit → **Yes**
6. Deletion → **Yes** (Settings → Namaz → Roz yaad dehani → off, ya email)
7. Optional → **Yes**

**Sach ye bhi:** GPS coordinates nahi jate — sirf auqaat ka waqt aur time zone. Isi liye
"precise location" nahi, "approximate location" chunna hai.

---

## 2. Privacy policy purani thi (aur ab theek hai)

`privacy.html` me push ka naam hi nahi tha, aur network ki list adhoori thi. Jo ab add kiya:

- Push ka poora hissa: kya jata hai, kyun, kahan rehta hai (Cloudflare KV), kitni muddat,
  aur **kaise delete hota hai** (toggle band, ya email).
- Network list mukammal: Hugging Face (model), hamara Cloudflare Worker (library), jsDelivr
  (fallback), Quran.com (IndoPak safhe), EveryAyah.com (qari ki awaaz), Tarteel CDN
  (Nastaliq font).
- "Jo hum collect nahi karte" ab theek: naam/email/account nahi, audio nahi, **GPS
  coordinates nahi**, analytics/ads nahi, kisi ko bechna nahi.
- English summary bhi wahi kehta hai, taake reviewer dono zubaan me ek hi baat parhe.
- Date **29 November 2026**.

---

## 3. Do cheezein jo Play ke khilaaf thin — dono theek ho gayin

### 3.1 Kata hua "regular price" — hata diya

Pehle Premium card par tha: *"Regular ₹299 — ab ₹99. Play Store yehi ₹99 leta hai."*
Magar Play Console me base plan ka price **₹99** hai; ₹299 kabhi charge hi nahi hua. Jhooti
kata hui qeemat India ke consumer law aur Play ki misrepresentation policy dono me sawal
banti hai.

**Ab:** `premium.js` se `REGULAR_PRICES`, `REGULAR_USD` aur `wasPrice()` nikal gaye,
`allPrices()` me `monthlyWas` nahi, `app.js` par card **sirf ek price** likhta hai (jo Play
charge karega), aur `premium.priceNote` teen zubanon se hata diya. `LAUNCH_OFFER.on` pehle se
`false` hai, is liye card par koi kata hua number aata hi nahi.

### 3.2 Gift code ki chabi — ab Worker par

Pehle `gift.js` me `CHECK_KEY = 'Q7m2-…'` likha tha aur file public thi: jo parhe wo apna
code bana kar be-paana Premium le sakta tha.

**Ab:**
- Code `BAYYIN-ddd-NNNN-CCCCCCCC` hai; aakhri **8 harf HMAC-SHA256** ke hain jo Worker
  `GIFT_KEY` se banata hai.
- Chabi app me **kahin nahi** — na `gift.js`, na koi aur file. Is liye app ki file parh kar
  code banaya nahi ja sakta.
- Code **Worker se check hota hai** (`POST /gift`); sirf tab Premium khulta hai jab signature
  sahi ho. Internet ek dafa chahiye (jo check hua, woh phone par reh jata hai).
- Owner passphrase (`GIFT_OWNER`) bhi Worker par hai; app usay sirf type karwa kar bhejta hai
  (`POST /gift/make`) aur phone par kuch nahi rakhta. Pehle wala phrase ka fingerprint
  (`OWNER_LEN/SUM/WEIGHTED`) bhi nikal gaya.
- Worker par ye do keys set karna baqi hain (`worker/README.md` me tareeqa):
  `GIFT_KEY` (lamba random secret) aur `GIFT_OWNER` (aap ka owner phrase).
  `https://bayyin-push.anbiyawarsatul.workers.dev` khol kar `giftKey` aur `giftOwner` dono
  `true` dikhne chahiye.
- Code banane ki jagah: app → Aur → **Bayyin Premium** → neeche "Gift code banayein" →
  owner phrase likhein → **30 din / 1 saal / Hamesha**. Ye tool us waqt bhi dikhta hai jab
  is phone par koi gift nahi hai, is liye pehla code bhi wahin se banta hai.

---

## 4. Jo theek hai (koi badlav nahi chahiye)

| Cheez | Halat |
| --- | --- |
| Account / login | Nahin — is liye "App access" par *All functionality available* sahi hai |
| Ads | Koi nahi — `Ads: No` sahi hai |
| AI-generated content | App content banati nahi (sirf suni baat ko text karti hai) — `No` sahi hai |
| Content rating | Education/Reference; koi violence, koi user content nahi |
| Target audience | 13+ — ads nahi, chat nahi |
| Payment | Sirf Play Billing (`billing.js`), koi doosra gateway nahi |
| Subscription disclosure | Price, auto-renew, cancel, `manage` link — sab app me maujood |
| Microphone | Sirf Record par; audio device par; upload nahi |
| Quran text | Tanzil, badla nahi jata; qari audio EveryAyah se (stream, bundle nahi) |
| Font | Amiri Quran (OFL) app ke saath; Nastaliq CDN se (licence `LICENSES.md` me) |
| Privacy policy URL | Live hai |
| Package / signing | `bayyin.app`, wahi keystore — badla nahi |
| TWA | Site update bina naye AAB ke jati hai |

---

## 5. Console me jo aap ko karna hai (aaj)

1. **App content → Data safety** → §1 ke 7 jawab → **Publish changes**.
2. **Privacy policy URL** wahi hai (badalne ki zaroorat nahi; page khud update ho gaya).
3. **Store listing** ka short description naya (77 characters) paste karein, aur full
   description ka PRIVACY hissa bhi.
4. **Monetize → Subscriptions** → `bayyin_premium` base plan ka price **₹99** hai na —
   dekh lein, aur purana introductory offer **Deactivate** ho to rehne dein.
5. **Production → Apply for production access** — jawab `PLAY-CONSOLE-STEPS.md` §7.9 se.

## 6. AAB me jo dekhna hai (PWABuilder)

- **Location permission** — package me `ACCESS_FINE_LOCATION` ho, warna TWA me location
  "denied" aati hai (aur auqaat/qibla nahi chalte).
- **Notification delegation** — PWABuilder me notification delegation on rakhein, warna push
  Chrome ke naam se dikhegi, app ke naam se nahi.
- **Target SDK** — API 35 ya 36.

---

## 7. Ek line ka khulasa

Data safety galat thi — **wo theek ho gayi**; privacy policy push aur qari ke bina adhoori thi —
**wo pooree ho gayi**; ab bacha hua do faisla hai: **kata hua price** hataana, aur
**gift code ki chabi** badalna. Dono product ke faisle hain, code ki ghalti nahi.
