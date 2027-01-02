# Family Planner

A big-screen family planner for the TV: Google Calendar, chores, to dos and notes in one column per family member. Readable from the couch and driven by the TV remote. Same page works on a phone for quick edits.

Built the same way as Snowglass: one static web page (`index.html`), no build step, hosted on GitHub Pages and opened full screen on the TV.

## Screens

| Tab | What it shows |
|---|---|
| Today | Weather strip (chance of rain hour by hour for 24 hours, 8-day forecast), then a column per person (plus Family): today's events, today's chores with stars and a done ring, open to dos |
| Week | Seven days of calendar events starting with today, coloured by person, with each day's forecast |
| Meals | Breakfast, lunch and dinner for seven days starting with today. Dinner also shows on Week, and today's meals in the Family column |
| Chores | Weekly chore chart with a tick per day and a star score per person. A chore can have several people: each does it for full stars, or they do it together and split them. Stars can also be for time worked (e.g. 1 star for every 10 minutes): OK on the box then gives − and + minutes for each person. Press a filled box to take someone off, or to pick another person and Add (full stars each), Split or Change; plus last week's totals: press a person to tick off that they were paid (press again to undo; the row goes away once everyone is paid, and 💵 Past pay under the chart brings it back), or ‹ Earlier for a week you missed |
| Tasks | Every to do, per person, with due dates |
| Notes | Sticky notes for the whole family |
| 📣 Team | TeamSnap messages and schedule changes from the last 30 days, per child (see "TeamSnap messages") |
| 🎒 School | Summaries of the last 30 days of school emails, one column per kid (see "School emails") |
| 🛒 Groceries | Your Microsoft To Do grocery list (OK ticks an item off). For a fridge photo and dinner ideas, scan the “Scan me” code at the top and tap 🛒 Grocery list |
| 🏠 Home cams | Your own Wyze cameras, a new picture every 10 seconds. OK on a camera makes it the big one. On a phone or computer it opens the cameras' own page (see "Home cams") |
| ⚙ | Family members, what each ⭐ is worth in dollars, Google connection, which calendar belongs to whom, phone QR code |

Add `?view=week` (or `chores`, `tasks`, `notes`) to the address to start on another tab.

A loading screen shows until there is something to see: right away when this screen has the lists saved, otherwise after the first download from Google (12 seconds at most).

### When nobody is using it

After 45 seconds without a button press, a TV or computer screen moves on to the next tab, and keeps going around. The whole time, a bar fills along the bottom and a character crosses it twice (22 of them, such as a hockey player, pickleball, a canoe, a train and a white electric pickup; they live in `js/riders.js`) towards a sign that names the next tab. Any button, tap or mouse move starts the 45 seconds again.

- Tabs with nothing on them are skipped. An open window or menu stops the changes. Settings and the road trip pages stay up for 5 minutes first.
- The webcams still come on after their own idle time, and the tabs carry on when they close.
- Turn it off for one screen in ⚙ → 📷 Webcams and idle.

## Remote control

Arrow keys move between items, OK ticks a chore or to do, Back closes a window and then returns to the tabs. On the tab row, Left/Right switch tabs. Number keys 1 to 6 jump straight to a tab. On the Tasks tab, ✎ edits a to do. On the Shop tab, Left/Right stay in the same row, and Up/Down move one row at a time.

### Phone remote

⚙ → Phone remote shows a QR code. Scan it and the phone becomes a remote (`remote.html`): arrows, OK, Back, jump to a screen, change the week, show or hide people, and type into the selected text box on the TV. Like Snowglass, the TV and phone talk through a private random channel on ntfy.sh, so nothing needs to be set up and it works on any network. The channel name is made once per screen and kept on it.

The top of the phone remote is **＋ Add to the planner**: pick To do, Chore, Meal or Note, type it (or use the 🎤 on your phone keyboard to talk), pick who and when, and tap Add. The TV saves it and the phone shows what was added.

Weather comes from Open-Meteo (free, no key). The towns are set in ⚙ → Weather towns (Tsawwassen by default). With two or more, the weather takes turns between them, and each screen starts with the town it is in and stays on it longer.

