const mongoose = require("mongoose");

const todoSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  text: {
    type: String,
    required: [true, "Please add todo text"],
    trim: true,
  },
  completed: {
    type: Boolean,
    default: false,
  },
  date: {
    type: String, // Format: YYYY-MM-DD
    required: true,
  },
  deadline: {
    type: String, // Optional deadline date: YYYY-MM-DD
    required: false,
    default: null,
  },
  isOverdue: {
    type: Boolean,
    default: false,
  },
  deleted: {
    type: Boolean,
    default: false,
  },
  deletedAt: {
    type: Date,
    default: null,
  },
  calendarEventId: {
    type: String,
    default: null,
  },
  // Reminder forwarded from the template / add form. Fires in-app (browser)
  // and, when Google Calendar is connected, as a calendar popup.
  reminderMinutes: {
    type: Number,
    default: 0, // 0 = no reminder
  },
  reminderTime: {
    type: String,
    default: "09:00", // HH:MM on the todo's date/deadline
  },
  notificationsEnabled: {
    type: Boolean,
    default: false,
  },
  missed: {
    type: Boolean,
    default: false,
  },
  missedAt: {
    type: Date,
    default: null,
  },
  sortOrder: {
    type: Number,
    default: 0,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

// Index for fast user + date queries
todoSchema.index({ user: 1, date: 1 });
todoSchema.index({ user: 1, completed: 1 });

module.exports = mongoose.model("Todo", todoSchema);
