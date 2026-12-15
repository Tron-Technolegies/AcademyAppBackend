import { BadRequestError, NotFoundError } from "../errors/customErrors.js";
import Quiz from "../models/QuizModel.js";
import QuizResult from "../models/QuizResultModel.js";

const escapeRegex = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Each question counts ONCE, even if the same questionId is sent many times.
const countCorrect = (quiz, userAnswers) => {
  if (!Array.isArray(userAnswers)) throw new BadRequestError("userAnswers must be an array");

  const answerByQuestion = new Map(userAnswers.map((a) => [String(a?.questionId), a?.answer]));
  let correct = 0;
  for (const question of quiz.questions) {
    if (
      answerByQuestion.has(question._id.toString()) &&
      question.answer === answerByQuestion.get(question._id.toString())
    ) {
      correct++;
    }
  }
  return correct;
};

// Students must not receive `questions[].answer`.
// (Set EXPOSE_QUIZ_ANSWERS=true in .env if the Flutter app really needs them client-side.)
const withoutAnswers = (quizOrQuizzes, role) => {
  if (role === "admin" || role === "teacher" || process.env.EXPOSE_QUIZ_ANSWERS === "true")
    return quizOrQuizzes;
  const strip = (quiz) => {
    const obj = typeof quiz?.toObject === "function" ? quiz.toObject() : { ...quiz };
    if (Array.isArray(obj.questions)) {
      obj.questions = obj.questions.map(({ answer, ...rest }) => rest);
    }
    return obj;
  };
  return Array.isArray(quizOrQuizzes) ? quizOrQuizzes.map(strip) : strip(quizOrQuizzes);
};

export const addQuiz = async (req, res) => {
  const { name, time, courseCategory, relatedCourse, relatedModule, questions } = req.body;

  const newQuiz = new Quiz({
    name,
    time,
    courseCategory,
    relatedCourse,
    relatedModule,
    questions,
  });

  await newQuiz.save();
  res.status(201).json({ message: "Successfully created" });
};

export const getAllQuiz = async (req, res) => {
  const { search = "" } = req.query;
  const filter = search ? { name: { $regex: escapeRegex(search), $options: "i" } } : {};
  const quiz = await Quiz.find(filter)
    .populate("relatedCourse", "courseName")
    .populate("relatedModule", "moduleName")
    .populate("courseCategory", "categoryName");
  res.status(200).json(withoutAnswers(quiz, req.user.role));
};

export const updateQuiz = async (req, res) => {
  const { name, time, courseCategory, relatedCourse, relatedModule, questions } = req.body;
  const { id } = req.params;
  const quiz = await Quiz.findById(id);
  if (!quiz) throw new NotFoundError("Quiz not found");

  quiz.name = name;
  quiz.time = time;
  quiz.courseCategory = courseCategory;
  quiz.relatedCourse = relatedCourse;
  quiz.relatedModule = relatedModule;
  quiz.questions = questions;

  await quiz.save();
  res.status(200).json({ message: "Quiz updated successfully" });
};

export const getSingleQuiz = async (req, res) => {
  const { id } = req.params;
  const quiz = await Quiz.findById(id)
    .populate("relatedCourse")
    .populate("relatedModule")
    .populate("courseCategory");
  if (!quiz) throw new NotFoundError("quizzes not found");
  res.status(200).json(withoutAnswers(quiz, req.user.role));
};

export const deleteQuiz = async (req, res) => {
  const { id } = req.params;
  const quiz = await Quiz.findByIdAndDelete(id);
  if (!quiz) throw new NotFoundError("no quiz found");
  res.status(200).json({ message: "quiz deleted successfully" });
};

export const getQuizByCourse = async (req, res) => {
  const { courseId } = req.query;
  const quizzes = await Quiz.find({ relatedCourse: courseId });
  res.status(200).json(withoutAnswers(quizzes, req.user.role));
};

export const getQuizByModule = async (req, res) => {
  const { moduleId } = req.query;
  const quizzes = await Quiz.find({ relatedModule: moduleId });
  res.status(200).json(withoutAnswers(quizzes, req.user.role));
};

export const calculateQuizScore = async (req, res) => {
  const { id } = req.params; //quiz id
  const { userAnswers } = req.body;

  const quiz = await Quiz.findById(id);
  if (!quiz) throw new NotFoundError("Quiz not found");

  const correctAnswers = countCorrect(quiz, userAnswers);
  const totalQuestions = quiz.questions.length;
  const scorePercentage = totalQuestions > 0 ? (correctAnswers / totalQuestions) * 100 : 0;

  res.status(200).json({ correctAnswers, totalQuestions, scorePercentage });
};