A phone or computer works out its town from its own location, if you allow it. A TV has no location sensor, so it goes by the rough area of its internet connection, looked up at get.geojs.io. That can be wrong, so you can also pick the town in ⚙. The screen compares the position with your towns, then drops it: it keeps only the town's name, on that screen, and nothing about where you are goes to Google or this repository.

## Connect Google: two ways

Until you connect Google, everything is stored on the one screen and the calendar shows sample events. Pick one of these.

### Option A: Sign in with Google (web version)

Each screen (TV, phone, laptop) signs in with the family's Google account. Calendar events are read from that account, and chores, to dos and notes are kept in a hidden planner file in its Google Drive, so every screen signed in to the **same account** shares them. Needs the planner hosted at a real web address (GitHub Pages), not the claude.ai preview.

One-time setup in Google Cloud (about 10 minutes, free):

1. Go to https://console.cloud.google.com, create a project called *Family Planner*.
2. **APIs & Services > Library**: enable **Google Calendar API** and **Google Drive API**.
3. **Google Auth Platform** (or *OAuth consent screen*): app name *Family Planner*, audience **External**, your email as support and contact. Under **Audience > Test users**, add the Google account the family will sign in with. Leave it in *Testing*.
4. **Data access** (scopes): add `.../auth/calendar.readonly` and `.../auth/drive.appdata`.
5. **Clients > Create client**: type **Web application**. Under *Authorized JavaScript origins* add the planner's address origin, for example `https://outlandishdal.github.io`.
6. Copy the **Client ID** (ends in `.apps.googleusercontent.com`). Either paste it into `GOOGLE_CLIENT_ID` near the top of the script in `index.html` (then every screen has it), or enter it on each screen in ⚙ > *Set Google Client ID*.
7. On the planner: ⚙ > **Sign in with Google**. Google will warn that the app isn't verified, because it's your own private app: choose *Continue*.

Good to know:
- Google's web sign-in lasts about an hour. The planner renews it quietly whenever someone presses a remote button or taps the screen; if it has expired, the top corner says *Press OK to reconnect Google* and one press fixes it. Events already on screen stay visible meanwhile.
- The TV browser has to allow the Google sign-in pop-up. Chrome, Edge, Silk and TV Bro do; if yours doesn't, use option B on the TV.

### Option B: Google script (best for an always-on TV)

A small Google Apps Script, running in your own Google account, reads your calendars and keeps the lists in one file in your Google Drive. It never needs signing in again, so it suits a TV left on all day.

1. Go to https://script.google.com and choose **New project**.
2. Replace the code with the contents of `google/Code.gs`.
3. Change `KEY` at the top to a long random word (letters and numbers only).
4. Choose the `authorize` function in the toolbar and press **Run**. Allow access to Calendar and Drive.
5. **Deploy > New deployment**, type **Web app**, Execute as **Me**, Who has access **Anyone**. Press Deploy and copy the Web app URL.
6. On the TV planner open ⚙ > **Connect Google script** and paste the URL with `?k=YOUR_KEY` added to the end, for example
   `https://script.google.com/macros/s/AKfy…/exec?k=YOUR_KEY`
7. In ⚙ > **Edit from your phone**, scan the QR code with each phone. The phone gets the same connection.

**Sign in with a short code:** for a screen that can't scan the QR code or is on a network that blocks ntfy.sh (work, for example). Put your Web app URL, *without* `?k=…`, in `js/site.js` as `FAMILY_SCRIPT`. Then on a signed-in phone choose ⚙ > **Invite family** > **Get a code**, and type the code on the other screen. A code works once, for 10 minutes, and 20 wrong codes block all codes for 10 minutes. The address alone doesn't open anything, because the script answers only to the key or a current code. The other screen still has to be able to reach script.google.com.

**Privacy filter (script only):** only calendars ticked in Google Calendar's left-hand list are shown (`ONLY_TICKED`; untick one there and it leaves the TV within 10 minutes). At the top of `Code.gs`, `SKIP_CALENDARS` leaves whole calendars out (the *Wife* calendar is listed), `PRIVATE_WORDS` hides any event whose title, description or location contains one of those words (surprise, secret, gift, private and similar), and events set to *Private* in Google Calendar are always hidden. Add `#private` or 🔒 to any event to hide it. This happens inside Google, so hidden events never reach the TV or phones. After editing, deploy a new version.

