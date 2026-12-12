// Browser Notification Service
class NotificationService {
  constructor() {
    // Safely check for Notification API support (not available on iOS Safari web)
    this.isSupported = typeof window !== 'undefined' && 'Notification' in window;
    this.permission = this.isSupported ? Notification.permission : 'denied';
    this.checkInterval = null;
  }

  // Request notification permission
  async requestPermission() {
    if (!("Notification" in window)) {
      console.log("This browser does not support notifications");
      return false;
    }

    if (this.permission === "granted") {
      return true;
    }

    if (this.permission !== "denied") {
      const permission = await Notification.requestPermission();
      this.permission = permission;
      return permission === "granted";
    }

    return false;
  }

  // Send a notification
  sendNotification(title, options = {}) {
    if (this.permission !== "granted") {
      console.log("Notification permission not granted");
      return null;
    }

    const notification = new Notification(title, {
      icon: "/favicon.ico",
      badge: "/favicon.ico",
      ...options,
    });

    // Auto-close after 10 seconds
    setTimeout(() => notification.close(), 10000);

    return notification;
  }

  // Check if a task needs notification
  shouldNotify(task) {
    if (!task.notificationsEnabled) {
      return false;
    }
    // Google Calendar already delivers this reminder — don't double-fire.
    if (task.calendarEventId) {
      return false;
    }
    // Templates may enable a reminder without a scheduled slot; the calendar
    // path already falls back to 09:00, so mirror that here.
    const startSlot = task.scheduledStartTime || "09:00";

    const taskDate = new Date(task.date);
    const today = new Date();
    
    // Only notify for today's tasks
    if (
      taskDate.getFullYear() !== today.getFullYear() ||
      taskDate.getMonth() !== today.getMonth() ||
      taskDate.getDate() !== today.getDate()
    ) {
      return false;
    }

    // Parse scheduled time
    const [hours, minutes] = startSlot.split(":").map(Number);
    const scheduledTime = new Date(today);
    scheduledTime.setHours(hours, minutes, 0, 0);

    // Calculate notification time (default 30 min before)
    const notificationMinutes = task.notificationTime || 30;
    const notificationTime = new Date(scheduledTime.getTime() - notificationMinutes * 60 * 1000);

    const now = new Date();
    
    // Check if we're within 1 minute of notification time
    const timeDiff = notificationTime.getTime() - now.getTime();
    const shouldNotify = timeDiff > 0 && timeDiff <= 60000; // Within next minute

    return shouldNotify;
  }

  // Today's date as YYYY-MM-DD in local time (todo reminders use date strings)
  todayString() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  // Check if a quick todo needs notification. Reminder fires on the todo's
  // date/deadline at reminderTime, minus reminderMinutes.
  shouldNotifyTodo(todo) {
    if (!todo || todo.completed || todo.missed) return false;
    if (!todo.notificationsEnabled) return false;
    // Calendar is the primary channel; skip the in-app duplicate.
    if (todo.calendarEventId) return false;

    const reminderDate = todo.deadline || todo.date;
    if (!reminderDate || reminderDate !== this.todayString()) return false;

    const [hours, minutes] = String(todo.reminderTime || "09:00")
      .split(":")
      .map(Number);
    if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return false;

    const reminderAt = new Date();
    reminderAt.setHours(hours, minutes, 0, 0);
    const leadMs = (Number(todo.reminderMinutes) || 0) * 60 * 1000;
    const notificationTime = new Date(reminderAt.getTime() - leadMs);

    const timeDiff = notificationTime.getTime() - Date.now();
    return timeDiff > 0 && timeDiff <= 60000;
  }

  // Start monitoring tasks AND quick todos for notifications
  startMonitoring(tasks, onNotify, todos = []) {
    // Clear existing interval
    if (this.checkInterval) {
      clearInterval(this.checkInterval);
    }
    if (!this.notifiedTasks) this.notifiedTasks = new Set();
    if (!this.notifiedTodos) this.notifiedTodos = new Set();

    // Check every 30 seconds
    this.checkInterval = setInterval(() => {
      (tasks || []).forEach((task) => {
        const taskKey = `task-${task._id}-${task.date}`;

        if (this.shouldNotify(task) && !this.notifiedTasks.has(taskKey)) {
          const timeStr = task.scheduledStartTime || "09:00";

          this.sendNotification(`⏰ Task Reminder: ${task.name}`, {
            body: `Scheduled at ${timeStr}\nClick to view`,
            tag: taskKey,
            requireInteraction: false,
          });

          this.notifiedTasks.add(taskKey);

          if (onNotify) {
            onNotify(task);
          }
        }
      });

      (todos || []).forEach((todo) => {
        const todoKey = `todo-${todo._id}-${todo.deadline || todo.date}-${todo.reminderTime || "09:00"}`;

        if (this.shouldNotifyTodo(todo) && !this.notifiedTodos.has(todoKey)) {
          this.sendNotification(`✓ Todo Reminder: ${todo.text}`, {
            body: `Reminder at ${todo.reminderTime || "09:00"}\nClick to view`,
            tag: todoKey,
            requireInteraction: false,
          });

          this.notifiedTodos.add(todoKey);

          if (onNotify) {
            onNotify(todo);
          }
        }
      });

      // Prevent unbounded growth; keep last 200 keys each
      if (this.notifiedTasks.size > 200) {
        this.notifiedTasks = new Set(Array.from(this.notifiedTasks).slice(-200));
      }
      if (this.notifiedTodos.size > 200) {
        this.notifiedTodos = new Set(Array.from(this.notifiedTodos).slice(-200));
      }
    }, 30000); // Check every 30 seconds
  }

  // Stop monitoring
  stopMonitoring() {
    if (this.checkInterval) {
      clearInterval(this.checkInterval);
      this.checkInterval = null;
    }
  }

  // Check permission status
  hasPermission() {
    return this.permission === "granted";
  }
}

const notificationService = new NotificationService();
export default notificationService;
