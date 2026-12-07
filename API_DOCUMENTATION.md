# 🚀 Tron Academy Backend — API & Architecture Documentation

Welcome to the comprehensive developer documentation for the **Tron Academy Backend**. This project is a production-grade Node.js / Express backend powering the Tron Academy ecosystem (mobile, web, and admin dashboards) with live streaming, real-time messaging, payments, quizzes, and course management.

---

## 📋 Table of Contents

1. [Tech Stack & Dependencies](#-tech-stack--dependencies)
2. [Project Directory Structure](#-project-directory-structure)
3. [Environment Configuration (`.env`)](#-environment-configuration-env)
4. [Getting Started & Local Setup](#-getting-started--local-setup)
5. [Authentication & Security Architecture](#-authentication--security-architecture)
6. [Complete REST API Reference](#-complete-rest-api-reference)
   - [Authentication Endpoints (`/api/v1/auth`)](#1-authentication-endpoints-apiv1auth)
   - [User Management (`/api/v1/user`)](#2-user-management-apiv1user)
   - [Course Categories (`/api/v1/category`)](#3-course-categories-apiv1category)
   - [Courses (`/api/v1/course`)](#4-courses-apiv1course)
   - [Instructors (`/api/v1/instructor`)](#5-instructors-apiv1instructor)
   - [Modules (`/api/v1/module`)](#6-modules-apiv1module)
   - [Video Lessons (`/api/v1/video`)](#7-video-lessons-apiv1video)
   - [Communities & Sub-Communities (`/api/v1/community`, `/api/v1/subCommunity`)](#8-communities--sub-communities)
   - [Live Classes & Agora RTC (`/api/v1/class`)](#9-live-classes--agora-rtc-apiv1class)
   - [Chat Rooms & Messaging (`/api/v1/chatRoom`, `/api/v1/messages`)](#10-chat-rooms--messaging)
   - [Quizzes & Leaderboards (`/api/v1/quiz`)](#11-quizzes--leaderboards-apiv1quiz)
   - [Plans & Stripe Payments (`/api/v1/plan`, `/api/v1/payments`)](#12-plans--stripe-payments)
   - [Admin Statistics (`/api/v1/admin`)](#13-admin-statistics-apiv1admin)
7. [Socket.IO Real-time WebSocket Protocol](#-socketio-real-time-websocket-protocol)
8. [Error Handling Standard](#-error-handling-standard)

---

## 🛠 Tech Stack & Dependencies

| Area                   | Technology / Library                      | Description                                    |
| :--------------------- | :---------------------------------------- | :--------------------------------------------- |
| **Runtime**            | Node.js (ES Modules `"type": "module"`)   | Modern JavaScript runtime                      |
| **Framework**          | Express.js v4                             | Web routing, middleware, controllers           |
| **Database**           | MongoDB & Mongoose v8                     | Schema-based object modeling & NoSQL DB        |
| **Realtime / Sockets** | Socket.IO v4                              | Full-duplex WebSocket chat and presence        |
| **Live RTC**           | Agora Access Token (`agora-access-token`) | Dynamic token generation for live classes      |
| **Media Cloud**        | Cloudinary v2 & Multer                    | File uploads, image, voice note & doc storage  |
| **Biometrics & AI**    | `face-api.js` & `canvas`                  | Biometric face verification and attendance     |
| **Payments**           | Stripe v18                                | Payment intent processing & Webhook validation |
| **Validation**         | `express-validator`                       | Request payload schema validation              |
| **Logging**            | Morgan & Winston                          | Request tracing and structured logging         |

---

## 📂 Project Directory Structure

```plaintext
AcademyAppBackend/
├── controllers/          # Business logic for all routes
│   ├── adminController.js
│   ├── authController.js
│   ├── chatRoomController.js
│   ├── classController.js
│   ├── communityController.js
│   ├── courseCategoryController.js
│   ├── courseController.js
│   ├── instructorController.js
│   ├── messageController.js
│   ├── moduleController.js
│   ├── paymentController.js
│   ├── planController.js
│   ├── quizController.js
│   ├── subCommunityController.js
│   ├── userController.js
│   └── videoController.js
├── errors/               # Custom error classes
│   ├── customErrors.js
│   └── index.js
├── middleware/           # Interceptors & validators
│   ├── authenticationMiddleware.js
│   ├── errorHandlerMiddleware.js
│   ├── multerMiddleware.js
│   └── validationMiddleware.js
├── models/               # Mongoose Data Schemas
│   ├── CategoryModel.js
│   ├── ChatRoomModel.js
│   ├── ChatRoomReadModel.js
│   ├── ClassModel.js
│   ├── CommunityModel.js
│   ├── CourseModel.js
│   ├── MessageModel.js
│   ├── ModuleModel.js
│   ├── PaymentModel.js
│   ├── QuizModel.js
│   ├── QuizResultModel.js
│   ├── SubCommunity.js
│   ├── SubscriptionPlanModel.js
│   ├── UserModel.js
│   └── VideoModel.js
├── routes/               # API endpoint definitions
├── socket/               # Socket.IO lifecycle & event listeners
│   └── socket.js
├── utils/                # Utility helpers (JWT, Cloudinary, face-api)
├── views/                # HTML/EJS email templates
├── index.js              # Server entry point
└── package.json          # Manifest & scripts
```

---

## ⚙️ Environment Configuration (`.env`)

Create a `.env` file in the root directory:

```env
PORT=3000
MONGODB_URI=mongodb+srv://<username>:<password>@cluster0.mongodb.net/tronacademy?retryWrites=true&w=majority

# JWT Authentication
JWT_SECRET=your_super_secret_jwt_key
JWT_LIFETIME=1d

# Cloudinary Media Configuration
CLOUDINARY_CLOUDNAME=your_cloudinary_cloud_name
CLOUDINARY_API_KEY=your_cloudinary_api_key
CLOUDINARY_API_SECRET=your_cloudinary_api_secret

# Stripe Payments
STRIPE_SECRET_KEY=sk_test_51...
STRIPE_WEBHOOK_SECRET=whsec_...

# Agora Video Streaming (Live Classes)
AGORA_APP_ID=your_agora_app_id
AGORA_APP_CERTIFICATE=your_agora_certificate

# Nodemailer / SMTP (Email OTPs & Password Reset)
EMAIL_USER=admin@tronacademy.in
EMAIL_PASS=your_email_app_password

# Google OAuth
GOOGLE_CLIENT_ID=your_google_oauth_client_id.apps.googleusercontent.com
```

---

## 🚀 Getting Started & Local Setup

1. **Clone the repository & navigate into it**:

   ```bash
   git clone <repo-url>
   cd AcademyAppBackend
   ```

2. **Install dependencies**:

   ```bash
   npm install
   ```

3. **Start the development server with hot-reload**:
   ```bash
   npm start
   ```
   _The server will connect to MongoDB and listen on `http://localhost:3000`._

---

## 🔒 Authentication & Security Architecture

1. **Authentication Flow**:
   - Authentication is handled via JWT tokens stored in HTTP-Only cookies (`token`) or Authorization Bearer header.
   - `authenticateUser` middleware decodes the JWT and attaches `req.user = { userId, role }`.
2. **Role Authorization**:
   - `isAdmin` middleware enforces `req.user.role === 'admin'`.
3. **CORS Policy**:
   - Whitelisted origins:
     - `http://localhost:5173`, `http://localhost:5174` (Vite dev servers)
     - `https://api.tronacademy.in`, `https://admin.tronacademy.in`, `https://webapp.tronacademy.in`
     - `https://com.org.tron_academy`, `app://com.org.tron_academy` (Mobile Apps)

---

## 📖 Complete REST API Reference

> All routes below are prefixed with `/api/v1`.

### 1. Authentication Endpoints (`/api/v1/auth`)

| Method | Endpoint              | Auth Required | Description                         | Request Body                              |
| :----- | :-------------------- | :-----------: | :---------------------------------- | :---------------------------------------- |
| `POST` | `/register`           |      No       | Register new user account           | `{ "name", "email", "password", "role" }` |
| `POST` | `/login`              |      No       | Login with email & password         | `{ "email", "password" }`                 |
| `POST` | `/verify`             |      Yes      | Verify email OTP code               | `{ "otp" }`                               |
| `POST` | `/resendOtp`          |      No       | Resend email OTP code               | `{ "email" }`                             |
| `POST` | `/logout`             |      No       | Log out user & clear cookie         | None                                      |
| `POST` | `/logoutAdmin`        |      No       | Log out admin & clear cookie        | None                                      |
| `POST` | `/forgotPassword`     |      No       | Send password reset link to email   | `{ "email" }`                             |
| `GET`  | `/resetPassword/:id`  |      No       | Check reset password token validity | Query/Params                              |
| `POST` | `/forgotPassword/:id` |      No       | Set new password via token          | `{ "password" }`                          |
| `POST` | `/googleLogin`        |      No       | Login/Register with Google OAuth    | `{ "token" }`                             |
| `POST` | `/registerFace`       |      Yes      | Save facial recognition descriptor  | `{ "faceDescriptor" }`                    |
| `POST` | `/verifyFace`         |      Yes      | Verify biometric face match         | `{ "faceDescriptor" }`                    |

---

### 2. User Management (`/api/v1/user`)

_All user endpoints require `authenticateUser`._

| Method   | Endpoint             |    Role    | Description                          | Request Body / Params                      |
| :------- | :------------------- | :--------: | :----------------------------------- | :----------------------------------------- |
| `GET`    | `/userInfo`          |    User    | Get current logged-in profile data   | None                                       |
| `POST`   | `/addDetails`        |    User    | Complete user profile onboarding     | `{ "phone", "dob", "qualification", ... }` |
| `PATCH`  | `/updateDetails`     |    User    | Update personal details              | `{ "name", "phone", ... }`                 |
| `PATCH`  | `/updatePic`         |    User    | Upload new avatar                    | `multipart/form-data` (`profilePic`)       |
| `PATCH`  | `/updatePassword`    |    User    | Change account password              | `{ "oldPassword", "newPassword" }`         |
| `PATCH`  | `/saveVideo`         |    User    | Add video to saved/bookmarked list   | `{ "videoId" }`                            |
| `PATCH`  | `/unSaveVideo`       |    User    | Remove video from saved list         | `{ "videoId" }`                            |
| `GET`    | `/getAllSavedVideo`  |    User    | Retrieve user's saved videos         | None                                       |
| `PATCH`  | `/addToHistory`      |    User    | Add or update video playback history | `{ "videoId", "progress" }`                |
| `PATCH`  | `/removeFromHistory` |    User    | Remove item from history             | `{ "videoId" }`                            |
| `PATCH`  | `/clearHistory`      |    User    | Clear entire playback history        | None                                       |
| `GET`    | `/getAllHistory`     |    User    | Get user's video playback history    | None                                       |
| `PATCH`  | `/subscription`      |    User    | Update active subscription plan      | `{ "planId" }`                             |
| `GET`    | `/getAllUser`        |   Admin    | List all registered users in system  | None                                       |
| `DELETE` | `/deleteUser`        | User/Admin | Delete user account                  | `{ "userId" }`                             |

---

### 3. Course Categories (`/api/v1/category`)

| Method   | Endpoint              | Role  | Description                      |
| :------- | :-------------------- | :---: | :------------------------------- |
| `POST`   | `/addCategory`        | Admin | Create a new course category     |
| `GET`    | `/getCategory`        | User  | Retrieve all categories          |
| `GET`    | `/getCategory/:id`    | User  | Retrieve single category details |
| `PATCH`  | `/updateCategory/:id` | Admin | Update category name/description |
| `DELETE` | `/deleteCategory/:id` | Admin | Delete category                  |

---

### 4. Courses (`/api/v1/course`)

| Method   | Endpoint               | Role  | Description                          |
| :------- | :--------------------- | :---: | :----------------------------------- |
| `POST`   | `/addCourse`           | Admin | Create a new course                  |
| `GET`    | `/getCourse`           | User  | Get all published courses            |
| `GET`    | `/getCourse/:id`       | User  | Get course details with syllabus     |
| `PATCH`  | `/updateCourse/:id`    | Admin | Update course metadata               |
| `DELETE` | `/deleteCourse/:id`    | Admin | Delete course                        |
| `GET`    | `/getCourseByCategory` | User  | Query courses by category            |
| `PATCH`  | `/updateEnrollCourse`  | User  | Enroll logged-in user in a course    |
| `GET`    | `/getEnrolledCourse`   | User  | List all courses user is enrolled in |
| `POST`   | `/course-progress`     | User  | Track course completion percentage   |

---

### 5. Instructors (`/api/v1/instructor`)

| Method   | Endpoint                  |    Role    | Description                       |
| :------- | :------------------------ | :--------: | :-------------------------------- |
| `POST`   | `/addInstructor`          |   Admin    | Add new instructor profile        |
| `GET`    | `/getInstructor`          |    User    | List all instructors              |
| `GET`    | `/getInstructor/:id`      |    User    | Get single instructor profile     |
| `PATCH`  | `/updateInstructor/:id`   |   Admin    | Update instructor details         |
| `DELETE` | `/deleteInstructor/:id`   |   Admin    | Remove instructor                 |
| `GET`    | `/getAllEnrolled`         | Instructor | List enrolled students            |
| `GET`    | `/getCoursesByInstructor` | Instructor | List courses taught by instructor |

---

### 6. Modules (`/api/v1/module`)

| Method   | Endpoint             | Role  | Description                           |
| :------- | :------------------- | :---: | :------------------------------------ |
| `POST`   | `/addModule`         | Admin | Add a module/chapter to a course      |
| `GET`    | `/getModule`         | User  | List all modules                      |
| `GET`    | `/getModule/:id`     | User  | Get module by ID                      |
| `PATCH`  | `/updateModule/:id`  | Admin | Update module name or order           |
| `DELETE` | `/deleteModule/:id`  | Admin | Delete module                         |
| `GET`    | `/getModuleByCourse` | User  | Get all modules belonging to a course |

---

### 7. Video Lessons (`/api/v1/video`)

| Method   | Endpoint            | Role  | Description                      |
| :------- | :------------------ | :---: | :------------------------------- |
| `POST`   | `/addVideo`         | Admin | Add video lesson to module       |
| `GET`    | `/getAllVideo`      | User  | List all videos                  |
| `GET`    | `/getVideo/:id`     | User  | Get single video lesson data     |
| `PATCH`  | `/updateVideo/:id`  | Admin | Update video details             |
| `DELETE` | `/deleteVideo/:id`  | Admin | Delete video                     |
| `GET`    | `/getVideoByCourse` | User  | Get all videos in a course       |
| `GET`    | `/getVideoByModule` | User  | Get all videos in a module       |
| `POST`   | `/addComment/:id`   | User  | Post a question/comment on video |

---

### 8. Communities & Sub-Communities

#### Communities (`/api/v1/community`)

| Method   | Endpoint                     | Role  | Description                 |
| :------- | :--------------------------- | :---: | :-------------------------- |
| `POST`   | `/addCommunity`              | Admin | Create high-level community |
| `GET`    | `/getCommunities`            | User  | Get all communities         |
| `GET`    | `/getCommunity/:id`          | User  | Get community details       |
| `PATCH`  | `/updateCommunity/:id`       | Admin | Update community            |
| `DELETE` | `/deleteCommunity/:id`       | Admin | Delete community            |
| `POST`   | `/joinCommunity`             | User  | Join a community            |
| `GET`    | `/getMembersByCommunity/:id` | User  | List community members      |

#### Sub-Communities (`/api/v1/subCommunity`)

| Method   | Endpoint                  | Role  | Description                            |
| :------- | :------------------------ | :---: | :------------------------------------- |
| `POST`   | `/addSubCommunity`        | Admin | Create sub-community under a community |
| `GET`    | `/getAllSubCommunities`   | User  | List all sub-communities               |
| `GET`    | `/getSubCommunity/:id`    | User  | Get single sub-community               |
| `PATCH`  | `/updateSubCommunity/:id` | Admin | Update sub-community                   |
| `DELETE` | `/deleteSubCommunity/:id` | Admin | Delete sub-community                   |

---

### 9. Live Classes & Agora RTC (`/api/v1/class`)

| Method   | Endpoint                |       Role       | Description                                         |
| :------- | :---------------------- | :--------------: | :-------------------------------------------------- |
| `POST`   | `/addClass`             | Instructor/Admin | Schedule a live interactive class                   |
| `GET`    | `/getAllClass`          |       User       | List all upcoming/active classes                    |
| `GET`    | `/getClassByInstructor` |    Instructor    | List classes created by current instructor          |
| `GET`    | `/studentClasses`       |     Student      | List scheduled classes for student                  |
| `PATCH`  | `/updateClass/:id`      |    Instructor    | Modify class schedule or info                       |
| `GET`    | `/getAllClass/:id`      |       User       | Get live class details                              |
| `DELETE` | `/deleteClass/:id`      |    Instructor    | Cancel live class                                   |
| `POST`   | `/startClass/:id`       |    Instructor    | Start class session & get Agora Publisher RTC Token |
| `POST`   | `/joinClass/:id`        |     Student      | Join class & get Agora Subscriber RTC Token         |
| `POST`   | `/endClass/:id`         |    Instructor    | End live session                                    |

---

### 10. Chat Rooms & Messaging

#### Chat Rooms (`/api/v1/chatRoom`)

| Method   | Endpoint                 | Role  | Description                              |
| :------- | :----------------------- | :---: | :--------------------------------------- |
| `POST`   | `/addChatRoom`           | Admin | Create channel/chat room                 |
| `GET`    | `/getAllChatRoom`        | User  | List all chat rooms                      |
| `PATCH`  | `/updateAllChatRoom/:id` | Admin | Update chat room info                    |
| `GET`    | `/getSingleChatRoom/:id` | User  | Get single chat room                     |
| `DELETE` | `/deleteChatRoom/:id`    | Admin | Delete chat room                         |
| `GET`    | `/byCommunity`           | User  | Filter chat rooms by community ID        |
| `GET`    | `/bySubCommunity`        | User  | Filter chat rooms by sub-community ID    |
| `GET`    | `/unreadCounts`          | User  | Get unread message count badges per room |

#### Messages (`/api/v1/messages`)

| Method | Endpoint       | Role | Description                           |
| :----- | :------------- | :--: | :------------------------------------ |
| `GET`  | `/:chatRoomId` | User | Fetch message history for a chat room |

---

### 11. Quizzes & Leaderboards (`/api/v1/quiz`)

| Method   | Endpoint                 | Role  | Description                                |
| :------- | :----------------------- | :---: | :----------------------------------------- |
| `POST`   | `/addQuiz`               | Admin | Create a quiz for a module                 |
| `GET`    | `/getAllQuiz`            | User  | List all quizzes                           |
| `GET`    | `/getQuiz/:id`           | User  | Get single quiz by ID                      |
| `PATCH`  | `/updateQuiz/:id`        | Admin | Update quiz questions and choices          |
| `DELETE` | `/deleteQuiz/:id`        | Admin | Delete quiz                                |
| `GET`    | `/quizByCourse`          | User  | Get all quizzes in a course                |
| `GET`    | `/quizByModule`          | User  | Get quiz for specific module               |
| `POST`   | `/calculateScore/:id`    | User  | Evaluate answer submissions                |
| `POST`   | `/saveResult`            | User  | Save student's quiz attempt record         |
| `GET`    | `/courseScore`           | User  | Get total user score for a course          |
| `GET`    | `/getLeaderBoard`        | User  | Get course-specific leaderboard rankings   |
| `GET`    | `/getOverAllLeaderBoard` | User  | Get global academy leaderboard rankings    |
| `GET`    | `/checkSubmission`       | User  | Check if user has submitted quiz           |
| `GET`    | `/getStatus`             | User  | Get completion status of quizzes in module |

---

### 12. Plans & Stripe Payments

#### Subscription Plans (`/api/v1/plan`)

| Method   | Endpoint |  Role  | Description                           |
| :------- | :------- | :----: | :------------------------------------ |
| `POST`   | `/`      | Admin  | Create a new subscription tier        |
| `GET`    | `/`      | Public | List all available subscription tiers |
| `GET`    | `/:id`   | Public | Get single plan details               |
| `PATCH`  | `/:id`   | Admin  | Update subscription tier              |
| `DELETE` | `/:id`   | Admin  | Delete plan                           |

#### Payments (`/api/v1/payments`)

| Method | Endpoint                 |  Role  | Description                                   |
| :----- | :----------------------- | :----: | :-------------------------------------------- |
| `POST` | `/create-payment-intent` |  User  | Create Stripe payment intent for checkout     |
| `POST` | `/payment-success`       |  User  | Confirm payment & activate plan               |
| `POST` | `/webhook`               | Stripe | Raw binary webhook endpoint for Stripe events |

---

### 13. Admin Statistics (`/api/v1/admin`)

| Method | Endpoint    | Role  | Description                                                |
| :----- | :---------- | :---: | :--------------------------------------------------------- |
| `GET`  | `/getUsers` | Admin | Overview statistics on active users, signups & enrollments |

---

## ⚡ Socket.IO Real-time WebSocket Protocol

Connect to the Socket.IO server at root URL:

```javascript
import { io } from "socket.io-client";

const socket = io("https://api.tronacademy.in", {
  withCredentials: true,
});
```

### 📡 Client Emit Events (Sent by Frontend)

1. **Join Chat Room**:
   ```javascript
   socket.emit("joinChatRoom", {
     chatRoomId: "64f1a2b3c...",
     userId: "64e09f87a...",
   });
   ```
2. **Subscribe Rooms for Background Badges**:
   ```javascript
   socket.emit("subscribeRooms", ["room_id_1", "room_id_2"]);
   ```
3. **Mark Room as Read**:
   ```javascript
   socket.emit("markAsRead", {
     chatRoomId: "64f1a2b3c...",
     userId: "64e09f87a...",
     lastMessageId: "64f1a999c...",
   });
   ```
4. **Send Text Message**:
   ```javascript
   socket.emit("sendMessage", {
     chatRoomId: "64f1a2b3c...",
     user: "64e09f87a...",
     message: "Hello world!",
   });
   ```
5. **Send Image**:
   ```javascript
   socket.emit("sendImage", {
     chatRoomId: "64f1a2b3c...",
     user: "64e09f87a...",
     imageBuffer: arrayBuffer,
     imageName: "photo.jpg",
   });
   ```
6. **Send Voice Note**:
   ```javascript
   socket.emit("sendVoice", {
     chatRoomId: "64f1a2b3c...",
     user: "64e09f87a...",
     audioBuffer: arrayBuffer,
     audioName: "voice.m4a",
   });
   ```
7. **Send Document / File**:
   ```javascript
   socket.emit("sendFile", {
     chatRoomId: "64f1a2b3c...",
     user: "64e09f87a...",
     fileBuffer: arrayBuffer,
     fileName: "syllabus.pdf",
     mimeType: "application/pdf",
   });
   ```

### 📥 Server Listen Events (Received by Frontend)

1. **`previousMessages`**:
   ```javascript
   socket.on("previousMessages", ({ messages, lastReadMessageId }) => {
     console.log("Chat history:", messages);
   });
   ```
2. **`receiveMessage`**:
   ```javascript
   socket.on("receiveMessage", (messageObject) => {
     // messageObject: { _id, user, message, type, imageUrl, audioUrl, fileUrl, timestamp }
     console.log("New incoming message:", messageObject);
   });
   ```
3. **`error`**:
   ```javascript
   socket.on("error", (errorMessage) => {
     console.error("Socket error:", errorMessage);
   });
   ```

---

## ⚠️ Error Handling Standard

When an error occurs, the server responds with a uniform JSON format:

```json
{
  "message": "Validation failed / Unauthorized access / Resource not found",
  "status": 400
}
```

### Standard HTTP Status Codes

| Code               | Name           | Scenario                                  |
| :----------------- | :------------- | :---------------------------------------- |
| `200 OK`           | Success        | Successful GET / PATCH operation          |
| `201 Created`      | Created        | Resource successfully created             |
| `400 Bad Request`  | Bad Request    | Validation error or missing parameters    |
| `401 Unauthorized` | Unauthorized   | Invalid or expired JWT token              |
| `403 Forbidden`    | Forbidden      | Insufficient permissions (requires Admin) |
| `404 Not Found`    | Not Found      | Route or database ID does not exist       |
| `500 Server Error` | Internal Error | Unexpected runtime failure                |

---

_Documentation maintained for Tron Academy Backend. For updates or additions, revise the respective route controllers and update this file._
