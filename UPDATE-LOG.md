# Bayyin — Play par daalne ke baad ke updates

Ye list un tamam tabdeeliyon ki hai jo **Play Console par app daalne ke baad** hui. Sab
kuch live website par hai aur Play wali app wahi site kholti hai — is liye testers ko har
tabdeeli **bina naya AAB** mili.

Do jagah istemal karein:

1. **Production access ke form me** — neeche English block copy-paste karein.
2. **Release notes** me — chhota text neeche hai.

---

## 1. Tilawat ka check

- **Harakat** ab ghalti nahi: sirf vowel ka farq ho to lafz "qareeb" dikhta hai, uske
  saath mushaf ka sahi lafz aur uske harakat — laal ghalti nahi.
- **Hamza aur madd ka farq**: `مَآبًا` aur `مِئَابًا` ab ek lafz nahi. Hamza ki seat
  (ئ ؤ ء) aur madd (آ) alag pehchane jate hain, is liye ghalat seat wala lafz "sahi"
  nahi guzarta.
- **Tez checking**: fast mode sach me greedy (1 beam), prompt 300 characters tak, aur
  har check ka waqt (decode, model load, total) error report me — tester ke "late"
  ki wajah naap kar pata chali.
- **Mobile data par poochh**: model cellular/slow network par khud download nahi hota;
  ek dafa poochha jata hai. Wi-Fi par pehle se tayyar rehta hai.
- **Model alag thread me**: check ke doran app freeze nahi hoti (Web Worker).
- **Model apna**: Tiny model app ke andar bundle hai, Base hamare apne domain se; koi
  Hugging Face ki zaroorat nahi.
- **Naam apna**: check ke baad sirf "Model tayyar hai — Bayyin" likha aata hai, kisi
  bahar wali library ka naam nahi.

## 2. Mushaf

- Safha apne frame me **fit** hota hai (chhote phone par bhi), reload par **usi safhe**
  par rehta hai, khali safha ya frame se bahar lafz nahi.
- **Chhape hue safhe jaisa look**: bahar **hara** jaali frame, andar **neela** line, aur
  har line ke neeche halki lakeer.
- Safhe ke andar **bar**: 🔍 Talash, 🎙 Qari aur safha number — safha chhota nahi hota.
- **Talash**: surah + ayat, safha number, juz, Madani/IndoPak, ya Arabic lafz se.
- **Qari safhe ke saath chalta hai**: jo ayat parhi ja rahi hai us par rang aata hai aur
  safha khud agla hota hai. Alafasy par lafz-ba-lafz rang, baqi par pura ayat.
- **IndoPak**: "پارہ" aur basmala ki ginti theek (Fahm ul Quran wale farq ke mutabiq).

## 3. Qari

- Ab **11 qari**: Alafasy, As-Sudais, Ash-Shuraim, Maher Al-Muaiqly, **Yasser Ad-Dussary**,
  Ahmed Al-Ajamy, Saad Al-Ghamdi, Abu Bakr Ash-Shatri, Husary, Abdul Basit, Minshawy
  (sab EveryAyah.com se, stream — app me audio file nahi).
- Kitna sunna hai: **yeh safha / poori surah / chuni hui ayat**.
- Har ayat **kitni dafa**: 1, 2, 3 ya 5.
- Lock screen se play/pause/next/previous.

## 4. Namaz, qibla, azaan, yaad dehani

- **Location**: pehle tez fix, phir GPS; mana kar de to **shehron ki list** se chun lein.
- **Qibla compass**: sooi ab transform se chalti hai (halki smoothing) — pehle jaisi lag
  nahi.
- **Azaan**: jo recording chuni hai wahi bajti hai, sirf wahi (pehle dono ek jaisi lagti
  thin).
- **Notifications**: asli wajah ye thi ke push Worker deploy hi nahi ho raha tha (syntax
  error) — theek hua. Ab **har minute** ka cron, azaan ka 15 minute window, roz ki yaad
  dehani ka 3 ghante window, Roz ki Naiki 08:00–12:00, aur ek kharab subscription baqi
  sab ko nahi rokta.
- **Halat dekhne ki jagah**: Worker ka `/status` aur Settings me "aakhri cron" wali line.

## 5. Offline aur navigation

- App **bina internet** khulti hai (cache se) — pehli dafa online kholni padti hai.
- **Pull-to-refresh** usi safhe par rehta hai, pehle safhe par nahi jaata.
- **Back button** asli history follow karta hai (Roz ki Naiki ka back bhi chalta hai).

## 6. Premium aur qeemat

- Card par **wahi qeemat** jo Google Play batata hai, user ki apni currency me — koi
  conversion nahi.
- **Kata hua "regular" price hata diya**: ₹299 kabhi charge nahi hua tha, aur jhooti kata
  hui qeemat Play ki policy ke khilaaf hai.
