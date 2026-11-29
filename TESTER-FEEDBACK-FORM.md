# Bayyin — tester feedback form (Google Form)

Play ke **Apply for production access** me poochha jata hai: "what did your testers find?"
Us ka saboot ek jagah jama karna aasan hai — ek Google Form jo har tester bhare. Ye file
us form ka poora text hai: bas forms.google.com par naya form kholen aur neeche se
copy-paste karte jayen.

Form 7 sawal ka hai aur 3 minute me bharta hai. Har sawal ke saath likha hai ke Google
Forms me **answer type** kya chunna hai.

---

## Banane ka tareeqa (phone par, 10 minute)

Google Forms ka koi app nahi hai — Chrome me chalta hai, aur phone par theek chalta hai.

1. Chrome kholen → `forms.google.com` → us Google account se sign in karein jo hamesha
   rahega (yahi form ka malik rahega; baad me account badalna mushkil hota hai).
2. Ooper **Blank** (ya **+**) par tap karein → naya khaali form khul jayega.
3. **Untitled form** par tap kar ke naam paste karein: `Bayyin — beta test feedback`.
   Uske neeche **Form description** par tap kar ke neeche wala description paste karein.
4. Ooper **⋮** (teen dots) → **Settings** → ye chaar cheezein set karein:
   - **Collect email addresses** → **Verified**
   - **Limit to 1 response** → **off**
   - **Presentation → Show progress bar** → **on**
   - **Presentation → Confirmation message** → `JazakAllah! Aap ka jawab mil gaya.`
   Phir peeche aa jayen (settings khud save hoti hain).
5. Neeche dahin taraf **+** (ya side me floating +) par tap → question ka type chunein:
   **Short answer**, **Paragraph**, **Multiple choice**, **Checkboxes**, **Linear scale**.
6. Sawal ka text likhein, phir options likhein (`Add option` se naya option). Har sawal ke
   neeche **Required** ka toggle on/off karein — upar wali table ke mutabiq.
7. **Linear scale** wale sawal me: range **1 to 5**, label (1) = `Bohat mushkil`,
   label (5) = `Bohat asaan`.
8. Upar **eye** (Preview) icon dabayein → form khud bhar kar dekhein ke sab theek hai.
   Us test ka jawab baad me **Responses → ⋮ → Delete all responses** se hata dein, warna
   ginti me aap ka apna jawab bhi shamil ho jayega.
9. Upar **Send** → **link** (🔗) icon → **Copy** → WhatsApp par testers ko bhej dein.
   **Shorten URL** tick karna zaroori nahi (link wahi rehta hai).
10. Jawab aane par **Responses** tab → **Summary** me har sawal ka graph dikhega. Wahin se
    `PLAY-CONSOLE-STEPS.md` §7.9 ke jawab bharein.

**Do aasan tips:**
- Phone par editor tang lage to Chrome **⋮ → Desktop site** on kar lein — bilkul computer
  jaisa khul jayega.
- Form ka link **kabhi nahi badalta**, chahe aap sawal ya options baad me badlein. Is liye
  link ek dafa bhejne ke baad bhi theek rehta hai. (Sawal **delete** na karein — purane
  jawab us se juda rehte hain; naya sawal add karna behtar hai.)

---

## Form settings (banane se pehle)

| Setting | Kya rakhein | Kyun |
| --- | --- | --- |
| **Collect email addresses** | **Verified** | Har jawab asli Google account se aaya, ye Play ke liye saboot hai |
| **Limit to 1 response** | **Off** | Tester baad me dobara bhar kar nayi dikkat bata sake |
| **Shuffle question order** | Off | Tarteeb se sawal aasan rehte hain |
| **Show progress bar** | On | 3 minute ka kaam lage, aadha chhoda na jaye |
| **Confirmation message** | `JazakAllah! Aap ka jawab mil gaya.` | — |

Form ka naam aur description (testers ko yehi dikhega):

```
Bayyin — beta test feedback
```

```
Assalamu alaikum! Bayyin (Quran tilawat checker) ka beta test chal raha hai. Ye form 3
minute ka hai — aap ne app me jo dekha, wahi likh dein. Koi jawab galat nahi hota; jo
dikkat aayi wo hi app ko behtar banati hai. JazakAllah!
```

