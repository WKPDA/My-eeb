import { Hono } from "hono";

const app = new Hono<{ Bindings: Env }>();

// Get all trains
app.get("/api/trains", async (c) => {
  const db = c.env.DB;
  const result = await db.prepare("SELECT * FROM trains ORDER BY scheduled_time ASC").all();
  return c.json(result.results);
});

// Get all settings
app.get("/api/settings", async (c) => {
  const db = c.env.DB;
  const result = await db.prepare("SELECT setting_key, setting_value FROM settings").all();
  const settings: Record<string, string> = {};
  for (const row of result.results as { setting_key: string; setting_value: string }[]) {
    settings[row.setting_key] = row.setting_value;
  }
  return c.json(settings);
});

// Verify admin password
app.post("/api/verify-password", async (c) => {
  const db = c.env.DB;
  const { password } = await c.req.json();
  const result = await db.prepare("SELECT setting_value FROM settings WHERE setting_key = 'admin_password'").first();
  const correctPassword = result?.setting_value || "admin123";
  if (password === correctPassword) {
    return c.json({ success: true });
  }
  return c.json({ success: false, error: "Invalid password" }, 401);
});

// Save all trains (requires password verification)
app.post("/api/trains", async (c) => {
  const db = c.env.DB;
  const { password, trains } = await c.req.json();
  
  // Verify password
  const result = await db.prepare("SELECT setting_value FROM settings WHERE setting_key = 'admin_password'").first();
  const correctPassword = result?.setting_value || "admin123";
  if (password !== correctPassword) {
    return c.json({ success: false, error: "Invalid password" }, 401);
  }
  
  // Delete all existing trains and insert new ones
  await db.prepare("DELETE FROM trains").run();
  
  for (const train of trains) {
    await db.prepare(`
      INSERT INTO trains (train_no, train_name, hindi_name, platform, scheduled_time, delay_hours, delay_minutes, status, route)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      train.trainNo,
      train.trainName,
      train.hindiName || "",
      train.platform || "",
      train.scheduledTime,
      train.delayHours || 0,
      train.delayMinutes || 0,
      train.status || "on-time",
      train.route || ""
    ).run();
  }
  
  return c.json({ success: true });
});

// Save settings (requires password verification)
app.post("/api/settings", async (c) => {
  const db = c.env.DB;
  const { password, settings } = await c.req.json();
  
  // Verify password
  const result = await db.prepare("SELECT setting_value FROM settings WHERE setting_key = 'admin_password'").first();
  const correctPassword = result?.setting_value || "admin123";
  if (password !== correctPassword) {
    return c.json({ success: false, error: "Invalid password" }, 401);
  }
  
  // Update settings
  for (const [key, value] of Object.entries(settings)) {
    await db.prepare(`
      INSERT INTO settings (setting_key, setting_value) VALUES (?, ?)
      ON CONFLICT(setting_key) DO UPDATE SET setting_value = ?, updated_at = CURRENT_TIMESTAMP
    `).bind(key, value, value).run();
  }
  
  return c.json({ success: true });
});

// Change admin password (requires current password)
app.post("/api/change-password", async (c) => {
  const db = c.env.DB;
  const { currentPassword, newPassword } = await c.req.json();
  
  // Verify current password
  const result = await db.prepare("SELECT setting_value FROM settings WHERE setting_key = 'admin_password'").first();
  const correctPassword = result?.setting_value || "admin123";
  if (currentPassword !== correctPassword) {
    return c.json({ success: false, error: "Invalid current password" }, 401);
  }
  
  // Update password
  await db.prepare(`
    UPDATE settings SET setting_value = ?, updated_at = CURRENT_TIMESTAMP WHERE setting_key = 'admin_password'
  `).bind(newPassword).run();
  
  return c.json({ success: true });
});

export default app;
