import axios from "axios";

// Extract YouTube Video ID from URL
export const getYouTubeVideoId = (url) => {
  if (!url) return null;
  const regex =
    /(?:youtube(?:-nocookie)?\.com\/(?:.*(?:v=|\/(embed|shorts)\/)|v\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/;
  const match = String(url).match(regex);
  return match ? match[2] || match[1] : null;
};

// Convert YouTube ISO 8601 duration (PT15M33S) to "15:33" / "1:02:03"
export const parseISODuration = (isoDuration) => {
  const match =
    typeof isoDuration === "string"
      ? isoDuration.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/)
      : null;
  if (!match) return null;

  const hours = parseInt(match[1] || 0, 10);
  const minutes = parseInt(match[2] || 0, 10);
  const seconds = parseInt(match[3] || 0, 10);
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
    : `${minutes}:${String(seconds).padStart(2, "0")}`;
};

// Fetch video duration from YouTube Data API. Returns null if the video is private/deleted/not found.
export const getYouTubeVideoDuration = async (videoId) => {
  const API_KEY = process.env.YOUTUBE_API_KEY;
  if (!API_KEY) throw new Error("YOUTUBE_API_KEY is not configured");

  const response = await axios.get("https://www.googleapis.com/youtube/v3/videos", {
    params: { id: videoId, part: "contentDetails", key: API_KEY },
    timeout: 8000,
  });
  return response.data?.items?.[0]?.contentDetails?.duration ?? null;
};