For both options: events are put in a person's column by calendar (⚙ > Whose calendar is whose), or by their name appearing in the event title, otherwise under Family. Calendar events refresh every 10 minutes and lists every minute.

**Personal notes:** events whose title starts with *Reminder* are never shown (`PRIVATE_TITLE` in `Code.gs`; the planner page checks this as well).

Keep the URL with the key private: anyone with it can read the calendar events and lists. To cut access, change `KEY` and deploy a new version.

If you change `Code.gs` later: Deploy > Manage deployments > Edit > Version: New version, so the same URL keeps working.

## Groceries: To Do list, fridge photo, Paprika recipes

The 🛒 Groceries tab shows your Microsoft To Do grocery list on the TV. On a phone, `groceries.html` (scan the “Scan me” code at the top of the TV, then tap 🛒 Grocery list, or tap 📸 Fridge photo & dinner ideas on the planner's Meals tab) lets you photograph the fridge, see what's there, pick recipes from Paprika that use it, and add what's missing to the To Do list, with the recipe name on each item.

Everything goes through your Google script, so passwords and keys stay in your Google account. None of them are in this repo or on the TV.

**1. Add the code (5 minutes)**
1. Open your Family Planner script at [script.google.com](https://script.google.com). Replace `Code.gs` with the new version from this repo (keep your own `KEY` line).
2. Click **+** next to Files, choose **Script**, name it `Groceries`, and paste in `google/Groceries.gs`.
3. Choose `authorizeGroceries` in the function menu, click **Run**, and allow the new permissions.

**2. Microsoft To Do (about 15 minutes, once)**
1. Go to [portal.azure.com](https://portal.azure.com) and sign in with your Microsoft account. If it asks, create a free Azure account (it asks for a card to check you're a person; this costs nothing).
2. Search for **App registrations**, then **New registration**. Name: `Family Planner`. Supported account types: **Accounts in any organizational directory and personal Microsoft accounts**. Redirect URI: choose **Web** and paste the address you get by running `connectMicrosoft` in the script now (it looks like `https://script.google.com/macros/d/…/usercallback`). Click **Register**.
3. Copy the **Application (client) ID**.
4. Go to **Certificates & secrets**, then **New client secret**, choose the longest expiry, and copy the **Value** (not the ID). It is only shown once.
5. Back in the script, click ⚙ **Project Settings**, then **Add script property** for each: `MS_CLIENT_ID` (step 3), `MS_CLIENT_SECRET` (step 4), and `TODO_LIST` (your list's exact name, e.g. `Groceries`). Run `connectMicrosoft`, open the link in the log, sign in with the account that has the grocery list, and click **Accept**. You should see "Microsoft To Do is connected" with your lists.

If you add the Redirect URI after registering: **Authentication**, then **Add a platform**, then **Web**. The client secret expires (up to 2 years); when it does, make a new one and update `MS_CLIENT_SECRET`.

**3. Paprika (2 minutes)**
1. In Paprika, make sure cloud sync is on.
2. Add script properties `PAPRIKA_EMAIL` and `PAPRIKA_PASSWORD`.
3. Run `syncRecipes`. It copies recipe names and ingredients into `family-planner-recipes.json` in your Drive, a few at a time. If the log says some are still left, run it again. Then run `installRecipeSync` so it refreshes every night.

**Fridge photos (phone page):** add up to 4 photos, then choose. **Suggest meals** finds Paprika recipes that use what the photos show. **Remove what we have** lists groceries you already have, planned-meal items first, each with a checkbox, and only the ticked ones come off when you tap **Remove**. Unsure matches, and meal items the photos may not cover, start unticked. Nothing is sent until you choose. The photos are cleared once they've been read (they stay if it fails), and what they showed is kept while the page is open, so you can use the other choice without new photos.

**Make a shopping list (phone page):** keep an "Always in stock" list (eggs, milk, bread…), choose how many days of planned meals to shop for, and tap **Make my shopping list**. Photos you've added are checked too. Claude marks stock items as out or low (an egg carton with 2 left counts as low) and turns each planned recipe's ingredients into shopping items, ticking off what's in the photo or in `STAPLES`. Untick or tick anything, then add it all to the To Do list with notes like "For: Tacos (Thu dinner)". Without the Claude key it still works: you tick things by hand.

**Browsing recipes:** on the Meals tab, press OK on a breakfast, lunch or dinner box to pick a recipe by category or search (or type the meal instead). A 📖 box opens the recipe: tick ingredients to add them to the grocery list. The 📖 Recipes button on Meals and Shop opens the same browser. If you clear or change a recipe meal (today or later), the planner asks whether to take the groceries it added off the list too. Things another planned meal also needs stay, and removed items are ticked off, so they're still under Completed in To Do. If an ingredient is already on the list, a new meal adds its amount to it (2 onions + 3 onions = 5 onions). Clearing a meal doesn't lower an amount other things still need.

**Merging duplicates:** 🔀 **Merge duplicate groceries** on the Meals tab finds items that are the same thing ("2 onions" and "3 onions"), shows what they would become ("5 onions"), and lets you untick any that shouldn't be merged. Afterwards it shows a report of what was merged. Amounts that can't be added up are kept side by side, like "onions (2 + 1 cup)". The old items are ticked off, so they're under Completed in To Do. If a merged item is for several meals, clearing one meal leaves it on the list.

After updating `Groceries.gs` to this version, run `syncRecipes` once (it re-copies every recipe to pick up categories and steps).

Paprika has no official way in, so this uses the same sync its apps use, read only. If Paprika ever changes that and it stops working: in Paprika, export all recipes, put the `.paprikarecipes` file in Google Drive, and run `importPaprikaExport`.

**4. Claude, for reading photos and picking recipes (5 minutes)**
1. Sign up at [console.anthropic.com](https://console.anthropic.com), add a little credit under Billing (a few dollars to start), and set a monthly limit there if you like.
2. Create an API key and add it as script property `ANTHROPIC_API_KEY`.
3. Optional: `CLAUDE_MODEL` = `claude-haiku-5-5` is much cheaper (the default is `claude-opus-5-5`, the most accurate). `STAPLES` = things you always have, comma separated, so they never land on the list.

**5. Redeploy**: **Deploy**, then **Manage deployments**, edit (pencil), **Version: New version**, **Deploy**. The address stays the same.

Photos are sent to Claude to be read and are not saved anywhere.

## TeamSnap messages

The 📣 **Team** tab shows the last 30 days of TeamSnap: coach and manager messages, new, changed and cancelled games and events, volunteer sign-ups, reminders and association news. On **Today**, each child's column shows their team's messages and changes from the last 3 days. Press OK on one to read it.

How it works: TeamSnap emails every message and schedule change. The Google script (Code.gs) reads only the emails from TeamSnap's sending address in the Gmail of the Google account the script runs as, and leaves out TeamSnap's ads, invites and account emails. Nothing is stored; the TV asks every 2 minutes and the script keeps the answer for 5 minutes.

To turn it on:
1. Update Code.gs in Apps Script (or run `tv\Push-Script.ps1`) and deploy a new version.
2. In the Apps Script editor, pick **authorize** in the function list and press **Run**. Google asks you to allow Gmail access: allow it. This is a one-time step.
3. The TeamSnap emails must arrive in that Google account's Gmail. If they go to another address, set that address to forward TeamSnap mail to this Gmail.

Each team goes to the child named in TeamSnap's emails ("Add Sam's Availability"). To change it, open ⚙ → 📣 TeamSnap teams. "Hide association news" there takes club announcements off the Team tab.

TeamSnap's team chat doesn't send emails, so chat messages can't show.

**Team emails that don't come from TeamSnap** (a coach's own email, or one forwarded to you) show too: give them the Gmail label `Team`, or `Team/<team name>` such as `Team/BC Selects 2014` so they land with that team (and the right child, set in ⚙ → 📣 TeamSnap teams). To label future ones automatically, make a Gmail filter (for example from the coach's address) that applies the label.

Or list the sender in ⚙ → 📣 TeamSnap teams → ✉️ Team email senders, one per line as `address | team name`. Their emails then show with that team, no label needed. The list is kept in your Google Drive file, not in this code.

TeamSnap ONE emails (from goplay.teamsnap.com) show too. Emails in Gmail's Promotions tab are left out, which drops TeamSnap's ads, and the calendar-sync email is skipped because it holds a private calendar link.

### TeamSnap team chat

TeamSnap doesn't email its chat and has no way for other apps to read it. An Android phone does see each chat message as a notification, so the phone can pass them on:

1. In the planner, open ⚙ → 📣 TeamSnap teams → 🗨️ Team chat from a phone, and copy the link.
2. On the phone, install MacroDroid. Make a macro with the trigger **Notification received** (apps: TeamSnap, TeamSnap ONE) and the action **HTTP request** (GET, the link as the URL).
3. Press **Send a test** in the planner.

The script (`tsChatAdd_` in Code.gs) keeps chat for 30 days in the Drive file `family-planner-teamchat.json`. It drops repeats, "3 new messages" summaries and game notices (those already come by email). A chat's notification title shows as its team. A direct message shows under the sender's name, and you can give it to a child or mute it in ⚙ like a team. iPhones can't do this, because iOS doesn't let apps read other apps' notifications.

## School emails

The 🎒 **School** tab has one column per kid with short English summaries of the emails their schools sent in the last 30 days (French emails too). Emails with an upcoming date or deadline are at the top, then the ones without a date from the last 7 days. Once an event or deadline has passed (or an email without a date is more than 7 days old), it moves behind the **All** button next to the kid's name. Emails that aren't about one kid go under **School news**.

To turn it on:
1. Update Code.gs in Apps Script (or run `tv\Push-Script.ps1`) and deploy a new version. If you haven't run **authorize** for TeamSnap yet, run it once.
2. The summaries are written by Claude, so `ANTHROPIC_API_KEY` must be set (see "Groceries", step 4).
3. On the planner, open ⚙ → 🎒 School emails. Under **School addresses**, enter the part after the @ in your schools' emails. MyEducation BC, SchoolMessenger, School Cash Online, ManageBac and Google Classroom are already included.
4. For each kid, press the button and enter their school, teachers or grade as the emails write them. An email that names a kid goes to that kid; otherwise these words decide.

Privacy: emails about learning plans, counselling or therapy, and absence notices, are left out by the script before anything is sent to Claude. Claude then flags other private ones (one student's health, behaviour or marks, for example), and those are left out too. The tab says how many were left out. The other emails' text goes to Claude (Anthropic) to be summarized. Summaries, with the start of each email's text, are kept in `family-planner-school.json` in your Google Drive for 30 days, so each email is read only once. The TV never gets the email itself. Attachments aren't read.

## Home cams

The 🏠 Home cams tab shows your own Wyze cameras. [Wyze Bridge](https://github.com/IDisposable/docker-wyze-bridge) (free, unofficial) runs on a computer there that is always on and gets the pictures from the cameras. The TV app asks that computer for them directly, over the home network or a private Tailscale network. The pictures don't go through this site or Google.

1. On a Linux computer in that house (Ubuntu is fine), with Docker:
   ```
   git clone --depth 1 https://github.com/OutlandishDal/family-planner
   cd family-planner/home-cams && ./setup.sh
   ```
   It asks for your Wyze sign-in and a free [Wyze API key](https://developer-api-console.wyze.com/#/apikey/view), and keeps both in `home-cams/.env` on that computer. It stops without changing anything if a port it needs is taken, and it limits how much of the computer the bridge can use. At the end it prints an address and a view code.
2. In the planner, on a phone or computer: ⚙ → 📷 Webcams and idle → Home cams → Set up. Type the addresses, the view code and the camera names as they are in the Wyze app. These three are saved with the family's other settings, in your Google Drive.
3. Update the TV app to 1.4 or newer with `tv/Install-Planner-App.cmd`.

- The view code opens the bridge's controls as well as its pictures, so treat it like a password. It only works on the home network and on your Tailscale network. Never forward the bridge's ports on the router.
- Give the computer a fixed address in the router, or the TVs lose it when the address changes.
- `./setup.sh check` says which cameras give a picture. `./setup.sh remove` takes the bridge off again.
- The tab is part of the idle tab changes while the cameras can be reached. On a TV it shows once the cameras have been reached from there.

### From another house, or on a phone

[Tailscale](https://tailscale.com) (free for personal use) joins your own devices into a private network, so nothing is opened on the router. Use the same Tailscale account on every device.

1. On the camera computer, before you leave the house:
   ```
   curl -fsSL https://tailscale.com/install.sh | sh
   sudo tailscale up --ssh --accept-dns=false
   ```
   Open the link it prints and sign in. `--ssh` also lets your own devices sign in to this computer from elsewhere. `--accept-dns=false` leaves its name lookups as they are. Then run `./setup.sh` again and press Enter at the first question: it now prints two addresses. Put both in the planner.
2. In the [Tailscale admin page](https://login.tailscale.com/admin/machines), open that computer's ⋯ menu and choose *Disable key expiry*, or it drops off after some months.
3. On the phone: install Tailscale from the Play Store, sign in and turn it on. The planner's 🏠 Home cams tab then opens the cameras' page.
4. On the TV in the other house: install Tailscale, sign in by scanning its QR code, and turn it on. Google TV and Android TV have it in the Play Store. On a Fire TV it is [installed from Tailscale's site](https://tailscale.com/docs/install/amazon-fire); the newest Fire TVs, with Vega OS, can't run it.

## Putting it on a TV

### Family Planner TV app, from a Windows PC (Android TV, Google TV, Fire TV with Fire OS)

The `tv/` folder works like Snowglass's: it installs a small Family Planner app that shows the planner full screen, keeps the screen on, and passes the remote's buttons to the planner.

1. On the TV: Settings > System > About > click *Android TV OS build* 7 times (Fire TV: Settings > My Fire TV > About, click the device name 7 times). Then in Developer options turn on *USB debugging* (and *Network debugging* or *Wireless debugging* if listed).
2. Find the TV's IP: Settings > Network & Internet > your network > IP address.
3. On the PC double-click `tv/Planner-TV.cmd`, type the IP, and accept *Always allow* on the TV. It downloads adb from Google, installs the app, and asks whether the planner should open by itself when the TV starts.
4. Connect Google (Option B above). Easiest: put the full script link (`…/exec?k=YOUR_KEY`) on one line in `tv/planner-link.txt` before running the installer, and it hands the link to the TV for you (the file stays on your PC, git ignores it). Or open ⚙ in the planner on the TV and choose Connect Google script.

Later:
- `tv/Open-Planner-on-TV.cmd` reopens it from the PC in one click.
- `tv/Install-Planner-App.cmd` installs the newest app from GitHub (also to change the open-on-start choice).
- `tv/Remove-Planner-App.cmd` removes it. `tv/TV-Diagnose.cmd` saves a screenshot and log from the TV.
- Several TVs: list them in `tv/tvs.txt`, one per line, as `Living room = 192.168.1.50`.

On the TV: arrows move, OK ticks, Back closes a window and then returns to the tabs, and Back on the Today tab goes to the TV's home screen. Google sign-in (Option A) doesn't work inside the TV app, because Google blocks sign-in in embedded browsers. Use the Google script there.

The app's source is in `tv/app` (build with `tv/app/build.sh`, same method as Snowglass). Its signing key is kept outside the repo; every update must be signed with the same key.

### Other ways

- **Smart TV browser** (LG, Samsung, Android/Google TV): open the planner address and bookmark it.
- **Fire TV / Google TV:** a kiosk browser such as *Fully Kiosk Browser* or *TV Bro*, with the planner address as the start page.
- **Chromecast:** open the address in Chrome on a computer, then Cast tab.
- **Small PC on the TV:** `msedge --kiosk <planner address> --edge-kiosk-type=fullscreen`

## Files

- `index.html`: the whole app
- `remote.html`: the phone remote
- `js/qrcode.js`: QR code generator (MIT, Kazuhiko Arase), same file as Snowglass
- `google/Code.gs`: the Google Apps Script backend
- `google/Groceries.gs`: the groceries part of the backend (Microsoft To Do, Paprika, Claude)
- `groceries.html`: the phone page for the grocery list and fridge-photo dinner ideas
- `home-cams/`: sets up Wyze Bridge for the 🏠 Home cams tab
- `tv/`: Windows scripts and the Android TV app (`FamilyPlannerTV.apk`, source in `tv/app`)
