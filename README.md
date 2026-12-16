# Smart Study & Exam Revision Hub

A responsive academic study dashboard built with HTML, CSS, vanilla JavaScript, FastAPI, and MongoDB through PyMongo.

## Project structure

```text
frontend/
  index.html
  styles.css
  script.js
  assets/logo.svg
backend/
  app.py
  seed.py
  requirements.txt
  .env.example
  .env
README.md
```

## Run the frontend preview

From the project folder:

```bash
node static-server.js
```

Then open `http://127.0.0.1:4173`.

## Run the full application

1. Create and activate a Python virtual environment.
2. Install dependencies:

   ```bash
   pip install -r backend/requirements.txt
   ```

3. Copy `backend/.env.example` to `backend/.env`. Set `MONGO_URI` and provide
   a unique random `JWT_SECRET` of at least 32 bytes. Generate one with
   `python -c "import secrets; print(secrets.token_urlsafe(48))"`.
   To send password reset emails, configure `SMTP_HOST`, `SMTP_PORT`,
   `SMTP_USERNAME`, `SMTP_PASSWORD`, and `SMTP_FROM_EMAIL`. For Gmail, enable
   2-Step Verification and create a Google App Password (not your regular
   Gmail password). Set `FRONTEND_URL`
   to the public site URL and `PUBLIC_SITE_URL` to the canonical deployment
   domain. Never commit the `.env` file.
4. Start the server:

   ```bash
   cd backend
   python -m uvicorn app:app --reload
   ```

5. Open `http://127.0.0.1:8000`.

MongoDB is optional for the frontend demonstration. When it is unavailable, FastAPI uses temporary in-memory storage.
Password reset email requires configured SMTP credentials. Reset links are single-use and expire after 30 minutes.

## Deploy to Render

The root `render.yaml` configures one FastAPI web service for both the frontend and API. It sets a generated JWT secret, requires MongoDB, and adds `smart-study.in` as the custom domain.

1. Push this project to a GitHub repository. Do not include `.venv/`, `.env`, or real credentials.
2. Create a MongoDB Atlas database and copy its connection URI. Configure Atlas Network Access to allow the Render service's outbound IP addresses.
3. In Render, choose **New → Blueprint**, connect the repository, and provide `MONGO_URI` when prompted. Keep the generated `JWT_SECRET` private.
4. Wait for the service to deploy, then add the DNS records Render displays for `smart-study.in` at your domain registrar and verify the domain in Render. Render provisions HTTPS after verification.
5. To enable password-reset email, add `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, and `SMTP_FROM_EMAIL` in the Render service environment, then redeploy.

The app intentionally refuses to start in this deployment if MongoDB cannot be reached, rather than silently using temporary in-memory storage. The Render URL remains available while the custom domain's DNS propagates.

## Security notes

- The API refuses to start without a unique `JWT_SECRET` of at least 32 bytes.
- SMTP uses certificate-verified TLS. Keep SMTP credentials and `backend/.env` on the server; never add secrets to frontend files.
- The preview server serves only `frontend/`, rejects path traversal, and adds baseline security headers.
- For public deployment, use HTTPS and configure rate limiting at the reverse proxy. The current browser client keeps its bearer token in `localStorage`; moving it to a `Secure`, `HttpOnly`, `SameSite` cookie is a recommended production hardening step.

## Brand and search visibility

The site logo and favicon are in `frontend/assets/logo.svg`. The site includes a page description, social sharing metadata, and a dynamic `robots.txt`/`sitemap.xml` for deployment. Set `PUBLIC_SITE_URL` to the real HTTPS domain before publishing, then submit that domain and sitemap in Google Search Console or the search engine webmaster tools you use. Search rankings depend on the public domain, useful content, performance, links, and indexing; metadata alone cannot guarantee ranking.

To add demonstration subjects and tasks:

```bash
cd backend
python seed.py
```

## Study session API

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/health` | Check API and database status |
| GET | `/api/sessions` | List study sessions |
| GET | `/api/sessions/{id}` | Read one study session |
| POST | `/api/sessions` | Create a study session |
| PUT | `/api/sessions/{id}` | Update a study session |
| DELETE | `/api/sessions/{id}` | Delete a study session |

Create and update requests use JSON with `subject`, `topic`, `time`, and `duration`. Subject and topic are trimmed and validated for length.
