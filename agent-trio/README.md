# Agent Trio: AI Event Planner

Enter an event type, date, budget and guest count. Three agents build a schedule, budget split and checklist:

- **Mastermind** breaks the task into steps and assigns them
- **Workhorse** completes each step
- **Devil's Advocate** checks for mistakes and risks and sends work back to be fixed (the loop repeats until nothing fixable is left)

## Two modes
1. **Built-in agents (default, no setup).** Deterministic rules in `public/engine.js`. Works offline and for free.
2. **Claude agents (optional).** Add `ANTHROPIC_API_KEY` as an environment variable on Vercel and `api/plan.js` runs the three agents with Claude. If the call fails, the page silently falls back to mode 1.

## Deploy
1. Create a GitHub repo and push this folder:
   ```
   git init && git add . && git commit -m "Agent Trio"
   git branch -M main
   git remote add origin https://github.com/<you>/<repo>.git
   git push -u origin main
   ```
2. On vercel.com choose **Add New, Project**, import the repo, keep the defaults (Framework: Other) and click **Deploy**.
3. Optional: Project, Settings, Environment Variables, add `ANTHROPIC_API_KEY` (and `ANTHROPIC_MODEL` if you want), then redeploy.

## Run locally
- Built-in mode only: `python3 -m http.server -d public 3000` and open http://localhost:3000
- With the API function: `npx vercel dev` (put the key in `.env.local`)

## Structure
```
public/index.html, style.css, app.js   UI
public/engine.js                       built-in Mastermind / Workhorse / Devil's Advocate
api/plan.js                            Vercel function: same trio powered by Claude
vercel.json                            serves /public, allows 60s for the function
```
