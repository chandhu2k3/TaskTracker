// Reminder forwarding regression checks (no DB connection needed).
// Run: node test-reminders.js
const assert = require("node:assert");
const Todo = require("./models/Todo");
const Task = require("./models/Task");

let passed = 0;
const ok = (name, fn) => {
  try {
    fn();
    passed += 1;
    console.log(`PASS ${name}`);
  } catch (e) {
    console.error(`FAIL ${name}: ${e.message}`);
    process.exitCode = 1;
  }
};

const baseTodo = () => new Todo({ user: "507f1f77bcf86cd799439011", text: "x", date: "2026-12-12" });

// 1. Backward compatible defaults — existing todos keep working with no reminder.
ok("todo reminder defaults are inert", () => {
  const t = baseTodo();
  assert.strictEqual(t.reminderMinutes, 0);
  assert.strictEqual(t.reminderTime, "09:00");
  assert.strictEqual(t.notificationsEnabled, false);
});

// 2. A forwarded reminder is stored on the todo itself.
ok("todo stores forwarded reminder", () => {
  const t = baseTodo();
  t.reminderMinutes = 15;
  t.reminderTime = "08:30";
  t.notificationsEnabled = t.reminderMinutes > 0;
  assert.strictEqual(t.reminderMinutes, 15);
  assert.strictEqual(t.reminderTime, "08:30");
  assert.strictEqual(t.notificationsEnabled, true);
});

// 3. Todo defaults reminderTime to 09:00 when the template omitted it.
ok("todo reminderTime falls back to 09:00", () => {
  const t = new Todo({ user: "507f1f77bcf86cd799439011", text: "x", date: "2026-12-12", reminderMinutes: 30 });
  assert.strictEqual(t.reminderTime, "09:00");
});

// 4. Task notification fields exist and default safely.
ok("task notification defaults", () => {
  const task = new Task({ user: "507f1f77bcf86cd799439011", name: "x", category: "Study", date: new Date(), day: "monday" });
  assert.strictEqual(task.notificationsEnabled, false);
  assert.strictEqual(task.notificationTime, 30);
});

// 5. Forwarded task reminder enables the in-app trigger.
ok("task receives forwarded reminder", () => {
  const task = new Task({ user: "507f1f77bcf86cd799439011", name: "x", category: "Study", date: new Date(), day: "monday" });
  task.notificationsEnabled = true;
  task.notificationTime = 15;
  assert.strictEqual(task.notificationsEnabled, true);
  assert.strictEqual(task.notificationTime, 15);
});

console.log(`\n${passed} checks passed.`);
