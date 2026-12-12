import React, { useEffect, useRef, useState } from "react";
import ReactDOM from "react-dom";
import { toast } from "react-toastify";
import "./TaskItem.css";
import calendarService from "../services/calendarService";
import { formatLocalDate, getTodayString } from "../utils/timezone";
import taskService from "../services/taskService";
import { manualFinishTask } from "../services/taskService";

const TaskItem = ({
  task,
  onToggle,
  onDelete,
  onCalendarChange,
  categoryColor,
  categoryIcon,
  onDragStart,
  onDragOver,
  onDragEnter,
  onDrop,
  draggedTask,
  isDragging,
  isDeleting = false,
}) => {
  const [isFinishing, setIsFinishing] = useState(false);

  // Edit modal state
  const [showEditModal, setShowEditModal] = useState(false);
  const [editName, setEditName] = useState("");
  const [editSpentH, setEditSpentH] = useState(0);
  const [editSpentM, setEditSpentM] = useState(0);
  const [editPlannedH, setEditPlannedH] = useState(0);
  const [editPlannedM, setEditPlannedM] = useState(0);
  const [editSessions, setEditSessions] = useState([]);
  const [newSessStart, setNewSessStart] = useState("");
  const [newSessEnd, setNewSessEnd] = useState("");
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const editSpentMs = (Number(editSpentH) * 3600 + Number(editSpentM) * 60) * 1000;
  const editPlannedMs = (Number(editPlannedH) * 3600 + Number(editPlannedM) * 60) * 1000;
  const editSliderMax = Math.max(editPlannedMs, editSpentMs, 30 * 60000);

  const setSpentMs = (ms) => {
    const clamped = Math.max(0, Math.round(ms));
    setEditSpentH(Math.floor(clamped / 3600000));
    setEditSpentM(Math.floor((clamped % 3600000) / 60000));
  };

  // Open edit modal pre-filled with current values
  const handleEditOpen = () => {
    const spentMs = task.totalTime || 0;
    const plannedMs = task.plannedTime || 0;
    setEditName(task.name);
    setEditSpentH(Math.floor(spentMs / 3600000));
    setEditSpentM(Math.floor((spentMs % 3600000) / 60000));
    setEditPlannedH(Math.floor(plannedMs / 3600000));
    setEditPlannedM(Math.floor((plannedMs % 3600000) / 60000));
    setEditSessions(
      (task.sessions || []).map((s) => ({
        startTime: s.startTime ? new Date(s.startTime).toISOString() : null,
        endTime: s.endTime ? new Date(s.endTime).toISOString() : null,
        duration: s.duration || 0,
      })),
    );
    setNewSessStart("");
    setNewSessEnd("");
    setShowEditModal(true);
  };

  const handleDeleteSession = (index) => {
    const removed = editSessions[index];
    setEditSessions((prev) => prev.filter((_, i) => i !== index));
    if (removed) setSpentMs(editSpentMs - (removed.duration || 0));
  };

  const handleAddSession = () => {
    if (!newSessStart || !newSessEnd) {
      toast.warn("Pick both start and end time for the session");
      return;
    }
    const dayStr = formatLocalDate(task.date) || getTodayString();
    const start = new Date(`${dayStr}T${newSessStart}:00`);
    const end = new Date(`${dayStr}T${newSessEnd}:00`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
      toast.warn("End time must be after start time");
      return;
    }
    const duration = end - start;
    setEditSessions((prev) => [
      ...prev,
      { startTime: start.toISOString(), endTime: end.toISOString(), duration },
    ]);
    setSpentMs(editSpentMs + duration);
    setNewSessStart("");
    setNewSessEnd("");
  };

  const handleEditSave = async () => {
    const spentMs = editSpentMs;
    const plannedMs = editPlannedMs;
    const nameVal  = editName.trim();
    if (!nameVal) { toast.warn("Task name can't be empty"); return; }
    setIsSavingEdit(true);
    try {
      await taskService.updateTask(task._id, {
        name: nameVal,
        totalTime: spentMs,
        plannedTime: plannedMs,
        sessions: editSessions.map((s) => ({ startTime: s.startTime, endTime: s.endTime })),
      });
      setShowEditModal(false);
      toast.success("✅ Task updated");
      // Refresh-only nudge: third arg true avoids triggering a real start/stop toggle
      if (typeof onToggle === "function") await onToggle(task._id, task.isActive, true);
    } catch (err) {
      toast.error(err?.response?.data?.message || "Failed to save changes");
    } finally {
      setIsSavingEdit(false);
    }
  };

  // Handler for manual finish
  const handleManualFinish = async () => {
    setIsFinishing(true);
    try {
      await manualFinishTask(task._id);
      if (typeof onToggle === "function") {
        await onToggle(task._id, false, true);
      }
      toast.success("Task marked as finished!");
    } catch (err) {
      toast.error(err?.response?.data?.message || "Failed to finish task");
    } finally {
      setIsFinishing(false);
    }
  };

  const overtimeCheckRef = useRef(null);

  // Debug: Log task data
  useEffect(() => {
    if (task.isAutomated) {
      console.log("TaskItem - Automated task:", {
        name: task.name,
        isAutomated: task.isAutomated,
        totalTime: task.totalTime,
        plannedTime: task.plannedTime,
        sessions: task.sessions?.length,
      });
    }
  }, [task]);

  const calculateTime = () => {
    let time = task.totalTime;
    if (task.isActive && task.startTime) {
      time += Date.now() - new Date(task.startTime).getTime();
    }
    return time;
  };

  const formatTime = (milliseconds) => {
    const totalSeconds = Math.floor(milliseconds / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    if (hours > 0) {
      return `${hours}h ${minutes}m ${seconds}s`;
    } else if (minutes > 0) {
      return `${minutes}m ${seconds}s`;
    } else {
      return `${seconds}s`;
    }
  };

  // Check if task is for today (timezone-aware; avoids UTC-midnight shift)
  const isToday = () => {
    try {
      return formatLocalDate(task.date) === getTodayString();
    } catch {
      return false;
    }
  };

  const canToggle = isToday();
  const isManuallyCompleted = !task.isActive && task.totalTime > 0;
  const progressDenominator =
    task.plannedTime > 0
      ? task.plannedTime
      : task.totalTime > 0
        ? task.totalTime
        : 1;

  const sessionCount = task.sessions ? task.sessions.length : 0;
  const totalSessionCount = sessionCount + (task.isActive ? 1 : 0);

  // Play notification sound
  const playNotificationSound = () => {
    try {
      // Create a simple beep sound using Web Audio API
      const audioContext = new (
        window.AudioContext || window.webkitAudioContext
      )();
      const oscillator = audioContext.createOscillator();
      const gainNode = audioContext.createGain();

      oscillator.connect(gainNode);
      gainNode.connect(audioContext.destination);

      oscillator.frequency.value = 800;
      oscillator.type = "sine";

      gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(
        0.01,
        audioContext.currentTime + 0.5,
      );

      oscillator.start(audioContext.currentTime);
      oscillator.stop(audioContext.currentTime + 0.5);
    } catch (error) {
      console.error("Error playing notification sound:", error);
    }
  };

  // Check for overtime (planned time + 1 hour exceeded)
  useEffect(() => {
    if (task.isActive && task.plannedTime > 0) {
      const checkOvertime = () => {
        const currentTime = calculateTime();
        const overtimeThreshold = task.plannedTime + 60 * 60 * 1000; // planned + 1 hour

        if (currentTime >= overtimeThreshold) {
          // Stop the task automatically
          onToggle(task._id, false);

          // Play notification sound
          playNotificationSound();

          // Show notification
          const shouldContinue = window.confirm(
            `⚠️ Task "${task.name}" has exceeded planned time by more than 1 hour!\n\n` +
              `Planned: ${formatTime(task.plannedTime)}\n` +
              `Actual: ${formatTime(currentTime)}\n\n` +
              `The task has been stopped. Do you want to continue working on it?`,
          );

          if (shouldContinue) {
            // Restart the task
            setTimeout(() => onToggle(task._id, true), 100);
          }

          // Clear the interval
          if (overtimeCheckRef.current) {
            clearInterval(overtimeCheckRef.current);
          }
        }
      };

      // Check every 10 seconds
      overtimeCheckRef.current = setInterval(checkOvertime, 10000);

      return () => {
        if (overtimeCheckRef.current) {
          clearInterval(overtimeCheckRef.current);
        }
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task.isActive, task._id, task.plannedTime, task.name]);

  const handleDragStart = (e) => {
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", task._id);
    // Add opacity to the dragging element for visual effect
    e.currentTarget.style.opacity = "0.5";
    onDragStart(e, task);
  };

  const handleDragEnd = (e) => {
    e.currentTarget.style.opacity = "1";
  };

  const handleMouseDown = (e) => {
    // Prevent drag from child elements like buttons
    if (e.target.closest(".task-controls")) {
      e.stopPropagation();
    }
  };

  const [calendarStatus, setCalendarStatus] = React.useState(null); // 'adding' | 'added' | 'error' | null
  const [showCalendarPicker, setShowCalendarPicker] = React.useState(false);
  const [pickerPos, setPickerPos] = React.useState({ top: 0, left: 0 });
  const calendarBtnRef = React.useRef(null);
  const calendarPickerRef = React.useRef(null);

  // Close picker when clicking outside
  React.useEffect(() => {
    const handleClickOutside = (e) => {
      if (
        calendarPickerRef.current &&
        !calendarPickerRef.current.contains(e.target) &&
        calendarBtnRef.current &&
        !calendarBtnRef.current.contains(e.target)
      ) {
        setShowCalendarPicker(false);
      }
    };
    if (showCalendarPicker) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [showCalendarPicker]);

  // State for time picker when task has no scheduled time
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [selectedStartTime, setSelectedStartTime] = useState("");
  const [selectedEndTime, setSelectedEndTime] = useState("");
  const [pendingReminderMinutes, setPendingReminderMinutes] = useState(0);

  // Toggle reminder picker on calendar button click
  const handleCalendarClick = (e) => {
    e.stopPropagation();
    if (!showCalendarPicker && calendarBtnRef.current) {
      const rect = calendarBtnRef.current.getBoundingClientRect();
      setPickerPos({ top: rect.bottom + 4, left: rect.right - 170 });
    }
    setShowCalendarPicker(!showCalendarPicker);
  };

  // Remove the reminder (calendar event + any in-app flag)
  const handleRemoveFromCalendar = async () => {
    if (!task.calendarEventId) return;
    setShowCalendarPicker(false);
    setCalendarStatus("adding");
    try {
      await calendarService.deleteEvent(task.calendarEventId);
      await taskService.updateTask(task._id, { notificationsEnabled: false });
      if (typeof onCalendarChange === "function") {
        onCalendarChange(task._id, null, { notificationsEnabled: false });
      } else {
        task.calendarEventId = null; // fallback local reference
      }
      setCalendarStatus(null);
      toast.success("🗑 Reminder removed");
    } catch (err) {
      console.error("Calendar delete error:", err);
      setCalendarStatus(null);
      toast.error("Failed to remove reminder");
    }
  };

  // Turn off an in-app-only reminder (Calendar not connected)
  const handleTurnOffReminder = async () => {
    setShowCalendarPicker(false);
    try {
      await taskService.updateTask(task._id, { notificationsEnabled: false });
      if (typeof onCalendarChange === "function") {
        onCalendarChange(task._id, task.calendarEventId || null, {
          notificationsEnabled: false,
        });
      }
      toast.success("Reminder turned off");
    } catch {
      toast.error("Couldn't turn off the reminder");
    }
  };

  // Add task to Google Calendar via API with chosen reminder
  const handleAddToCalendar = async (reminderMinutes) => {
    setShowCalendarPicker(false);

    // Check if task has time slot - if not, show time picker
    if (!task.scheduledStartTime || !task.scheduledEndTime) {
      setPendingReminderMinutes(reminderMinutes);
      setShowTimePicker(true);
      return;
    }

    await createCalendarEvent(
      reminderMinutes,
      task.scheduledStartTime,
      task.scheduledEndTime,
    );
  };

  // Create calendar event with time information
  const createCalendarEvent = async (reminderMinutes, startTime, endTime) => {
    setCalendarStatus("adding");
    const plannedMinutes = Math.round((task.plannedTime || 1800000) / 60000);
    // Timezone-safe date (toISOString shifts IST midnight to the previous day)
    const eventDate = task.date ? formatLocalDate(task.date) : getTodayString();
    const notifyParent = (eventId, extra = {}) => {
      if (typeof onCalendarChange === "function") {
        // A calendar event is also the task's reminder — keep the button state
        // in sync so it reflects what Google will actually fire.
        onCalendarChange(task._id, eventId, {
          notificationsEnabled: true,
          notificationTime: reminderMinutes > 0 ? reminderMinutes : 30,
          ...extra,
        });
      }
    };

    try {
      const result = await calendarService.smartAddToCalendar(
        {
          title: `📋 ${task.name}`,
          description: `Task from Task Tracker Pro\n\nPlanned time: ${formatTime(task.plannedTime || 0)}`,
          date: eventDate,
          startTime: startTime || null,
          endTime: endTime || null,
          durationMinutes: plannedMinutes,
          reminderMinutes,
          taskId: task._id,
        },
        () => {},
      );

      if (result.success) {
        if (result.duplicate) {
          // Task already has a calendar event
          const confirmRecreate = window.confirm(
            "⚠️ This task already has a calendar reminder.\n\nDo you want to create another reminder?",
          );

          if (confirmRecreate) {
            // User wants to create duplicate - need to force create by not sending taskId
            const retryResult = await calendarService.smartAddToCalendar(
              {
                title: `📋 ${task.name}`,
                description: `Task from Task Tracker Pro\n\nPlanned time: ${formatTime(task.plannedTime || 0)}`,
                date: eventDate,
                startTime: startTime || null,
                endTime: endTime || null,
                durationMinutes: plannedMinutes,
                reminderMinutes,
                taskId: null, // Don't send taskId to avoid duplicate check
              },
              () => {
                toast.error("❌ Failed to connect calendar");
              },
            );

            if (retryResult.success) {
              setCalendarStatus("added");
              notifyParent(retryResult.eventId || task.calendarEventId || null);
              toast.success("✅ Reminder set successfully!");
              setTimeout(() => setCalendarStatus(null), 3000);
            }
          } else {
            setCalendarStatus(null);
          }
        } else {
          // Successfully created new event
          setCalendarStatus("added");
          notifyParent(result.eventId || null);
          toast.success("✅ Reminder set — Google Calendar will notify you");
          setTimeout(() => setCalendarStatus(null), 3000);
        }
      } else if (result.method === "needs_connection") {
        // Calendar not connected — keep the reminder in-app so it isn't lost.
        const fallbackMinutes = reminderMinutes > 0 ? reminderMinutes : 30;
        try {
          await taskService.updateTask(task._id, {
            notificationsEnabled: true,
            notificationTime: fallbackMinutes,
          });
          if (typeof onCalendarChange === "function") {
            onCalendarChange(task._id, task.calendarEventId || null, {
              notificationsEnabled: true,
              notificationTime: fallbackMinutes,
            });
          }
        } catch {
          // Non-fatal: the task reminder simply stays unset.
        }
        setCalendarStatus(null);
        toast.info(
          "Reminder saved in-app. Connect Google Calendar to get it on your phone when Tracku is closed.",
        );
      } else {
        setCalendarStatus(null);
      }
    } catch (err) {
      console.error("Calendar error:", err);
      setCalendarStatus("error");
      toast.error("❌ Failed to set reminder");
      setTimeout(() => setCalendarStatus(null), 2000);
    }
  };

  // Handle time picker submission
  const handleTimePickerSubmit = async () => {
    if (!selectedStartTime || !selectedEndTime) {
      toast.warning("⚠️ Please select both start and end times");
      return;
    }

    // Validate time range
    const [startH, startM] = selectedStartTime.split(":").map(Number);
    const [endH, endM] = selectedEndTime.split(":").map(Number);
    const startMins = startH * 60 + startM;
    const endMins = endH * 60 + endM;

    if (endMins <= startMins) {
      toast.warning("⚠️ End time must be after start time");
      return;
    }

    setShowTimePicker(false);
    // Persist the picked slot on the task so future reminders and the
    // time badge work without re-picking (best-effort, calendar still first-class)
    if (!task.scheduledStartTime || !task.scheduledEndTime) {
      try {
        await taskService.updateTask(task._id, {
          scheduledStartTime: selectedStartTime,
          scheduledEndTime: selectedEndTime,
        });
        if (typeof onCalendarChange === "function") {
          onCalendarChange(task._id, task.calendarEventId || null, {
            scheduledStartTime: selectedStartTime,
            scheduledEndTime: selectedEndTime,
          });
        }
      } catch {
        // Non-fatal: calendar event creation below still proceeds
      }
    }
    createCalendarEvent(
      pendingReminderMinutes,
      selectedStartTime,
      selectedEndTime,
    );
  };

  return (
    <div
      className={`task-item ${task.isActive ? "active" : ""} ${
        isManuallyCompleted ? "completed" : ""
      } ${isDragging ? "dragging" : ""}`}
      draggable="true"
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragOver={(e) => onDragOver(e, task)}
      onDragEnter={() => onDragEnter(task)}
      onDrop={(e) => onDrop(e, task)}
      onMouseDown={handleMouseDown}
    >
      <div className="task-header">
        <div className="task-name">
          <span className="drag-handle" title="Drag to reorder">
            ⋮⋮
          </span>
          <span className="task-category-icon">{categoryIcon || "📋"}</span>
          {task.name}
          {totalSessionCount > 0 && (
            <span className="task-sessions">
              🔄 {totalSessionCount} session{totalSessionCount > 1 ? "s" : ""}
            </span>
          )}
          {task.scheduledStartTime && task.scheduledEndTime && (
            <span className="time-slot-badge" title="Scheduled time">
              🕐 {task.scheduledStartTime}-{task.scheduledEndTime}
            </span>
          )}
          {task.isAutomated && (
            <span
              className="automated-badge"
              title="Automated task - tracked daily"
            >
              🔄 Auto
            </span>
          )}
          {!task.isActive && task.totalTime > 0 && (
            <span className="time-spent-badge">
              ⏱️ {formatTime(task.totalTime)}
            </span>
          )}
        </div>
        <div className="task-controls" draggable="false">
          {/* Manual Finish Button: Only show if not active and not finished */}
          {!task.isActive && task.totalTime === 0 && !isFinishing && (
            <button
              className="btn-manual-finish"
              onClick={handleManualFinish}
              title="Mark as finished manually"
              draggable="false"
            >
              ✓ Finish
            </button>
          )}
          {isFinishing && (
            <button className="btn-manual-finish finishing" disabled>
              Finishing...
            </button>
          )}
          {/* Edit Button */}
          {!task.isActive && (
            <button
              className="btn-edit-task"
              onClick={handleEditOpen}
              title="Edit task (fix name or time)"
              draggable="false"
            >
              ✎
            </button>
          )}
          <div className="calendar-btn-wrapper">
            {/* Single reminder control: creates the Google Calendar event (the
                channel Google fires even when Tracku is closed) and falls back
                to an in-app reminder if Calendar isn't connected. */}
            <button
              ref={calendarBtnRef}
              className={`btn-calendar ${calendarStatus === "added" || task.calendarEventId || task.notificationsEnabled ? "calendar-added" : ""}`}
              onClick={handleCalendarClick}
              title={
                task.calendarEventId
                  ? "Reminder in Google Calendar — click to manage"
                  : task.notificationsEnabled
                    ? "Reminder saved in-app (Calendar not connected) — click to manage"
                    : calendarStatus === "added"
                      ? "Added to Calendar!"
                      : calendarStatus === "adding"
                        ? "Adding..."
                        : "Add a reminder (Google Calendar)"
              }
              draggable="false"
              disabled={calendarStatus === "adding"}
            >
              {calendarStatus === "adding"
                ? "⏳"
                : calendarStatus === "added" || task.calendarEventId
                  ? "✅"
                  : task.notificationsEnabled
                    ? "🔔"
                    : "📅"}
            </button>
            {showCalendarPicker &&
              ReactDOM.createPortal(
                <div
                  ref={calendarPickerRef}
                  className="calendar-reminder-picker"
                  style={{ top: pickerPos.top, left: pickerPos.left }}
                >
                  {task.calendarEventId ? (
                    <>
                      <div className="calendar-picker-title">Reminder</div>
                      <div className="calendar-event-status">✅ In Google Calendar</div>
                      <button className="btn-remove-calendar" onClick={handleRemoveFromCalendar}>
                        🗑 Remove reminder
                      </button>
                    </>
                  ) : task.notificationsEnabled ? (
                    <>
                      <div className="calendar-picker-title">Reminder</div>
                      <div className="calendar-event-status">🔔 Saved in-app</div>
                      <p className="calendar-picker-hint">
                        Connect Google Calendar to get this on your phone even
                        when Tracku is closed.
                      </p>
                      <button onClick={handleTurnOffReminder}>
                        🗑 Turn off reminder
                      </button>
                    </>
                  ) : (
                    <>
                      <div className="calendar-picker-title">Set Reminder</div>
                      <button onClick={() => handleAddToCalendar(0)}>
                        At start time
                      </button>
                      <button onClick={() => handleAddToCalendar(5)}>
                        5 min before
                      </button>
                      <button onClick={() => handleAddToCalendar(10)}>
                        10 min before
                      </button>
                      <button onClick={() => handleAddToCalendar(15)}>
                        15 min before
                      </button>
                      <button onClick={() => handleAddToCalendar(30)}>
                        30 min before
                      </button>
                      <button onClick={() => handleAddToCalendar(60)}>
                        1 hour before
                      </button>
                    </>
                  )}
                </div>,
                document.body,
              )}
            {showTimePicker &&
              ReactDOM.createPortal(
                <div
                  className="time-picker-modal-overlay"
                  onClick={() => setShowTimePicker(false)}
                >
                  <div
                    className="time-picker-modal"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="time-picker-header">
                      <h3>⏰ Select Time Slot</h3>
                      <button
                        className="time-picker-close"
                        onClick={() => setShowTimePicker(false)}
                      >
                        ✕
                      </button>
                    </div>
                    <div className="time-picker-content">
                      <p className="time-picker-info">
                        This task doesn't have a scheduled time. Please select
                        when you want to work on it:
                      </p>
                      <div className="time-input-group">
                        <label>
                          <span>Start Time:</span>
                          <input
                            type="time"
                            value={selectedStartTime}
                            onChange={(e) =>
                              setSelectedStartTime(e.target.value)
                            }
                          />
                        </label>
                        <label>
                          <span>End Time:</span>
                          <input
                            type="time"
                            value={selectedEndTime}
                            onChange={(e) => setSelectedEndTime(e.target.value)}
                          />
                        </label>
                      </div>
                      <div className="time-picker-actions">
                        <button
                          className="btn-cancel"
                          onClick={() => setShowTimePicker(false)}
                        >
                          Cancel
                        </button>
                        <button
                          className="btn-confirm"
                          onClick={handleTimePickerSubmit}
                        >
                          Set Reminder
                        </button>
                      </div>
                    </div>
                  </div>
                </div>,
                document.body,
              )}
          </div>

          <button
            className={`btn-play-pause ${task.isActive ? "active" : ""} ${
              !canToggle ? "disabled" : ""
            }`}
            onClick={() => {
              if (canToggle) {
                onToggle(task._id, !task.isActive);
              }
            }}
            title={
              !canToggle
                ? "You can only start/stop today's tasks"
                : task.isActive
                  ? "Pause task"
                  : "Start task"
            }
            draggable="false"
            disabled={!canToggle}
          >
            <span className="material-symbols-outlined">
              {task.isActive ? "pause" : "play_arrow"}
            </span>
          </button>
          <button
            className="btn-delete"
            onClick={() => {
              if (
                window.confirm(
                  `Are you sure you want to delete "${task.name}"?`,
                )
              ) {
                onDelete(task._id);
              }
            }}
            disabled={isDeleting}
            draggable="false"
          >
            {isDeleting ? "..." : "×"}
          </button>
        </div>
      </div>
      <div className="task-info">
        {/* Progress bar showing actual vs planned time */}
        <div className="task-progress-container">
          <span className="progress-text">
            {task.isActive ? "" : ""}
            {formatTime(calculateTime())}
          </span>
          <div
            className={`progress-bar-wrapper${!task.isActive ? " clickable" : ""}`}
            onClick={(e) => {
              if (task.isActive) return;
              e.stopPropagation();
              handleEditOpen();
            }}
            title={task.isActive ? undefined : "Click to adjust time"}
          >
            <div
              className="progress-bar-fill"
              style={{
                width: `${Math.min(
                  (calculateTime() / progressDenominator) * 100,
                  100,
                )}%`,
              }}
            />
          </div>
          <span className="planned-time-label">
            {formatTime(task.plannedTime || task.totalTime || 0)}
          </span>
        </div>
      </div>

      {/* ── Edit Modal ─────────────────────────────────── */}
      {showEditModal && ReactDOM.createPortal(
        <div className="task-edit-overlay" onClick={() => setShowEditModal(false)}>
          <div className="task-edit-modal" onClick={(e) => e.stopPropagation()}>
            <div className="task-edit-header">
              <h3>✎ Edit Task</h3>
              <button className="task-edit-close" onClick={() => setShowEditModal(false)}>✕</button>
            </div>
            <div className="task-edit-body">
              <label className="task-edit-field">
                <span>Task name</span>
                <input
                  className="task-edit-input"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  maxLength={120}
                  autoFocus
                />
              </label>

              <label className="task-edit-field">
                <span>Time spent <small>(correct if timer ran too long)</small></span>
                <input
                  type="range"
                  className="task-edit-slider"
                  min={0}
                  max={editSliderMax}
                  step={60000}
                  value={Math.min(editSpentMs, editSliderMax)}
                  onChange={(e) => setSpentMs(Number(e.target.value))}
                  aria-label="Adjust time spent"
                />
                <div className="task-edit-slider-labels">
                  <span>0m</span>
                  <span className="task-edit-slider-value">{formatTime(editSpentMs)}</span>
                  <span>{formatTime(editSliderMax)}</span>
                </div>
                <div className="task-edit-time-row">
                  <input type="number" min="0" max="23" value={editSpentH}
                    onChange={(e) => setEditSpentH(Math.max(0, Number(e.target.value)))}
                    className="task-edit-time-input" />
                  <span>h</span>
                  <input type="number" min="0" max="59" value={editSpentM}
                    onChange={(e) => setEditSpentM(Math.max(0, Math.min(59, Number(e.target.value))))}
                    className="task-edit-time-input" />
                  <span>m</span>
                  <div className="task-edit-quick-row">
                    <button type="button" className="task-edit-quick-btn" onClick={() => setSpentMs(editSpentMs - 15 * 60000)}>−15m</button>
                    <button type="button" className="task-edit-quick-btn" onClick={() => setSpentMs(editSpentMs + 15 * 60000)}>+15m</button>
                    <button type="button" className="task-edit-quick-btn" onClick={() => setSpentMs(editPlannedMs)}>Match plan</button>
                  </div>
                </div>
              </label>

              <div className="task-edit-field">
                <span>Sessions <small>({editSessions.length} — delete a bad run or add one you forgot to track)</small></span>
                {editSessions.length > 0 && (
                  <div className="task-edit-session-list">
                    {editSessions.map((s, i) => (
                      <div key={i} className="task-edit-session-row">
                        <span className="task-edit-session-time">
                          {s.startTime ? new Date(s.startTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"}
                          {" → "}
                          {s.endTime ? new Date(s.endTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "open"}
                        </span>
                        <span className="task-edit-session-dur">{formatTime(s.duration || 0)}</span>
                        <button
                          type="button"
                          className="task-edit-session-del"
                          title="Delete this session (subtracts its time)"
                          onClick={() => handleDeleteSession(i)}
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <div className="task-edit-add-row">
                  <input
                    type="time"
                    className="task-edit-time-input"
                    value={newSessStart}
                    onChange={(e) => setNewSessStart(e.target.value)}
                    title="Session start"
                  />
                  <span>→</span>
                  <input
                    type="time"
                    className="task-edit-time-input"
                    value={newSessEnd}
                    onChange={(e) => setNewSessEnd(e.target.value)}
                    title="Session end"
                  />
                  <button type="button" className="task-edit-quick-btn" onClick={handleAddSession}>+ Add</button>
                </div>
              </div>

              <label className="task-edit-field">
                <span>Planned time</span>
                <div className="task-edit-time-row">
                  <input type="number" min="0" max="23" value={editPlannedH}
                    onChange={(e) => setEditPlannedH(Math.max(0, Number(e.target.value)))}
                    className="task-edit-time-input" />
                  <span>h</span>
                  <input type="number" min="0" max="59" value={editPlannedM}
                    onChange={(e) => setEditPlannedM(Math.max(0, Math.min(59, Number(e.target.value))))}
                    className="task-edit-time-input" />
                  <span>m</span>
                </div>
              </label>
            </div>
            <div className="task-edit-actions">
              <button className="task-edit-cancel" onClick={() => setShowEditModal(false)}>Cancel</button>
              <button className="task-edit-save" onClick={handleEditSave} disabled={isSavingEdit}>
                {isSavingEdit ? "Saving..." : "Save changes"}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default TaskItem;