export const submitQuizResult = async (req, res) => {
  const { quizId, userAnswers, timeTaken } = req.body;
  const userId = req.user.userId;

  const ALREADY_SUBMITTED = "You have already submitted this quiz. Only one attempt is allowed.";

  // Check if user already attempted this quiz
  const alreadySubmitted = await QuizResult.findOne({ user: userId, quiz: quizId });
  if (alreadySubmitted) {
    return res.status(400).json({ message: ALREADY_SUBMITTED });
  }

  // Fetch quiz with correct answers
  const quiz = await Quiz.findById(quizId);
  if (!quiz) throw new NotFoundError("Quiz not found");

  const correctAnswers = countCorrect(quiz, userAnswers);
  const totalQuestions = quiz.questions.length;
  const safeTime = Math.max(Number(timeTaken) || 0, 0);

  const newQuizResult = new QuizResult({
    user: userId,
    quiz: quizId,
    score: correctAnswers,
    totalQuestions,
    timeTaken: safeTime,
  });

  try {
    await newQuizResult.save();
  } catch (error) {
    // two requests at the same instant: the unique index (user + quiz) rejects the 2nd one
    if (error.code === 11000) return res.status(400).json({ message: ALREADY_SUBMITTED });
    throw error;
  }

  res.status(201).json({
    message: "Quiz submitted successfully",
    score: correctAnswers,
    totalQuestions,
    resultId: newQuizResult._id,
  });
};

export const calculateCourseScore = async (req, res) => {
  const { courseId } = req.query;
  const userId = req.user.userId;

  // Find all quizzes related to the course (includes all modules)
  const quizzes = await Quiz.find({ relatedCourse: courseId });
  if (!quizzes.length) {
    throw new NotFoundError("No quizzes found for this course");
  }

  const quizIds = quizzes.map((q) => q._id);

  const quizResults = await QuizResult.find({
    user: userId,
    quiz: { $in: quizIds },
  });

  let totalCorrectAnswers = 0;
  let totalQuestionsAttempted = 0;

  quizResults.forEach((result) => {
    totalCorrectAnswers += result.score;
    totalQuestionsAttempted += result.totalQuestions;
  });

  const overallScorePercentage =
    totalQuestionsAttempted > 0 ? (totalCorrectAnswers / totalQuestionsAttempted) * 100 : 0;

  res.status(200).json({
    courseId,
    totalCorrectAnswers,
    totalQuestionsAttempted,
    overallScorePercentage,
  });
};

export const checkQuizSubmission = async (req, res) => {
  const { quizId } = req.query;
  const userId = req.user.userId;

  const quizResult = await QuizResult.findOne({
    user: userId,
    quiz: quizId,
  });

  res.status(200).json({
    hasSubmitted: !!quizResult,
    message: quizResult ? "Quiz already submitted" : "Quiz not yet submitted",
  });
};

export const getCourseLeaderboard = async (req, res) => {
  const { courseId } = req.query;

  // Step 1: Find all quizzes for the course
  const quizzes = await Quiz.find({ relatedCourse: courseId });
  if (!quizzes.length) throw new NotFoundError("No quizzes found for this course");

  const quizIds = quizzes.map((quiz) => quiz._id);

  // Step 2: Get all results for those quizzes
  const results = await QuizResult.find({ quiz: { $in: quizIds } }).populate(
    "user",
    "firstName lastName profilePicUrl",
  );

  if (!results.length) {
    return res.status(404).json({ message: "No quiz results for this course" });
  }

  // Step 3: Aggregate scores and timeTaken by user
  const userScores = {};
  results.forEach((result) => {
    if (!result.user) return; // deleted user => populate() gives null
    const userId = result.user._id.toString();
    if (!userScores[userId]) {
      userScores[userId] = {
        user: result.user,
        totalScore: 0,
        totalQuestions: 0,
        totalTimeTaken: 0,
        attempts: 0,
      };
    }
    userScores[userId].totalScore += result.score;
    userScores[userId].totalQuestions += result.totalQuestions;
    userScores[userId].totalTimeTaken += result.timeTaken || 0;
    userScores[userId].attempts += 1;
  });

  // Step 4: Calculate weighted score and prepare leaderboard array
  let leaderboard = Object.values(userScores).map((entry) => {
    const accuracy = entry.totalQuestions > 0 ? entry.totalScore / entry.totalQuestions : 0;
    const weightedScore = accuracy * Math.log(entry.totalQuestions + 1);
    const avgTimeTaken = entry.attempts > 0 ? entry.totalTimeTaken / entry.attempts : 0;

    return {
      user: entry.user,
      score: entry.totalScore,
      total: entry.totalQuestions,
      accuracy: (accuracy * 100).toFixed(2),
      avgTimeTaken: avgTimeTaken.toFixed(2),
      weightedScore,
    };
  });

  // Step 5: Sort leaderboard by weightedScore
  leaderboard.sort((a, b) => b.weightedScore - a.weightedScore);

  // Step 6: Assign rank and clean up
  leaderboard = leaderboard.map(({ weightedScore, ...entry }, index) => ({
    ...entry,
    rank: index + 1,
  }));

  // Step 7: Separate top 3
  const top3 = leaderboard.slice(0, 3);

  // Step 8: Send both top3 and full leaderboard
  res.status(200).json({
    courseId,
    top3,
    leaderboard, // full list, includes top 3
  });
};

