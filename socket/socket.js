import express from "express";
import http from "http";
import path from "path";
import mongoose from "mongoose";
import { Server } from "socket.io";
import Message from "../models/MessageModel.js";
import ChatRoomRead from "../models/ChatRoomReadModel.js";
import uploadToCloudinary from "../utils/cloudinaryUtils.js";
import { verifyJWT } from "../utils/jwtUtils.js";
import allowedOrigins from "../config/allowedOrigins.js";

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_TEXT_LENGTH = 5000;
const HISTORY_LIMIT = 500; // newest N messages are sent when a room is opened

// Only these user fields are sent to other people in the room.
const PUBLIC_USER_FIELDS = "firstName lastName profilePicUrl role";

const isId = (value) => mongoose.isValidObjectId(value);

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: { origin: allowedOrigins, credentials: true, methods: ["GET", "POST"] },
  maxHttpBufferSize: MAX_FILE_BYTES + 1024 * 1024,
});

// ---------- authentication ----------
// token from socket.handshake.auth.token, an Authorization header, or the `token` cookie.
// valid token -> real user known; no token -> allowed unless SOCKET_REQUIRE_AUTH === "true"
const readCookie = (header = "", name) => {
  const part = header.split(";").find((c) => c.trim().startsWith(`${name}=`));
  return part ? decodeURIComponent(part.split("=")[1].trim()) : null;
};

io.use((socket, next) => {
  const { handshake } = socket;
  const token =
    handshake.auth?.token ||
    handshake.headers.authorization?.split(" ")[1] ||
    readCookie(handshake.headers.cookie, "token");

  if (token) {
    try {
      socket.data.userId = String(verifyJWT(token).userId);
    } catch {
      return next(new Error("Invalid Authorization"));
    }
  } else if (process.env.SOCKET_REQUIRE_AUTH === "true") {
    return next(new Error("Authentication required"));
  }
  next();
});

// the authenticated user wins over whatever the client claims
const resolveUser = (socket, claimedUser) => {
  const userId = socket.data.userId || claimedUser;
  if (!isId(userId)) throw new Error("Invalid user");
  return userId;
};

const safeName = (name = "file") =>
  path
    .basename(String(name))
    .replace(/[^\w.\- ]/g, "_")
    .slice(0, 120) || "file";

const toBuffer = (raw) => {
  const buffer = Buffer.from(raw);
  if (!buffer.length) throw new Error("Empty file");
  if (buffer.length > MAX_FILE_BYTES) throw new Error("File too large (max 10 MB)");
  return buffer;
};

io.on("connection", (socket) => {
  console.log("a user connected: ", socket.id);

  // wraps a handler so one bad payload can never crash the server
  const on = (event, errorMessage, handler) => {
    socket.on(event, async (data = {}, ...rest) => {
      try {
        await handler(data || {}, ...rest);
      } catch (error) {
        console.error(`Error in ${event}:`, error.message);
        socket.emit("error", errorMessage);
      }
    });
  };

  // saves + broadcasts one message (shared by text / image / voice / file)
  const publish = async (chatRoomId, fields, payloadExtra = {}) => {
    const message = new Message({ chatRoomId, ...fields });
    await message.save();
    await message.populate("user", PUBLIC_USER_FIELDS);

    io.to(String(chatRoomId)).emit("receiveMessage", {
      _id: message._id,
      user: message.user,
      type: fields.type,
      timestamp: message.createdAt,
      ...payloadExtra,
    });
  };

  on("joinChatRoom", "Failed to join chat room", async ({ chatRoomId, userId }) => {
    if (!isId(chatRoomId)) throw new Error("Invalid chatRoomId");
    socket.join(String(chatRoomId));

    const latest = await Message.find({ chatRoomId })
      .populate("user", PUBLIC_USER_FIELDS)
      .sort({ createdAt: -1, _id: -1 })
      .limit(HISTORY_LIMIT);
    const messages = latest.reverse(); // oldest -> newest like before

    const readerId = socket.data.userId || userId;
    const readRecord = isId(readerId)
      ? await ChatRoomRead.findOne({ userId: readerId, chatRoomId })
      : null;

    socket.emit("previousMessages", {
      messages,
      lastReadMessageId: readRecord?.lastReadMessageId?.toString() || null,
    });
  });

  socket.on("subscribeRooms", (chatRoomIds = []) => {
    if (!Array.isArray(chatRoomIds)) return;
    chatRoomIds.filter(isId).forEach((id) => socket.join(String(id)));
  });

  socket.on("unsubscribeRooms", (chatRoomIds = []) => {
    if (!Array.isArray(chatRoomIds)) return;
    chatRoomIds.filter(isId).forEach((id) => socket.leave(String(id)));
  });

  on("markAsRead", "Failed to mark as read", async ({ chatRoomId, userId, lastMessageId }) => {
    const readerId = socket.data.userId || userId;
    if (!isId(chatRoomId) || !isId(readerId) || !isId(lastMessageId)) return;

    await ChatRoomRead.findOneAndUpdate(
      { userId: readerId, chatRoomId },
      { lastReadMessageId: lastMessageId, lastReadAt: new Date() },
      { upsert: true },
    );
  });

  on("sendMessage", "Failed to send message", async ({ chatRoomId, user, message }) => {
    if (!isId(chatRoomId)) throw new Error("Invalid chatRoomId");
    const text = String(message ?? "").trim();
    if (!text) throw new Error("Empty message");
    if (text.length > MAX_TEXT_LENGTH) throw new Error("Message too long");

    await publish(
      chatRoomId,
      { user: resolveUser(socket, user), message: text, type: "text" },
      { message: text },
    );
  });

  on("sendImage", "Failed to send image", async ({ chatRoomId, user, imageBuffer, imageName }) => {
    if (!isId(chatRoomId)) throw new Error("Invalid chatRoomId");
    const name = safeName(imageName);
    const result = await uploadToCloudinary(toBuffer(imageBuffer), "image", "chat_media", {
      public_id: `${Date.now()}_${name}`,
    });
    await publish(
      chatRoomId,
      { user: resolveUser(socket, user), imageUrl: result.secure_url, type: "image" },
      { imageUrl: result.secure_url },
    );
  });

  on(
    "sendVoice",
    "Failed to send voice message",
    async ({ chatRoomId, user, audioBuffer, audioName }) => {
      if (!isId(chatRoomId)) throw new Error("Invalid chatRoomId");
      const name = safeName(audioName);
      const result = await uploadToCloudinary(toBuffer(audioBuffer), "video", "chat_media", {
        public_id: `${Date.now()}_${name}`, // Cloudinary stores audio under resource_type "video"
      });
      await publish(
        chatRoomId,
        { user: resolveUser(socket, user), audioUrl: result.secure_url, type: "audio" },
        { audioUrl: result.secure_url },
      );
    },
  );

  on("sendFile", "Failed to upload file", async ({ chatRoomId, user, fileBuffer, fileName }) => {
    if (!isId(chatRoomId)) throw new Error("Invalid chatRoomId");
    const name = safeName(fileName);
    const result = await uploadToCloudinary(toBuffer(fileBuffer), "raw", "chat_media", {
      public_id: `${Date.now()}_${name}`,
      access_mode: "public",
    });
    await publish(
      chatRoomId,
      { user: resolveUser(socket, user), fileUrl: result.secure_url, fileName: name, type: "file" },
      { fileUrl: result.secure_url, fileName: name },
    );
  });

  socket.on("disconnect", () => {
    console.log("user disconnected: ", socket.id);
  });
});

export { app, io, server };
