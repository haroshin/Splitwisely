# Splitwisely

Mobile-friendly personal expense tracker (Daily / Weekly / Monthly / Yearly) and **incremental itemized bill splitter** built with **React + Vite + Tailwind CSS** and **Node.js + Express + MongoDB**.

## Key Features
- **Google Auth + Email/Password Login**: Private per-user workspaces with secure `httpOnly` JWT cookies and automatic account linking by verified email.
- **Daily, Weekly, Monthly & Yearly Analytics**: Track your own expenses (personal expenses + your consumed share from splits), pending receivables ("Owed to Me"), and unallocated active bills.
- **Incremental Itemized Bill Splitter**:
  - Add a full bill with individual items (e.g., Mango ₹100, Chicken ₹200, Tomato ₹30).
  - Split only the portion used today (e.g., Mango ₹30, Chicken ₹100, Tomato ₹20) while the remaining ₹180 stays in **Active Bills**.
  - Supports **Equal**, **Per-Item** (e.g., exclude a vegetarian roommate from chicken), and **Custom ₹** split modes with exact integer-paise math.
  - Bills automatically move to **Completed** once ₹0 remains (with full undo support).
- **People & Settlements**: Track per-person balances, record partial/full repayments (UPI/Cash/Bank), and copy WhatsApp-ready itemized summaries.

---

## Live Hosting Guide (Free Tier — MongoDB Atlas + Render)

This repository is pre-configured with [`render.yaml`](./render.yaml) so **both the React frontend and Express API deploy on one single HTTPS URL** (zero CORS or iOS Safari cookie issues).

### Step 1 — Host Your Database on MongoDB Atlas (Free M0)
1. Go to https://www.mongodb.com/atlas and create a free **M0** cluster.
2. Under **Database Access**, create a database user with a username & password.
3. Under **Network Access**, add `0.0.0.0/0` (Allow Access from Anywhere).
4. Click **Connect → Drivers (Node.js)** and copy your connection string:
   ```text
   mongodb+srv://<username>:<password>@cluster0.xxxxx.mongodb.net/splitwisely?retryWrites=true&w=majority
   ```

### Step 2 — Push This Repo to GitHub
Create a new empty repository on https://github.com/new (e.g., `splitwisely`), then run:
```powershell
cd d:\Splitwisely
git remote add origin https://github.com/<your-username>/splitwisely.git
git branch -M main
git push -u origin main
```

### Step 3 — Deploy on Render (1-Click Blueprint)
1. Go to https://dashboard.render.com → **New + → Blueprint** and connect your GitHub `splitwisely` repo.
2. Render automatically reads `render.yaml` and prompts you for:
   - **`MONGODB_URI`**: paste your MongoDB Atlas URI from Step 1.
   - **`GOOGLE_CLIENT_ID`**: *(optional — leave blank to start with Email/Password, or paste your Google OAuth Web Client ID)*.
   - **`CLIENT_URL`**: leave blank initially, then set it to your Render URL (e.g., `https://splitwisely.onrender.com`) once created.
3. Click **Apply**. Render builds the frontend and starts the backend + SPA on a single HTTPS URL!

### Step 4 — Enable Google Sign-In (Optional)
1. In https://console.cloud.google.com, create an **OAuth 2.0 Client ID (Web application)**.
2. Under **Authorized JavaScript origins**, add your live Render URL (e.g., `https://splitwisely.onrender.com`) and `http://localhost:5173`.
3. Paste the Client ID into `GOOGLE_CLIENT_ID` in Render's Environment tab and trigger a **Manual Deploy → Clear build cache & deploy** (Vite automatically picks up `GOOGLE_CLIENT_ID` during build).

---

## Local Development

In terminal 1 (Backend):
```powershell
cd d:\Splitwisely\server
npm run dev
```

In terminal 2 (Frontend):
```powershell
cd d:\Splitwisely\client
npm run dev
```

Open **http://localhost:5173** in your browser.

### Run Backend Integration Tests
```powershell
npm test
```