- Har launch par **restore**; cancel/refund Play ki list se khud band.
- **Gift codes** ab server se sign hote hain (`GIFT_KEY` Worker par) — app ki file parh kar
  code banana mumkin nahi.

## 7. Privacy aur Play compliance

- **Privacy policy** nayi: push notifications (kya server par rehta hai, kahan, kaise
  delete hota hai), qari ki awaaz, font aur speech library — sab naam le kar likha.
- **Data safety** ke jawab Play Console me theek kiye (pehle "koi data nahi" likha tha,
  jo push ke baad sach nahi tha).
- **Roz ki Naiki ka takhreej** Shamela se jaanch kar theek kiya (5 sunnah aur 1 hadith ka
  number).

---

## Play Console ke form me (English, copy-paste)

```
Since the Closed testing build went up, the following was changed. All of it is live on
the web app the Play build opens, so testers saw each change without a new install:

1. Recitation checking
- Short vowels (harakat) no longer count as mistakes: a vowel-only difference is shown as
  "close" with the correct word and its vowels.
- A hamza seat or a madd is told apart from a plain alif (مَآبًا vs مِئَابًا), so a
  different word is no longer marked correct.
- Faster checks: greedy decoding in fast mode, a shorter prompt, the model preloaded on
  Wi-Fi and asked about on mobile data, and per-check timings in the error report.
- The speech model runs in a Web Worker, so the app no longer freezes while checking.
- The model is bundled with the app and loads from our own domain: no account, no
  Hugging Face, and it works offline.

2. Mushaf
- The page fits its frame on small screens, keeps the reading place on reload, and never
  shows a blank page or a word outside the frame.
- Printed-page look: green outer frame, blue inner line, a rule under every line.
- A bar inside the page (search, qari, page number) that does not shrink the page.
- Search by surah/aya, page, juz or an Arabic word.
- The qari follows the page: the aya being recited is highlighted and the page turns by
  itself; IndoPak pages count the juz correctly.

3. Qari
- Eleven reciters, including As-Sudais, Ash-Shuraim, Al-Muaiqly, Yasser Ad-Dussary,
  Al-Ajamy, Al-Ghamdi and Ash-Shatri (all streamed from EveryAyah).
- Choose how much to hear (this page, the whole surah, a chosen aya) and how many times
  each aya repeats (1, 2, 3, 5).

4. Namaz, qibla, azaan and reminders
- Location: a quick fix first, then GPS; a searchable city list when location is refused.
- The compass needle is moved by transform with light smoothing (no lag).
- The azaan plays only the recording the person picked.
- Notifications were late because our push Worker was not deploying; fixed. Now an
  every-minute schedule, a shorter azaan window, a wider daily window, and one bad
  subscription can no longer stop the rest.

5. Offline and navigation
- The app opens from its cache with no internet.
- Pull-to-refresh stays on the page being read; the back button follows real history.

6. Premium and prices
- The card shows exactly the price Google Play quotes, in the user's own currency.
- A crossed-out "regular" price was removed: it was never charged.
- Premium restore runs on every launch; cancel and refund follow the Play list.
- Gift codes are now signed and checked by our own server, not by a key in the app.

7. Privacy and Play compliance
- Privacy policy rewritten: optional push notifications (what is stored, where, how to
  delete it), reciter audio, fonts and the speech library are all named.
- The Data safety answers were corrected to match this.
```

## Release notes (500 characters tak)

```
Tilawat check: harakat aur hamza/madd ka farq, tez checking, model app ke andar.
Mushaf: safha frame me fit, Talash aur Qari ka bar, qari ke sath safha khud badalta hai.
11 qari (As-Sudais, Shuraim, Muaiqly, Ad-Dussary aur baqi), azaan aur yaad dehani waqt
par, bina internet opening, back button theek.
```

---

## Agar Google ne kaha "testers ne app zyada use nahi ki"

Ye mauqa Play ka nahi, **testing ka** hota hai. Google ginti karta hai ke testers ne app
kholi, istemal ki, aur 14 din tak opted-in rahe. Aage barhne ka rasta:

1. **Wahi 12 testers rakhein** (naye nahi) — opt-out karne se 14 din dobara shuru ho jate
   hain, is liye kisi ko opt-out na karne dein.
2. **Har tester se hafte me kam az kam 3–4 dafa** app kholwa dein — tilawat check, mushaf,
   Roz ki Naiki. Sirf install karke chhor dena ginti me poora nahi hota.
3. **Feedback form** (`TESTER-FEEDBACK-FORM.md`) har tester se bharein — us ke jawab
   production form ke "what did testers find" me jate hain.
4. **14 din poore hone ke baad** dobara apply karein, aur form me **`UPDATE-LOG.md`** ka
   English block paste karein — us me har tabdeeli likhi hai jo test ke doran hui.
5. Form ke jawab **testers ki asli baat** se bharein; apne mann se tareef na likhein —
   reviewer wahi dekh raha hota hai.
