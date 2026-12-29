# horsey (`0.40v`)

```text
           ,--,
     _ ___/ /\|      small niche rooms where people actually
 ,;'( )__, )  ~      read, lift, run, ride, or build the
//  //   '--;        thing they say they do.
'   \     | ^
     ^    ^


           a@@@@a             
        a@@@@@@@@@@@@a         
      a@@@@@@@@@@@@@@@@a       
    a@@@@@@@@@@@@@@@@@@@@a     
    @@@@@@@@@@@@@@@@@@@@@@     
     `@@@@@@`\\//'@@@@@@'      
          ,,  ||  ,, 
         /(-\ || /.)m          
    ,---' /`-'||`-'\ `----,    
   /( )__))   ||   ((,==( )\   
_ /_//___\\ __|| ___\\ __\\ ____ 
    ``    `` /MM\   ''   ''
           horses lives together, trusting each other.
                      be a crowd be horsey!
     
```

Live app: https://horsey-diqtqaiaeq-de.a.run.app

Horsey is a family-friendly community board app for PC and Android. Most hobby servers make it hard to tell who actually spends time in the topic and who is just reposting someone else's photos. Horsey fixes that without getting in your way: you verify once per major category, build a per-niche Anti-LARP Meter, and message people privately from your own Home dashboard.

This is version `0.40v`. Open it in Chrome, Edge, or Brave and click **Install app** to run it in its own desktop or Android window.

## What's inside right now

- **Private Home Dashboard & 1-on-1 Direct Messages:** Click the 8-bit horse logo (or **Home** on the left rail) for your personal Friends hub (`Online`, `All`, `Pending`, `Blocked`, `Add Friend` by unique `@handle`), private 1-on-1 DMs, and a bottom-left account dock with quick presence controls and Settings.
- **Per-Niche Anti-LARP Meter (`0-100%`):** Every check-in raises a server-verified score for the specific niche you pick (`#gym`, `#ml-ai`, `#manga`, `#cosplay`, `#retro`, etc.), visible on your profile card, member popovers, and DM side panels. Pin up to 3 favorite niches in Settings.
- **Custom Profile & Synced Settings:** Customize your display name, unique `@handle`, bio, custom status, presence, 8-bit avatar (preset sprite, custom 8-bit emoji, or Google photo), banner color, accent theme, chat density (`Cozy` / `Compact`), animated backdrop toggle, and DM privacy policy (`Friends or shared verified category` by default).
- Five family-friendly major categories arranged like classic `/code/` boards:
  - **Otaku Culture:** `/a/` Anime & Manga, `/c/` Cosplay & Crafts, `/jp/` Language & Life
  - **Video Games:** `/v/` General Gaming, `/vg/` Strategy & Co-op, `/vr/` Retro & Handhelds
  - **Interests:** `/g/` Technology (`#ml-ai`, `#cybersec`, `#linux`, `#hardware`, `#webdev`), `/fit/` Fitness & Outdoors (`#gym`, `#running`, `#cycling`), `/co/` Comics, `/tv/` Film & Shows, `/o/` Autos & Bikes
  - **Creative:** `/ic/` Drawing & Art, `/p/` Photography, `/mu/` Music & Audio, `/lit/` Books & Writing, `/diy/` DIY & Making
  - **Other:** `/sci/` Science & Math, `/biz/` Work & Projects, `/trv/` Travel & Places, `/x/` Folklore & Mysteries
- Verify once per major category. Pass one check inside `Interests` and you can post across `/g/`, `/fit/`, `/co/`, `/tv/`, `/o/`, and every `#tag` under them without verifying again. `#lobby` stays open to everyone.
- Fast anti-spoof checks:
  - A 1-second live camera nudge (`<-` or `->`) that auto-captures once movement matches, paired silently with phone motion sensors when available.
  - Read-only `AniList` or `GitHub` verification using a short one-time `horsey-XXXX` bio code you can delete right after.
  - Gallery photos and cropped screenshots stay `Provisional` (`25%` Low meter cap) so downloaded images cannot earn a `Verified` badge.
- Crisp 8-bit pixel emoji icons on the rail and a smiling 8-bit horse logo in the top left. Click `+` on the rail to preview how any hobby turns into an 8-bit icon.

## How trust badges work

| Badge | What it means |
| --- | --- |
| `Lobby` | Signed up and chatting in open rooms, no proof submitted yet. |
| `Newcomer` | Passed a check while early in the hobby (minimal history or day-one check-in). |
| `Provisional` | Verified with a cropped screenshot only. |
| `Verified` | Passed a live camera check or a read-only account check. |
| `Core` | Sustained streak over time with clean checks. |
| `Review` | Something looked duplicated, dark, flat, or glared. You can re-capture right away or send an appeal note. |

Being quiet never lowers your badge. Only repeated images or failed checks trigger a review.

## What's planned for later versions

A few pieces from the design plan are still ahead:

- Custom user-created servers (the `+` preview modal works today, server creation itself is planned for `0.20v`).
- Native Android app-usage plugin (`UsageStatsManager` limited to apps the user explicitly allowlists, like MANGA Plus, Webtoon, Kindle, or Hevy).
- `Strava` and more read-only connectors beyond `AniList` and `GitHub`.
- Offline model calibration and drift checks once enough real appeal feedback exists.
- Android APK packaging via Capacitor (`capacitor.config.ts` is already in place).

## Versioning

Horsey uses a short milestone scheme displayed in the top-left header (`0.10v`):

- Initial build: `0.10v`
- Small patches and copy fixes: `0.11v`, `0.12v`, ...
- Major updates and bundled bug fixes: `0.20v`, `0.30v`, ...
- Big milestone releases: `1.10v`, `2.10v`, ...

In `package.json`, those map to three-part versions (`0.10.0`, `0.11.0`, `0.20.0`, `1.10.0`) so standard tooling stays happy.

## Running it locally

You'll need Node.js 22+ and a Firebase/Firestore project configured in `firebase-applet-config.json` (using the named database `horsey-db`).

```bash
npm install
npm run build
npm start
```

The server listens on `http://localhost:8080` by default.

Useful checks:

```bash
npm run typecheck    # TypeScript check
npm test             # Vitest unit tests for proofEngine and asciiEmoji
npm run lint:rules   # ESLint check on firestore.rules
node --check server.js
```

## Project layout

```text
server.js                      Express API, auth checks, seeding, and static SPA serving
lib/proofEngine.js             dHash duplicate check, glare checks, calibrated scoring
lib/asciiEmoji.js              Keyword-to-emoji matcher and sprite recipe helper
lib/seedData.js                The 7 starter communities and welcome lobby messages
firestore.rules                Security rules for horsey-db (reviewed prototype)
firebase-blueprint.json        Collection schemas for servers, users, messages, proofs, appeals
src/App.tsx                    Main 4-pane PC layout and mobile bottom nav
src/components/                ASCII meadow backdrop, logo, emoji sprites, proof & preview modals
tests/proofEngine.test.ts      Unit tests for scoring and icon matching
capacitor.config.ts            Capacitor settings for Android packaging
```

## Privacy and security notes

Firestore rules in `firestore.rules` lock all writes on `servers`, `messages`, `proofs`, and `appeals` to the backend so users cannot spoof their own badge or submit appeals against someone else's proof. Proof records and appeals can only be read by their owner. The current rules are a reviewed prototype (`4/5` in internal review), so please double-check them before opening a fork to a large public group.

The font bundled in `public/fonts/` is Departure Mono under the SIL Open Font License (`public/fonts/OFL.txt`).
