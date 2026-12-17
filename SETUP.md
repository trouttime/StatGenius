# Film Room: setup (about 10 minutes, free)

## 1. Put it on GitHub
1. Make a free account at github.com.
2. **+ → New repository**. Name it `film-room`, choose **Public**, then **Create repository**.
3. Unzip the project on your computer and open the `film-room` folder.
4. The `.github` folder is hidden at first. On a Mac press **Cmd+Shift+.** in Finder; on Windows turn on **View → Show → Hidden items**.
5. In the new repo click **uploading an existing file**. Select everything *inside* `film-room` (including `.github`) and drag it in,
   so `index.html` sits at the top level. Click **Commit changes**.
6. Check that `.github/workflows/data.yml` is listed. If it is missing: **Add file → Create new file**, type
   `.github/workflows/data.yml` as the name, paste in that file's contents, and commit.

## 2. Turn on publishing
1. **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. **Actions** tab → **Build stats and publish** → **Run workflow**.
   (A red X on an earlier run is normal if it started before step 1.)
3. Wait for the green check (a few minutes). The web address is on the run's summary and under Settings → Pages.

## 3. Add to iPhone
Open the address in **Safari → Share → Add to Home Screen**.

## 4. Check it (before a game)
- Open `…/tests/run.html` on the site: every line should show all tests passed.
- Live tab: tap the title five times → **Start sample mode** to replay Lions vs Titans.
- Ask tab: the line under the answers should say "Stats through 2026 week …".
- Try a made-up stat: "Gibbs touchdowns per touch", then "define grind score as touches plus first downs per game".

## Ongoing
- Stats rebuild by themselves every morning. Run the workflow by hand any time you want them sooner.
- GitHub pauses the schedule in a repo with no changes for 60 days; re-enable it on the Actions tab.
- The stats files are built by GitHub and are not stored in the repo.
- If ESPN ever blocks the app: deploy `worker/proxy.js` on Cloudflare (free), put its address in `js/config.js`
  as `PROXY_URL`, and set `USE_PROXY: true`.
