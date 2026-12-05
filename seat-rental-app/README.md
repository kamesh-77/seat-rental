# Seat Rental Tracker

One service (Render free) serves both the API and the app. Database: MongoDB Atlas free M0.

## Deploy (about 10 minutes, one time)
1. Push this folder to a new GitHub repo.
2. Atlas: free M0 cluster, add a database user, Network Access 0.0.0.0/0, copy the connection string (add `/seats` before the `?`).
3. Render: New > Blueprint > pick the repo. Paste MONGODB_URI and OWNER_PASSWORD when asked. JWT_SECRET is generated for you.
4. When it is live, copy the URL. In GitHub: repo Settings > Secrets and variables > Actions > Variables > New variable `APP_URL` = that URL (no trailing slash). The included workflow then pings the server every 10 minutes so it stays awake.
5. Open the URL on the phone in Chrome, log in, Add to Home Screen.

## Run locally
server: copy `.env.example` to `.env`, fill in, `npm install && npm run dev`. client: `npm install && npm run dev`.