---

## Sawal 1 — Phone aur Android version

**Google Forms type:** Short answer · **Required: Yes**

```
Aap ka phone kaun sa hai aur Android version kya hai? (misal: Samsung A14, Android 14)
```

Kyun: Play ko dikhta hai ke test asli phones par hua, sirf browser me nahi.

---

## Sawal 2 — Kitne din istemal kiya

**Google Forms type:** Multiple choice · **Required: Yes**

```
Aapne Bayyin kitne din istemal kiya?
```

Options:

```
1–3 din
4–7 din
8–13 din
14 din ya zyada
```

Kyun: yahi 14 din wali shart ka saboot hai.

---

## Sawal 3 — Kya kya khola

**Google Forms type:** Checkboxes · **Required: Yes**

```
Aapne app me kya kya khola? (jitne kholay, sab tick karein)
```

Options:

```
Tilawat check (Record)
Mushaf — Madani
Mushaf — IndoPak
Roz ki Naiki
Namaz ke auqaat
Azaan
Qibla
Duaein
Tasbeeh
Hifz plan / Hifz Test (Premium)
Notifications / reminders
```

Kyun: Play ko pata chalta hai ke test poore app ka hua, sirf ek screen ka nahi.

---

## Sawal 4 — Tilawat check kitna durust laga

**Google Forms type:** Multiple choice · **Required: Yes**

```
Tilawat check ka nateeja kitna durust laga?
```

Options:

```
Bilkul ghalat
Thoda ghalat
Theek theek
Achha
Bohat durust
Tilawat check istemal nahi kiya
```

Kyun: asli quality ka andaza — yahi "what testers found" ka asal hissa hai.

---

## Sawal 5 — Koi dikkat ya ghalti

**Google Forms type:** Paragraph · **Required: Yes**

```
Koi dikkat ya ghalti mili? Kahan aur kya hua? (screen ka naam, kya kiya, kya hua)
```

Kyun: sab se qeemti jawab. Ek tester ka saaf likha hua masla Play ke reviewer ke liye
zyada wazan rakhta hai, 10 "acha hai" se.

---

## Sawal 6 — Istemal karna kitna asaan laga

**Google Forms type:** Linear scale 1–5 · **Required: Yes**

```
App istemal karna kitna asaan laga? (1 = mushkil, 5 = bohat asaan)
```

Labels: `1 = Bohat mushkil` … `5 = Bohat asaan`

Kyun: pehli dafa kholne wala 1 minute me samajh gaya ya nahi.

---

## Sawal 7 — Aage bhi istemal, aur ek tabdeeli

**Google Forms type:** Paragraph · **Required: No**

```
Kya aap Bayyin aage bhi istemal karenge, aur ek cheez badal sakte to kya badalte?
```

Kyun: retention ka ishara, aur agla kaam kya hona chahiye.

---

## Jawab aane ke baad (zaroori)

1. Google Form → **Responses** tab → **Summary** kholen. Yahan har sawal ka graph hai.
2. Us page ka **screenshot** lein (Power + Volume Down) — ye Play ke liye saboot hai,
   agar kabhi reviewer tafseel maange.
3. `PLAY-CONSOLE-STEPS.md` **§7.9** ke jawab isi Summary se bharein:
   - **"What did testers find?"** — jo §5 (dikkat) me sab se zyada logon ne likha, wahi
     3–5 points bana kar likh dein. Apne mann se kuch na likhein.
   - **"How did you test the app?"** — §2 ke jawab se "14 din ya zyada" kitne testers ne
     chuna, wo number likh dein.
4. Form ka link release ke baad bhi rakhein — agli update par wahi form dobara bhej dein,
   taake har release ka feedback ek hi jagah jama rahe.

**Play Console me link kahan:**
Production access ke form me aam taur par form ka link rakhne ki alag jagah nahi hoti; chaar
bare text boxes hote hain. Us surat me link ko "Anything else we should know?" wale jawab ke
aakhir me ek line me daal dein:

```
Tester feedback was collected with this form: <FORM LINK>
```

Lekin asal cheez link nahi — jawab me testers ki asli baat likhna hai.