export const getQuizzesByModuleStatus = async (req, res) => {
  const userId = req.user.userId;
  const { moduleId } = req.query;

  if (!moduleId) return res.status(400).json({ message: "moduleId is required" });

  // Fetch all quizzes for the given module
  const allQuizzes = await Quiz.find({ relatedModule: moduleId })
    .populate("relatedCourse", "courseName")
    .populate("relatedModule", "moduleName")
    .populate("courseCategory", "categoryName");

  if (!allQuizzes) throw new NotFoundError("No quizzes found for this module");

  // Fetch quiz results for the user in this module
  const completedResults = await QuizResult.find({ user: userId }).populate({
    path: "quiz",
    match: { relatedModule: moduleId },
  });

  // Filter out quiz results with no quiz (null due to mismatch in match)
  const filteredResults = completedResults.filter((result) => result.quiz !== null);

  const completedQuizIds = filteredResults.map((result) => result.quiz._id.toString());

  const completedQuizzes = filteredResults.map((result) => ({
    quiz: result.quiz,
    score: result.score,
    totalQuestions: result.totalQuestions,
    timeTaken: result.timeTaken,
    resultId: result._id,
  }));

  const incompleteQuizzes = allQuizzes.filter(
    (quiz) => !completedQuizIds.includes(quiz._id.toString()),
  );

  res.status(200).json({
    completedQuizzes: completedQuizzes.map((item) => ({
      ...item,
      quiz: withoutAnswers(item.quiz, req.user.role),
    })),
    incompleteQuizzes: withoutAnswers(incompleteQuizzes, req.user.role),
  });
};

export const getLeaderboard = async (req, res) => {
  // An empty leaderboard is a normal state (nobody has taken a quiz yet), not a 404.
  const results = await QuizResult.find({}).populate("user", "firstName lastName profilePicUrl");

  const now = new Date();

  // Start of Day
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  // Start of Week (Monday)
  const weekStart = new Date(now);
  const day = weekStart.getDay(); // Sunday = 0, Monday = 1...
  const diffToMonday = (day + 6) % 7;
  weekStart.setDate(now.getDate() - diffToMonday);
  weekStart.setHours(0, 0, 0, 0);

  // Start of Month
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  const daily = generateScopedLeaderboard(results.filter((r) => r.createdAt >= dayStart));
  const weekly = generateScopedLeaderboard(results.filter((r) => r.createdAt >= weekStart));
  const monthly = generateScopedLeaderboard(results.filter((r) => r.createdAt >= monthStart));

  res.status(200).json({
    daily: { top3: daily.slice(0, 3), leaderboard: daily },
    weekly: { top3: weekly.slice(0, 3), leaderboard: weekly },
    monthly: { top3: monthly.slice(0, 3), leaderboard: monthly },
  });
};

const generateScopedLeaderboard = (results) => {
  const userScores = {};

  results.forEach((result) => {
    if (!result.user) return; // deleted users used to crash the whole leaderboard
    const userId = result.user._id.toString();
    if (!userScores[userId]) {
      userScores[userId] = {
        user: result.user,
        totalScore: 0,
        totalQuestions: 0,
        totalTimeTaken: 0,
        attempts: 0,
      };
    }
    userScores[userId].totalScore += result.score;
    userScores[userId].totalQuestions += result.totalQuestions;
    userScores[userId].totalTimeTaken += result.timeTaken || 0;
    userScores[userId].attempts += 1;
  });

  let leaderboard = Object.values(userScores).map((entry) => {
    const accuracy = entry.totalQuestions > 0 ? entry.totalScore / entry.totalQuestions : 0;
    const weightedScore = accuracy * Math.log(entry.totalQuestions + 1);
    const averageTime = entry.attempts > 0 ? entry.totalTimeTaken / entry.attempts : 0;

    return {
      user: entry.user,
      score: entry.totalScore,
      total: entry.totalQuestions,
      accuracy: (accuracy * 100).toFixed(2),
      averageTime: averageTime.toFixed(2),
      weightedScore,
      avgNumeric: averageTime, // numeric copy used only for sorting
    };
  });

  // higher weighted score first; tie => shorter average time (numbers, not "12.50" strings)
  leaderboard.sort((a, b) => {
    if (b.weightedScore === a.weightedScore) {
      return a.avgNumeric - b.avgNumeric;
    }
    return b.weightedScore - a.weightedScore;
  });

  return leaderboard.map((entry, index) => {
    const { weightedScore, avgNumeric, ...rest } = entry;
    return { ...rest, rank: index + 1 };
  });
};
