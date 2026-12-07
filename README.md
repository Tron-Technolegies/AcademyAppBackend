# 🎓 Tron Academy Backend

Backend REST API and real-time WebSocket server powering the **Tron Academy** platform.

---

## 📑 Documentation

The complete, detailed API reference, setup guides, and WebSocket event documentation are available in:

👉 **[API_DOCUMENTATION.md](./API_DOCUMENTATION.md)**

---

## ⚡ Quick Start

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment
Create a `.env` file in the root folder with:
```env
PORT=3000
MONGODB_URI=mongodb+srv://...
JWT_SECRET=your_secret_key
CLOUDINARY_CLOUDNAME=...
CLOUDINARY_API_KEY=...
CLOUDINARY_API_SECRET=...
STRIPE_SECRET_KEY=...
STRIPE_WEBHOOK_SECRET=...
AGORA_APP_ID=...
AGORA_APP_CERTIFICATE=...
EMAIL_USER=...
EMAIL_PASS=...
```

### 3. Run Development Server
```bash
npm start
```
Server runs on `http://localhost:3000`.

---

## 🚀 Key Modules
* **Auth**: JWT session management, OTP emails, Face Recognition (`face-api.js`), Google OAuth.
* **Courses & Learning**: Categories, Modules, Video Lessons, Course Progress.
* **Realtime Chat**: Socket.IO powered messaging with text, voice notes, images, and documents.
* **Live Classes**: Interactive live streaming powered by Agora RTC.
* **Assessments**: Quizzes, auto-scoring, course-level & global leaderboards.
* **Payments**: Subscription plans and Stripe checkout with webhooks.
